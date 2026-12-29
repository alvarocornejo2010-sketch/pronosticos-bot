// pronosticos-bot en Cloudflare Workers. Las mismas rutas que app.py:
//
//   /                 la web: public/index.html, la sirve Cloudflare sin pasar por aquí
//   /api/estado       los partidos con sus números (lo que pinta la web)
//   /api/ligas        qué ancla y qué media usa cada liga
//   /api/validacion   el resultado del backtest
//   /api/registro     el registro en vivo: lo publicado contra lo que pasó
//   /api/tabla/PD     la tabla de una liga y lo que le falta, para la proyección (tablas.js)
//   /salud            estado de un vistazo
//   /actualizar?forzar=1   rehacer la pasada sin esperar   } con el secreto en la cabecera
//   /validar[?temporada=N] lanzar el backtest            } Authorization: Bearer (secreto.js)
//   /api/contar       POST: los avisos de visita de la web (visitas.js)
//   /visitas          el panel de visitas: pide el secreto en un campo y lo trae con fetch
//                     (y /api/visitas, en JSON, con el secreto en la cabecera)
//   /partido/123      la web con la tarjeta de ese partido para compartir (compartir.js)
//   /robots.txt, /sitemap.xml   para los buscadores (buscadores.js)
//   /api/cuenta[/...] las cuentas básicas: crear, entrar con el código, los equipos
//                     que sigue, descargar y borrar (cuentas.js)
//   /api/avisos[/alta|/baja]  los avisos de Mis equipos: la clave VAPID, suscribirse
//                     con los equipos que sigue y darse de baja (avisos.js)
//   /api/previa/123   la previa de un partido: el cara a cara y la forma en casa / fuera
//                     (previa.js)
//   /api/equipo/86    un equipo: su tabla, su fuerza, su forma y lo que dijo la web
//                     de sus últimos partidos; /equipo/86, la web con su tarjeta (equipos.js)
//   /api/calendario   POST: crear el calendario de Mis equipos o cambiarle los equipos;
//                     /calendario/<clave>.ics, el calendario para suscribirse (calendario.js)
//   /liga/PD          la web con la tarjeta y el texto de una liga: sus próximos partidos,
//                     su tabla y lo que dijo la web (ligas.js)
//   /api/resultados[?semana=2026-10-26]  lo que dijo la web de cada partido de una semana,
//                     contra lo que pasó; /resultados[/2026-10-26], la web con su tarjeta
//                     y su texto (resultados.js)
//   /api/porra/clasificacion?periodo=semana|pasada|siempre  la clasificación de la porra:
//                     quien quiere sale con su apodo (porra.js)
//   /porra          la web con la tarjeta de la porra y su texto (qué es y la clasificación)
//
// El trabajo de verdad lo hace el cron (planificador.js), una vez por minuto.

import { CODIGOS_TORNEO, COMPETICIONES, DIVISION_TIROS, ajustes } from "./config.js";
import { Almacen } from "./almacen.js";
import { redondear } from "./modelo.js";
import { SIN_EJECUTAR } from "./validacion.js";
import { REGISTRO_VACIO } from "./registro.js";
import { tick, tocaActualizar } from "./planificador.js";
import { Reloj } from "./tiempo.js";
import { contar, resumenVisitas, htmlVisitas, htmlEntradaVisitas } from "./visitas.js";
import { exigirSecreto } from "./secreto.js";
import { paginaPartido } from "./compartir.js";
import { robots, sitemap } from "./buscadores.js";
import { Cuentas, RUTAS_CUENTA } from "./cuentas.js";
import { CODIGOS_TABLA } from "./tablas.js";
import { RUTAS_AVISOS, atenderAvisos } from "./avisos.js";
import { apiEquipo, paginaEquipo } from "./equipos.js";
import { apiPrevia } from "./previa.js";
import { RUTAS_CALENDARIO, atenderCalendario, servirCalendario } from "./calendario.js";
import { paginaLiga } from "./ligas.js";
import { apiResultados, paginaResultados } from "./resultados.js";
import { apiClasificacion, paginaPorra } from "./porra.js";

// Lo que la web no usa, en una línea: la misma que public/_headers y app.py (test_paridad.py).
const PERMISOS =
  "accelerometer=(), camera=(), display-capture=(), geolocation=(), gyroscope=(), hid=(), idle-detection=(), magnetometer=(), microphone=(), midi=(), payment=(), serial=(), usb=(), xr-spatial-tracking=(), browsing-topics=()";

// Las mismas cabeceras que pone app.py a sus respuestas JSON (la web y app.js
// llevan las suyas en public/_headers). no-store: el JSON cambia cada pocos
// segundos, y la web tiene que verse nueva justo después de un despliegue.
const CABECERAS = {
  "X-Content-Type-Options": "nosniff",
  "X-Frame-Options": "DENY",
  "Referrer-Policy": "no-referrer",
  "Cache-Control": "no-store, must-revalidate",
  "Content-Security-Policy": "default-src 'none'; frame-ancestors 'none'",
  "Strict-Transport-Security": "max-age=31536000",
  // Las mismas que la web (public/_headers): sirven en las páginas que pinta el Worker (el
  // panel de visitas). Y CORP: otra web no puede cargar estas respuestas con <img>, <script>...
  "Permissions-Policy": PERMISOS,
  "Cross-Origin-Opener-Policy": "same-origin",
  "Cross-Origin-Resource-Policy": "same-origin",
};

const respuesta = (texto, status = 200) => new Response(texto, {
  status, headers: { ...CABECERAS, "Content-Type": "application/json; charset=utf-8" },
});
const json = (obj, status = 200) => respuesta(JSON.stringify(obj), status);

// ETag y 304 para los documentos que la web pide una y otra vez: casi siempre no
// cambió nada, y así no viajan otra vez los ~100 KB de /api/estado. Cloudflare
// debilita el ETag al comprimir (W/"..."), por eso se compara sin el W/.
async function condicional(request, texto) {
  const hash = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(texto)), 0, 12);
  const etag = '"' + [...hash].map(b => b.toString(16).padStart(2, "0")).join("") + '"';
  const previos = (request.headers.get("If-None-Match") || "").split(",").map(s => s.trim().replace(/^W\//, ""));
  if (previos.includes(etag)) return new Response(null, { status: 304, headers: { ...CABECERAS, ETag: etag } });
  const r = respuesta(texto);
  r.headers.set("ETag", etag);
  return r;
}
const texto = (cuerpo, tipo) => new Response(cuerpo, { headers: { ...CABECERAS, "Content-Type": tipo } });

const TABLA_PENDIENTE = { estado: "sin_datos", nota: "La tabla de esta liga se baja en los minutos libres del cron: vuelve en un rato." };
const ESTADO_VACIO = { estado: "sin_datos", dias: [], total: 0, pendientes: 0, ultima_actualizacion: null,
  plataforma: "cloudflare" };

async function apiLigas(almacen) {
  const cache = await almacen.cargarCache(["priors", "ligas", "fuerzas"]);
  const priors = cache.seccion("priors");
  const ligas = cache.seccion("ligas");
  const fuerzas = cache.seccion("fuerzas");
  const r3 = (x) => redondear(x ?? 0, 3) || null;
  const salida = {};
  for (const [nombre, codigo] of Object.entries(COMPETICIONES)) {
    const p = priors[codigo], m = ligas[codigo];
    salida[codigo] = {
      nombre,
      ancla: (p && p.origen) ?? "sin calcular",
      ancla_local: r3(p && p.avg_local),
      ancla_visita: r3(p && p.avg_visita),
      ancla_partidos: (p && p.partidos) ?? null,
      media_usada_local: r3(m && m.avg_local),
      media_usada_visita: r3(m && m.avg_visita),
      partidos_esta_temporada: (m && m.partidos) ?? null,
    };
    if (!CODIGOS_TORNEO.has(codigo)) {
      // con cuántos partidos (de hasta tres temporadas) se ajustaron sus fuerzas
      salida[codigo].partidos_fuerzas = (fuerzas[codigo] || {}).partidos ?? null;
    }
    if (codigo in DIVISION_TIROS) {
      // con cuántos partidos se ajustaron sus fuerzas con tiros a puerta (football-data.co.uk)
      const f = fuerzas[codigo] || {};
      salida[codigo].tiros = {
        partidos_con_tiros: f.con_tiros ?? null,
        exponente: f.exponente === undefined ? null : redondear(f.exponente, 4),
        fallo: f.tiros_fallo ?? null,
      };
    }
  }
  return salida;
}

async function actualizar(request, url, env, almacen) {
  const { no, aviso } = await exigirSecreto(request, url, env, json);
  if (no) return no;
  const responder = (obj, status) => jsonConAviso(obj, aviso, status);
  // &forzar=1 rehace la pasada sin esperar los 25 minutos y vuelve a bajar los
  // calendarios ignorando la caché. La lanza el cron: un Worker no puede tener
  // una petición web abierta el minuto largo que dura una pasada.
  if (["1", "true", "si"].includes(url.searchParams.get("forzar"))) {
    await almacen.escribir([almacen.sentenciaDoc("pedido_forzar", { pedido: new Date().toISOString() })]);
    return responder({ mensaje: "actualización forzada: arranca en el próximo minuto" });
  }
  const aj = ajustes(env);
  const resumen = (await almacen.leerDoc("resumen")) || { estado: "sin_datos" };
  const ahora = Date.now();
  const motivo = tocaActualizar(resumen, aj, ahora);
  if (motivo) return responder({ mensaje: `actualización en marcha (${motivo}): el cron la sigue cada minuto` });
  const min = (ahora - Date.parse(resumen.ultima_actualizacion)) / 60000;
  return responder({ mensaje: `actualización reciente hace ${Math.trunc(min)} min. `
    + `Espera ${Math.trunc(aj.minMinutosActualizacion - min)} min más para evitar gastar cuota de más.` });
}

async function validar(request, url, env, almacen) {
  const { no, aviso } = await exigirSecreto(request, url, env, json);
  if (no) return no;
  const responder = (obj, status) => jsonConAviso(obj, aviso, status);
  const val = await almacen.leerDoc("validacion_resumen");
  if (val && val.estado === "calculando") return responder({ mensaje: "ya hay una validación en curso" });
  const t = url.searchParams.get("temporada");
  const temporada = t !== null && /^\d+$/.test(t) ? Number(t) : null;
  await almacen.escribir([almacen.sentenciaDoc("pedido_validar", { temporada })]);
  return responder({ mensaje: "validación iniciada: avanza una liga por minuto cuando la web está al día",
    consulta: "/api/validacion" });
}

// El panel de visitas. Sin secreto, una página con un campo de contraseña y su script
// (public/visitas-panel.js), que pide el panel con el secreto en la cabecera y lo pinta:
// nada lo guarda, al recargar se vuelve a pedir. Con secreto (la cabecera, o aún
// ?token=), el panel ya pintado. Las dos, noindex y con su propia CSP.
const CSP_PANEL = "default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; "
  + "form-action 'none'; frame-ancestors 'none'";
const CSP_ENTRADA = "default-src 'none'; script-src 'self'; connect-src 'self'; style-src 'unsafe-inline'; "
  + "base-uri 'none'; form-action 'none'; frame-ancestors 'none'";
const pagina = (html, csp) => new Response(html, { headers: { ...CABECERAS,
  "Content-Type": "text/html; charset=utf-8", "Content-Security-Policy": csp, "X-Robots-Tag": "noindex" } });

async function panelVisitas(request, url, env, almacen) {
  if (!request.headers.has("Authorization") && !url.searchParams.has("token")) {
    return pagina(htmlEntradaVisitas(), CSP_ENTRADA);
  }
  const { no, aviso } = await exigirSecreto(request, url, env, json);
  if (no) return no;
  return pagina(htmlVisitas(await resumenVisitas(almacen, env), aviso), CSP_PANEL);
}

async function apiVisitas(request, url, env, almacen) {
  const { no, aviso } = await exigirSecreto(request, url, env, json);
  return no || jsonConAviso(await resumenVisitas(almacen, env), aviso);
}

// Con el secreto en la URL, la respuesta lleva el aviso de que eso deja de valer.
const jsonConAviso = (obj, aviso, status = 200) => json(aviso ? { aviso, ...obj } : obj, status);

// Lo que mira la vigilancia (.github/workflows/vigilancia.yml): que la web se actualiza,
// que las pasadas del cron no mueren (muertes: seguidas; muertes_hoy: en el día de Lima) y
// que los CSV de tiros a puerta se bajan (tiros: cuántos fallan y desde cuándo el que más).
async function salud(almacen, env) {
  const reloj = new Reloj(ajustes(env).tz);
  const ahora = Date.now();
  const [resumen, muertes, cache] = await Promise.all([
    almacen.leerDoc("resumen"), almacen.leerMuertes(reloj.local(ahora).fecha), almacen.cargarCache(["tiros"])]);
  const e = resumen || {};
  const fallan = Object.values(cache.seccion("tiros")).filter((t) => t && t.fallo)
    .map((t) => t.fallando_desde || t.actualizado).sort((a, b) => Date.parse(a) - Date.parse(b));
  return {
    ok: true,
    estado: e.estado ?? "sin_datos",
    total: e.total ?? 0,
    pendientes: e.pendientes ?? 0,
    ultima_actualizacion: e.ultima_actualizacion ?? null,
    muertes: muertes.seguidas,
    muertes_hoy: muertes.hoy,
    tiros: { fallan: fallan.length, desde: fallan[0] ?? null },
    hora: reloj.iso(ahora),
  };
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const rutas = {
      "/api/estado": async (almacen) =>
        condicional(request, (await almacen.leerDocTexto("estado")) ?? JSON.stringify(ESTADO_VACIO)),
      "/api/ligas": async (almacen) => json(await apiLigas(almacen)),
      "/api/validacion": async (almacen) =>
        condicional(request, (await almacen.leerDocTexto("validacion")) ?? JSON.stringify(SIN_EJECUTAR)),
      "/api/registro": async (almacen) =>
        condicional(request, (await almacen.leerDocTexto("registro_publico")) ?? JSON.stringify(REGISTRO_VACIO)),
      "/salud": async (almacen) => json(await salud(almacen, env)),
      "/actualizar": (almacen) => actualizar(request, url, env, almacen),
      "/validar": (almacen) => validar(request, url, env, almacen),
      "/api/contar": (almacen) => contar(request, env, almacen, CABECERAS),
      "/api/visitas": (almacen) => apiVisitas(request, url, env, almacen),
      "/visitas": (almacen) => panelVisitas(request, url, env, almacen),
      "/robots.txt": async () => texto(robots(url.origin), "text/plain; charset=utf-8"),
      "/sitemap.xml": async (almacen) => texto(await sitemap(almacen, url.origin, env), "application/xml; charset=utf-8"),
      "/api/resultados": async (almacen) => {
        const d = await apiResultados(almacen, env, url.searchParams.get("semana"));
        return d.estado === "no_encontrado" ? json(d, 404) : condicional(request, JSON.stringify(d));
      },
      "/api/porra/clasificacion": async (almacen) =>
        condicional(request, JSON.stringify(await apiClasificacion(almacen, env, url.searchParams.get("periodo")))),
      "/porra": (almacen) => paginaPorra(request, env, almacen),
    };
    for (const r of Object.keys(RUTAS_CUENTA)) rutas[r] = (almacen) => new Cuentas(request, env, almacen, CABECERAS).atender();
    for (const r of Object.keys(RUTAS_AVISOS)) rutas[r] = (almacen) => atenderAvisos(request, env, almacen, CABECERAS);
    for (const r of Object.keys(RUTAS_CALENDARIO)) rutas[r] = (almacen) => atenderCalendario(request, env, almacen, CABECERAS);
    const enlace = url.pathname.match(/^\/partido\/(\d{1,12})\/?$/);
    const tabla = url.pathname.match(/^\/api\/tabla\/([A-Z0-9]{2,4})$/);
    const equipo = url.pathname.match(/^\/(api\/)?equipo\/(\d{1,9})\/?$/);
    const previa = url.pathname.match(/^\/api\/previa\/(\d{1,12})$/);
    const calendario = url.pathname.match(/^\/calendario\/([a-z2-7]{26})\.ics$/);
    const liga = url.pathname.match(/^\/liga\/([A-Z0-9]{2,4})\/?$/);
    const resultados = url.pathname.match(/^\/resultados(?:\/(\d{4}-\d{2}-\d{2}))?\/?$/);
    const ruta = rutas[url.pathname]
      || (enlace && ((almacen) => paginaPartido(request, env, almacen, Number(enlace[1]))))
      || (equipo && (equipo[1]
        ? async (almacen) => {
          const d = await apiEquipo(almacen, env, Number(equipo[2]));
          return d.estado === "listo" ? condicional(request, JSON.stringify(d)) : json(d, 404);
        }
        : (almacen) => paginaEquipo(request, env, almacen, Number(equipo[2]))))
      || (previa && (async (almacen) => {
        const d = await apiPrevia(almacen, Number(previa[1]));
        return d.estado === "listo" ? condicional(request, JSON.stringify(d)) : json(d, 404);
      }))
      || (calendario && ((almacen) => servirCalendario(request, env, almacen, calendario[1])))
      || (liga && ((almacen) => paginaLiga(request, env, almacen, liga[1])))
      || (resultados && ((almacen) => paginaResultados(request, env, almacen, resultados[1] || null)))
      || (tabla && (async (almacen) => (CODIGOS_TABLA.includes(tabla[1])
        ? condicional(request, (await almacen.leerDocTexto("tabla:" + tabla[1])) ?? JSON.stringify(TABLA_PENDIENTE))
        : json({ error: "no hay tabla de esa liga" }, 404))));
    if (!ruta) return env.ASSETS.fetch(request);   // lo demás: los archivos de public/
    const metodos = url.pathname === "/api/contar" ? ["POST"]
      : RUTAS_CUENTA[url.pathname] || RUTAS_AVISOS[url.pathname] || RUTAS_CALENDARIO[url.pathname] || ["GET", "HEAD"];
    if (!metodos.includes(request.method)) {
      return new Response("Método no permitido", { status: 405, headers: { ...CABECERAS, Allow: metodos.join(", ") } });
    }
    try {
      return await ruta(new Almacen(env.DB));
    } catch (e) {
      // El detalle va a los logs, no a la respuesta: puede llevar SQL o rutas internas.
      console.error(`${url.pathname}: ${(e && e.stack) || e}`);
      return json({ error: "error interno" }, 500);
    }
  },

  // El runtime espera a la promesa que devuelve scheduled() (hasta 15 minutos).
  async scheduled(controller, env) {
    const r = await tick(env);
    if (r.tarea) console.log(JSON.stringify(r));
  },
};
