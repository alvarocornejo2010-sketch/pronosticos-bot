// Lo que leen los buscadores sin JavaScript (compartir.js, equipos.js, ligas.js) y lo que
// el cron les manda por IndexNow (indexnow.js), sin Worker ni red: el texto de un
// partido, de un equipo y de una liga, con los enteros de la web, todo escapado y con sus
// enlaces; las marcas de index.html, una de cada; y las direcciones de IndexNow, todas la
// primera vez y luego solo lo nuevo, sin perder nada si la petición falla.
// Uso: node pruebas/paginas.mjs
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { CODIGOS, datosLd, equipoConLiga, etiquetasOg, filaResultado, migaLiga, migas, paginaConTarjeta, partidoLd,
  textoPartido, veredicto } from "../worker/compartir.js";
import { textoEquipo } from "../worker/equipos.js";
import { textosLiga } from "../worker/ligas.js";
import { lunesDe, resumirSemana, textosResultados } from "../worker/resultados.js";
import { avisarBuscadores, horasRetryAfter, ordenDestinos, tocaIndexnow, HORAS_INDEXNOW } from "../worker/indexnow.js";
import { textosPorra } from "../worker/porra.js";
import { ARCHIVOS_WEB } from "../worker/visitas.js";
import { INDEXNOW_CLAVE, INDEXNOW_DESTINOS } from "../worker/config.js";
import { Reloj } from "../worker/tiempo.js";

const reloj = new Reloj("America/Lima");
const ficha = {
  id: 7, local: "FC Internazionale Milano", local_corto: "Inter", visita: "Shakhtar <b>&", local_id: 108, visita_id: 0,
  liga: "Champions League", liga_codigo: "CL", utcDate: "2026-10-22T19:00:00Z", prob_local: 54.4, prob_empate: 23.4,
  prob_visita: 22.2, xg_local: 1.8, xg_visita: 0.95, prob_mas_25: 52.6, prob_ambos: 47.4,
  marcadores: [[1, 0, 11.6], [2, 1, 9.4], [1, 1, 9.2]],
};

// los datos estructurados (JSON-LD) de un partido: quién juega, cuándo y de qué competición,
// con su camino (la Champions tiene página; un equipo sin id, no), dentro del bloque og y
// sin que un nombre pueda cerrar la etiqueta
{
  const O = "https://x.workers.dev";
  const ld = datosLd(partidoLd(O, ficha, "la descripción"), migas(O, migaLiga("CL"), ["Inter – Shakhtar", "/partido/7"]), null);
  assert.ok(ld.startsWith('<script type="application/ld+json">') && ld.endsWith("</script>"));
  const dentro = ld.slice(ld.indexOf(">") + 1, ld.lastIndexOf("</script>"));
  assert.ok(!dentro.includes("<") && dentro.includes("Shakhtar \\u003cb>&"), dentro);
  const [partido, camino] = JSON.parse(dentro)["@graph"];
  assert.equal(JSON.parse(dentro)["@context"], "https://schema.org");
  assert.deepEqual([partido["@type"], partido.name, partido.startDate, partido.url, partido.description],
    ["SportsEvent", "FC Internazionale Milano – Shakhtar <b>&", "2026-10-22T19:00:00Z", O + "/partido/7", "la descripción"]);
  assert.deepEqual(partido.homeTeam, { "@type": "SportsTeam", name: "FC Internazionale Milano", sport: "Fútbol", url: O + "/equipo/108" });
  assert.deepEqual(partido.awayTeam, { "@type": "SportsTeam", name: "Shakhtar <b>&", sport: "Fútbol" });
  assert.deepEqual(partido.superEvent, { "@type": "SportsEvent", name: "Champions League", url: O + "/liga/CL" });
  assert.equal(partido.location, undefined);   // la API no da el estadio: no se inventa
  assert.deepEqual(camino.itemListElement.map((x) => [x.position, x.name, x.item]),
    [[1, "Pronósticos", O + "/"], [2, "Champions League", O + "/liga/CL"], [3, "Inter – Shakhtar", O + "/partido/7"]]);
  // una liga que no es de la web no tiene miga ni dirección; un escudo que no es https no va
  assert.equal(migaLiga("XX"), null);
  assert.equal(migas(O, migaLiga("XX"), ["A", "/a"]).itemListElement.length, 2);
  assert.equal(partidoLd(O, { ...ficha, liga_codigo: "XX" }, "").superEvent.url, undefined);
  assert.deepEqual(equipoConLiga(O, "Arsenal FC", 57, "https://crests.football-data.org/57.png", "PL"),
    { "@type": "SportsTeam", name: "Arsenal FC", sport: "Fútbol", url: O + "/equipo/57", logo: "https://crests.football-data.org/57.png",
      memberOf: { "@type": "SportsOrganization", name: "Premier League", url: O + "/liga/PL" } });
  assert.equal(equipoConLiga(O, "X", 5, "http://sin-https/x.png", null).logo, undefined);
  // en el bloque og, antes de su cierre; sin datos, el bloque de siempre
  const og = etiquetasOg(O, "/partido/7", "t", "d", undefined, ld);
  assert.ok(og.endsWith(ld + "\n<!-- /og -->") && og.split("<!-- og -->").length === 2, og);
  assert.ok(!etiquetasOg(O, "/partido/7", "t", "d").includes("ld+json"));
  console.log("datos estructurados: el partido con sus equipos y su liga, su camino, y los nombres sin poder cerrar la etiqueta");
}

// el partido: los enteros de la tabla (55, 23, 22), la doble oportunidad sumada de ellos,
// el veredicto de la web, todo escapado, y solo los enlaces que existen
const t = textoPartido(ficha, null, reloj);
assert.equal(t.h1, "Inter – Shakhtar <b>&: pronóstico");
assert.ok(t.html.includes("Quién gana: Inter 55 % · empate 23 % · Shakhtar &lt;b&gt;&amp; 22 %."), t.html);
assert.ok(t.html.includes("Doble oportunidad: 1X 78 % · X2 45 % · 12 77 %."));
assert.ok(t.html.includes("Goles esperados: Inter 1.80 · Shakhtar &lt;b&gt;&amp; 0.95."));
assert.ok(t.html.includes("Más de 2.5 goles: 53 % · ambos marcan: 47 %."));
assert.ok(t.html.includes("Marcadores más probables: 1–0 (12 %), 2–1 (9 %), 1–1 (9 %)."));
assert.ok(t.html.includes("<b>Favorito: Inter.</b> Sin ser claro. De cada 10 partidos así, gana unos 6."));
assert.ok(t.html.includes("jueves 22 de octubre de 2026, 14:00 (hora de Lima)"));
assert.ok(t.html.includes('<a href="/equipo/108">Inter</a>') && !t.html.includes("/equipo/0"));
assert.ok(t.html.includes('<a href="/liga/CL">Champions League</a>') && t.html.includes('<a href="/">'));
assert.ok(t.html.includes('<a href="/liga/CL">Todos los partidos de la Champions League</a>'));
assert.ok(!t.html.includes("<b>&") && !t.html.includes("Shakhtar <b>"));
assert.deepEqual(veredicto({ ...ficha, prob_local: 30, prob_empate: 36, prob_visita: 34 }),
  { titulo: "Partido parejo", frase: "Lo más probable es el empate, con 36 %." });
assert.deepEqual(veredicto({ ...ficha, prob_local: 70.2, prob_empate: 18, prob_visita: 11.8 }).titulo, "Favorito claro: Inter");
// con resultado: el marcador y si acertó, si lo publicado era de antes de empezar
const fin = textoPartido(ficha, { gl: 2, gv: 1, contado: 1 }, reloj).html;
assert.ok(fin.includes("<b>Final: Inter 2-1 Shakhtar &lt;b&gt;&amp;.</b> Acertó el favorito."), fin);
const sorpresa = textoPartido(ficha, { gl: 0, gv: 0, contado: 1 }, reloj).html;
assert.ok(sorpresa.includes("Sorpresa: el favorito era Inter."));
assert.ok(!textoPartido(ficha, { gl: 0, gv: 0, contado: 0 }, reloj).html.includes("Sorpresa"));
// sin predicción todavía, ni liga conocida
const sin = textoPartido({ id: 9, local: "A", visita: "B", liga: "Otra", liga_codigo: "XX", utcDate: ficha.utcDate }, null, reloj);
assert.ok(sin.html.includes("El pronóstico se está calculando") && !sin.html.includes("/liga/") && !sin.html.includes("/equipo/"));
console.log("partido: el texto de su detalle, con los enteros de la web, escapado y con sus enlaces");

// la página: las tres marcas cambiadas (un "$'" en un nombre no es un patrón de
// reemplazo); sin etiquetas (no existe), la de siempre y fuera de Google
const plantilla = "<head><!-- og --><title>x</title><!-- /og --></head><h1><!-- h1 -->Portada<!-- /h1 --></h1>"
  + "<div id=\"vista\"><!-- texto --><p>las ligas</p><!-- /texto --></div>";
const env = { ASSETS: { fetch: async () => new Response(plantilla, { headers: { "Content-Type": "text/html" } }) } };
const req = new Request("https://x.dev/partido/7");
const pag = await (await paginaConTarjeta(req, env, "<!-- og --><title>t</title><!-- /og -->",
  { h1: "A$'B <i>", html: "<div class=\"escrito\">C$&D</div>" })).text();
assert.equal(pag, "<head><!-- og --><title>t</title><!-- /og --></head><h1>A$&#39;B &lt;i&gt;</h1>"
  + "<div id=\"vista\"><div class=\"escrito\">C$&D</div></div>");
const nadie = await paginaConTarjeta(req, env, null, { h1: "no", html: "no" });
assert.equal(await nadie.text(), plantilla);
assert.equal(nadie.headers.get("X-Robots-Tag"), "noindex");
// index.html: cada marca una vez (una de más, en un comentario, se comería la página) y
// la portada enlaza con las páginas de todas las ligas
const index = readFileSync(new URL("../public/index.html", import.meta.url), "utf8");
for (const m of ["og", "/og", "h1", "/h1", "texto", "/texto"]) {
  assert.equal(index.split(`<!-- ${m} -->`).length - 1, 1, `<!-- ${m} --> tiene que salir una vez`);
}
const portada = index.slice(index.indexOf("<!-- texto -->"), index.indexOf("<!-- /texto -->"));
assert.deepEqual(new Set([...portada.matchAll(/href="\/liga\/([A-Z0-9]+)"/g)].map((m) => m[1])), CODIGOS);
console.log("página: título, h1 y texto cambiados; index.html con una marca de cada y las ligas en la portada");

// listas: un resultado con lo que dijo la web
assert.equal(filaResultado({ ...ficha, id: 7 }, 1, 1, reloj),
  '<li><a href="/partido/7">jue 22 oct · Inter 1-1 Shakhtar &lt;b&gt;&amp;</a>. La web daba Inter 55 % · empate 23 %'
  + " · Shakhtar &lt;b&gt;&amp; 22 %. Sorpresa: el favorito era Inter.</li>");

// el equipo: su puesto, su forma, su fuerza, sus partidos y lo que dijo la web
const equipo = {
  id: 108, nombre: "FC Internazionale Milano", corto: "Inter", liga: "SA", liga_nombre: "Serie A",
  tabla: { pos: 2, pj: 9, g: 6, e: 2, p: 1, gf: 18, gc: 7, pts: 20, equipos: 20 },
  fuerza: { ataque: 1.318, defensa: 0.82, partidos: 47, puesto_ataque: 3, puesto_defensa: 1, equipos: 20 },
  forma: [{ local: true, rival: "Torino <x>", rival_corto: null, gf: 2, gc: 0 }, { local: false, rival_corto: "Roma", gf: 1, gc: 1 }],
  ultimos: [{ ...ficha, gl: 3, gv: 0 }],
};
const te = textoEquipo(equipo, [ficha], reloj);
assert.equal(te.h1, "Inter: próximos partidos y pronóstico");
assert.ok(te.html.includes('<a href="/liga/SA">Serie A</a> · 2.º de 20 con 20 puntos en 9 partidos: 6 ganados, 2 empatados'
  + " y 1 perdido, 18 goles a favor y 7 en contra."), te.html);
assert.ok(te.html.includes("Últimos de liga: G 2-0 ante Torino &lt;x&gt; (en casa) · E 1-1 ante Roma (fuera)."));
assert.ok(te.html.includes("Marca un 32 % más que un equipo medio de la Serie A contra las mismas defensas (3.º de 20) y encaja"
  + " un 18 % menos contra los mismos ataques (1.º). Es lo que usa el modelo, con sus 47 partidos"));
assert.ok(te.html.includes('<li><a href="/partido/7">jue 22 oct, 14:00 · Inter – Shakhtar &lt;b&gt;&amp;</a>. Inter 55 %'));
assert.ok(te.html.includes("<h2>Lo que dijo la web</h2>") && te.html.includes("Inter 3-0 Shakhtar"));
assert.ok(te.html.includes('<a href="/liga/SA">Tabla y partidos de la Serie A</a>'));
const solo = textoEquipo({ ...equipo, tabla: null, fuerza: null, forma: [], ultimos: [], liga: null }, [], reloj);
assert.ok(solo.html.includes("No juega en los próximos días.") && !solo.html.includes("/liga/"));
console.log("equipo: puesto, forma, fuerza, próximos partidos y lo que dijo la web");

// la liga: sus partidos, su tabla en orden con su puesto y enlaces, lo que dijo la web
// y las demás ligas
const liga = textosLiga("PD", {
  partidos: [{ ...ficha, liga: "La Liga", liga_codigo: "PD", media_local: 1.476, media_visita: 1.181 }],
  equipos: [{ id: 81, nombre: "FC Barcelona", corto: "Barça", pos: 2, pts: 19, pj: 9, gf: 20, gc: 9 },
    { id: 86, nombre: "Real Madrid CF", corto: "Real <M>", pos: 1, pts: 21, pj: 9, gf: 19, gc: 6 }],
  ultimos: [],
}, reloj);
assert.equal(liga.titulo, "Pronósticos de La Liga");
assert.equal(liga.texto.h1, "Pronósticos de La Liga");
assert.ok(liga.descripcion.startsWith("1 partido de La Liga en los próximos días") && liga.descripcion.includes("Próximo: Inter –"));
assert.ok(liga.texto.html.includes("media de goles: 1.48 del local y 1.18 del visitante"));
const h = liga.texto.html;
assert.ok(h.indexOf('<li value="1"><a href="/equipo/86">Real &lt;M&gt;</a>: 21 puntos en 9 partidos, 19-6 en goles</li>')
  < h.indexOf('<li value="2"><a href="/equipo/81">'), h);
assert.ok(h.includes('<a href="/liga/CL">Champions League</a>') && !h.includes('href="/liga/PD"') && !h.includes("Lo que dijo la web"));
assert.equal(textosLiga("BSA", { partidos: [], equipos: [], ultimos: [] }, reloj).titulo, "Pronósticos del Brasileirão");
assert.equal(textosLiga("PL", { partidos: [], equipos: [], ultimos: [] }, reloj).titulo, "Pronósticos de la Premier League");
console.log("liga: próximos partidos, tabla en orden y enlaces a las demás ligas");

// el historial de aciertos: lo sumado (el favorito con el entero de la web: 60 es claro)
// y el texto de la semana, con sus días, sus ligas y las semanas vecinas
const jugado = (id, liga_codigo, utcDate, p, gl, gv) => ({ ...ficha, id, liga_codigo, liga: liga_codigo, utcDate,
  fecha: reloj.local(Date.parse(utcDate)).fecha, prob_local: p[0], prob_empate: p[1], prob_visita: p[2], gl, gv });
const semana = [jugado(21, "PD", "2026-10-26T20:00:00Z", [59.6, 25, 15.4], 2, 0),   // 60 con los enteros: claro, acierta
  jugado(22, "PD", "2026-10-27T01:00:00Z", [30, 40, 30], 1, 0),                   // favorito el empate: falla
  jugado(23, "SA", "2026-11-01T18:00:00Z", [20, 30, 50], 0, 2)];                  // intermedio, acierta
const res = resumirSemana(semana);
assert.deepEqual(res.total, [3, 2, 1.496]);
assert.deepEqual(res.tramos, { claros: [1, 1, 0.596], medios: [1, 1, 0.5], renidos: [1, 0, 0.4] });
assert.deepEqual(res.ligas, { PD: [2, 1, 0.996], SA: [1, 1, 0.5] });
assert.equal(lunesDe("2026-11-01"), "2026-10-26");
assert.equal(lunesDe("2026-10-26"), "2026-10-26");
const tr = textosResultados({ semana: "2026-10-26", anterior: "2026-10-19", siguiente: null, resumen: res, partidos: semana },
  reloj, true);
assert.equal(tr.titulo, "Resultados de la semana del 26 oct al 1 nov");
assert.ok(tr.descripcion.startsWith("Semana del 26 oct al 1 nov: acertó el favorito en 2 de 3 (67 %); sus probabilidades esperaban 1."));
assert.ok(tr.texto.html.includes("<b>Acertó el favorito en 2 de 3 (67 %)"), tr.texto.html);
assert.ok(tr.texto.html.includes("Favoritos claros (60 % o más): acertó el favorito en 1 de 1 (100 %)"));
assert.ok(tr.texto.html.includes('<a href="/liga/PD">La Liga</a>: acertó el favorito en 1 de 2'), tr.texto.html);
// los días en hora de Lima: el de las 01:00 UTC del 27 es el lunes 26
assert.ok(tr.texto.html.includes("<h2>Lunes 26 oct</h2>") && tr.texto.html.includes("<h2>Domingo 1 nov</h2>"));
assert.ok(!tr.texto.html.includes("<h2>Martes"));
assert.ok(tr.texto.html.includes('<a href="/partido/22">lun 26 oct · Inter 1-0 Shakhtar &lt;b&gt;&amp;</a>.'));
assert.ok(tr.texto.html.includes("Sorpresa: lo más probable era el empate."));
assert.ok(tr.texto.html.includes('<a href="/resultados/2026-10-19">Semana del 19 oct al 25 oct</a>'));
assert.ok(!tr.texto.html.includes("Shakhtar <b>"));
const vacia = textosResultados({ semana: "2026-10-26", anterior: null, siguiente: null, resumen: resumirSemana([]),
  partidos: [] }, reloj, false);
assert.ok(vacia.descripcion.includes("sin partidos terminados") && vacia.titulo.startsWith("Resultados: "));
console.log("resultados: lo sumado por tramo y por liga, y el texto de la semana con sus días y sus vecinas");

// IndexNow: cuándo toca
const aj = { indexnowUrls: ["https://www.bing.com/indexnow"], urlWeb: "https://pronosticos-bot.alvarocornejo2010.workers.dev" };
const listo = { estado: "listo" }, ahora = Date.parse("2026-10-29T12:00:00Z"), H = 3600000;
assert.equal(tocaIndexnow(null, listo, aj, ahora), "nunca se ha hecho");
assert.equal(tocaIndexnow(null, { estado: "actualizando" }, aj, ahora), null);
assert.equal(tocaIndexnow(null, listo, { ...aj, indexnowUrls: [] }, ahora), null);
assert.equal(tocaIndexnow({ actualizado: ahora - (HORAS_INDEXNOW * H - 60000) }, listo, aj, ahora), null);
assert.equal(tocaIndexnow({ actualizado: ahora - HORAS_INDEXNOW * H }, listo, aj, ahora), `la última hace ${HORAS_INDEXNOW} h`);
// tras un fallo, lo que diga su espera
const fallido = (h) => ({ actualizado: ahora - h * H, texto: JSON.stringify({ estado: 429, espera_h: 12 }) });
assert.equal(tocaIndexnow(fallido(6), listo, aj, ahora), null);
assert.equal(tocaIndexnow(fallido(12), listo, aj, ahora), "la última hace 12 h");
assert.equal(horasRetryAfter("7200", ahora), 2);
assert.equal(horasRetryAfter("90", ahora), 1);
assert.equal(horasRetryAfter(new Date(ahora + 5.5 * H).toUTCString(), ahora), 6);
assert.equal(horasRetryAfter("mañana", ahora) + horasRetryAfter(null, ahora) + horasRetryAfter("0", ahora), 0);

// IndexNow: qué manda. Una base de mentira con lo justo: los partidos de la ventana con
// predicción, los resultados (con cuándo se liquidaron) y los equipos de las tablas.
const base = {
  ventana: [{ id: 11, liga: "PD", local_id: 86, visita_id: 81 }, { id: 12, liga: "CL", local_id: 5, visita_id: 6 }],
  resultados: [{ id: 3, liga: "SA", utc: "2026-10-25T18:00:00Z", contado: 1, liquidado: 1000, local_id: 108, visita_id: 100 }],
  tablas: [[86, "2026-10-29"], [81, "2026-10-29"], [108, "2026-10-28"]],
};
const docs = [];
const almacen = {
  consultar: (fn) => fn(),
  escribir: async (s) => docs.push(...s),
  sentenciaDoc: (clave, valor) => ({ clave, valor: JSON.parse(JSON.stringify(valor)) }),
  db: {
    prepare: (sql) => ({ sql, bind(...a) { return { sql, a }; },
      all: async () => ({ results: base.tablas.map(([id, cuando]) => ({ id, cuando })) }) }),
    batch: async ([v, r]) => (v.sql.includes("resultados_por_fecha")   // la primera y la última semana con resultados
      ? [base.resultados.map((x) => x.utc).sort(), base.resultados.map((x) => x.utc).sort().reverse()]
        .map((l) => ({ results: [{ utc: l[0] }] }))
      : [{ results: base.ventana }, { results: base.resultados.filter((x) => x.liquidado > r.a[0]) }]),
  },
};
const enviadas = [];
let respuesta = 200, cabeceras = {};
const falso = async (url, op) => {
  enviadas.push({ url, ...JSON.parse(op.body) });
  return new Response("", { status: respuesta, headers: cabeceras });
};
const ultimo = () => docs[docs.length - 1].valor;
const origen = aj.urlWeb;

// la primera vez: la portada, todas las ligas, los partidos, todos los equipos y los resultados
let r = await avisarBuscadores(almacen, aj, null, ahora, falso);
assert.deepEqual(r, { urls: 1 + CODIGOS.size + 3 + 6 + 2, estado: 200 });
let e = enviadas.at(-1);
assert.equal(e.url, aj.indexnowUrls[0]);
assert.equal(e.host, "pronosticos-bot.alvarocornejo2010.workers.dev");
assert.equal(e.key, INDEXNOW_CLAVE);
assert.equal(e.keyLocation, `${origen}/${INDEXNOW_CLAVE}.txt`);
assert.equal(e.urlList[0], origen + "/");
for (const c of CODIGOS) assert.ok(e.urlList.includes(`${origen}/liga/${c}`), c);
for (const x of ["/partido/11", "/partido/12", "/partido/3", "/equipo/86", "/equipo/81", "/equipo/108", "/equipo/100",
  "/equipo/5", "/equipo/6", "/resultados", "/resultados/2026-10-19"]) assert.ok(e.urlList.includes(origen + x), x);
assert.equal(new Set(e.urlList).size, e.urlList.length);
assert.deepEqual(ultimo(), { hecha: "2026-10-29T12:00:00.000Z", urls: r.urls, al_dia: true, desde: 1000, enviados: [11, 12],
  estado: 200, destino: aj.indexnowUrls[0] });
// la clave que se manda es la del archivo que se publica
assert.equal(readFileSync(new URL(`../public/${INDEXNOW_CLAVE}.txt`, import.meta.url), "utf8").trim(), INDEXNOW_CLAVE);

// sin cambios: no se manda nada
r = await avisarBuscadores(almacen, aj, ultimo(), ahora + 3 * H, falso);
assert.deepEqual(r, { urls: 0, estado: null });
assert.equal(enviadas.length, 1);
assert.deepEqual(ultimo().enviados, [11, 12]);

// un partido nuevo en la ventana y otro que terminó: solo ellos, sus equipos, sus ligas y la portada
base.ventana.push({ id: 13, liga: "PL", local_id: 61, visita_id: 62 });
base.resultados.push({ id: 4, liga: "PD", utc: "2026-10-28T20:00:00Z", contado: 1, liquidado: 2000, local_id: 86, visita_id: 90 });
r = await avisarBuscadores(almacen, aj, ultimo(), ahora + 6 * H, falso);
e = enviadas.at(-1);
assert.deepEqual(e.urlList.map((u) => u.slice(origen.length)).sort(), ["/", "/equipo/61", "/equipo/62", "/equipo/86",
  "/equipo/90", "/liga/PD", "/liga/PL", "/partido/13", "/partido/4", "/resultados", "/resultados/2026-10-26"]);
assert.equal(ultimo().desde, 2000);
assert.deepEqual(ultimo().enviados, [11, 12, 13]);

// si falla, se apunta sin mover lo mandado: la vez siguiente va otra vez
base.resultados.push({ id: 5, liga: "BL1", utc: "2026-10-29T01:00:00Z", contado: 1, liquidado: 3000, local_id: 1, visita_id: 2 });
respuesta = 500;
r = await avisarBuscadores(almacen, aj, ultimo(), ahora + 9 * H, falso);
assert.equal(r.estado, 500);
assert.equal(ultimo().desde, 2000);
assert.ok(ultimo().al_dia && "error" in ultimo());
assert.deepEqual([ultimo().fallos, ultimo().espera_h], [1, 2 * HORAS_INDEXNOW]);
// cada fallo seguido dobla la espera, hasta 24 h, salvo que Retry-After pida más (hasta 48)
respuesta = 429;
r = await avisarBuscadores(almacen, aj, ultimo(), ahora + 15 * H, falso);
assert.deepEqual([ultimo().fallos, ultimo().espera_h, ultimo().desde], [2, 4 * HORAS_INDEXNOW, 2000]);
await avisarBuscadores(almacen, aj, ultimo(), ahora + 27 * H, falso);
await avisarBuscadores(almacen, aj, ultimo(), ahora + 51 * H, falso);
assert.deepEqual([ultimo().fallos, ultimo().espera_h], [4, 24]);
cabeceras = { "Retry-After": "129600" };
await avisarBuscadores(almacen, aj, ultimo(), ahora + 75 * H, falso);
assert.deepEqual([ultimo().espera_h, ultimo().retry_after], [36, "129600"]);
cabeceras = { "Retry-After": "999999" };
await avisarBuscadores(almacen, aj, ultimo(), ahora + 111 * H, falso);
assert.equal(ultimo().espera_h, 48);
cabeceras = {};
respuesta = 202;   // aceptado, la clave aún sin comprobar: vale igual
r = await avisarBuscadores(almacen, aj, ultimo(), ahora + 160 * H, falso);
assert.ok(enviadas.at(-1).urlList.includes(origen + "/partido/5") && r.estado === 202 && ultimo().desde === 3000);
assert.ok(!("fallos" in ultimo()) && !("espera_h" in ultimo()));   // al llegar, la espera vuelve a ser la de siempre

// la primera vez que falla, la siguiente sigue siendo la primera: van todas las ligas
docs.length = 0;
respuesta = 403;
await avisarBuscadores(almacen, aj, null, ahora, falso);
assert.equal(ultimo().al_dia, false);
respuesta = 200;
await avisarBuscadores(almacen, aj, ultimo(), ahora + 3 * H, falso);
assert.ok(enviadas.at(-1).urlList.includes(origen + "/liga/BSA") && enviadas.at(-1).urlList.includes(origen + "/equipo/108"));
// y si falla la red, también
base.resultados.push({ id: 6, liga: "FL1", utc: "2026-10-29T19:00:00Z", contado: 0, liquidado: 4000, local_id: 3, visita_id: 4 });
const antes = ultimo();
const sinRed = async () => { throw new TypeError("fetch failed"); };
r = await avisarBuscadores(almacen, aj, antes, ahora + 6 * H, sinRed);
assert.deepEqual(r, { urls: 5, estado: 0 });
assert.ok(ultimo().desde === antes.desde && ultimo().error === "fetch failed");
console.log("IndexNow: la primera vez todo, luego solo lo nuevo, y lo que falla se vuelve a mandar, cada vez más tarde");

// IndexNow con varios destinos: se prueban en orden hasta que uno acepta (lo mismo a cada
// uno), y la vez siguiente se empieza por el que aceptó, también tras una vez sin cambios
const bing = "https://www.bing.com/indexnow", yandex = "https://yandex.com/indexnow", seznam = "https://search.seznam.cz/indexnow";
assert.deepEqual(ordenDestinos(INDEXNOW_DESTINOS, null), INDEXNOW_DESTINOS);
assert.deepEqual(ordenDestinos([bing, yandex, seznam], seznam), [seznam, bing, yandex]);
assert.deepEqual(ordenDestinos([bing, yandex], "https://otro.example/indexnow"), [bing, yandex]);   // uno que ya no está
assert.equal(INDEXNOW_DESTINOS[0], bing);
const tres = { ...aj, indexnowUrls: [bing, yandex, seznam] };
const responde = { [bing]: 429, [yandex]: 202, [seznam]: 200 };
const porDestino = async (url, op) => {
  enviadas.push({ url, ...JSON.parse(op.body) });
  return new Response(responde[url] === 429 ? "TooManyRequests" : "", { status: responde[url],
    headers: responde[url] === 429 ? { "Retry-After": "7200" } : {} });
};
const probados = async (fn) => { const n = enviadas.length; await fn(); return enviadas.slice(n).map((x) => x.url); };
docs.length = 0;
assert.deepEqual(await probados(() => avisarBuscadores(almacen, tres, null, ahora, porDestino)), [bing, yandex]);
assert.deepEqual(enviadas.at(-1).urlList, enviadas.at(-2).urlList);
assert.deepEqual([ultimo().estado, ultimo().destino, ultimo().fallidos],
  [202, yandex, [{ destino: bing, estado: 429, error: "TooManyRequests", retry_after: "7200" }]]);
assert.ok(!("fallos" in ultimo()) && !("error" in ultimo()) && ultimo().al_dia);
// sin cambios no se manda nada, pero no se olvida quién aceptó
const quien = ultimo().destino;
assert.deepEqual(await probados(() => avisarBuscadores(almacen, tres, ultimo(), ahora + 3 * H, porDestino)), []);
assert.equal(ultimo().destino, quien);
base.resultados.push({ id: 7, liga: "PL", utc: "2026-10-30T15:00:00Z", contado: 1, liquidado: 5000, local_id: 61, visita_id: 63 });
assert.deepEqual(await probados(() => avisarBuscadores(almacen, tres, ultimo(), ahora + 6 * H, porDestino)), [yandex]);
assert.ok(!("fallidos" in ultimo()) && ultimo().desde === 5000);
// si no acepta ninguno: la espera de siempre (con el Retry-After del primero que se probó, Yandex, que no
// lo trae), lo mandado sin mover y el que aceptó la última vez, para empezar otra vez por él
Object.assign(responde, { [yandex]: 503, [seznam]: 403 });
base.resultados.push({ id: 8, liga: "SA", utc: "2026-10-31T15:00:00Z", contado: 1, liquidado: 6000, local_id: 108, visita_id: 109 });
assert.deepEqual(await probados(() => avisarBuscadores(almacen, tres, ultimo(), ahora + 9 * H, porDestino)), [yandex, bing, seznam]);
assert.deepEqual([ultimo().estado, ultimo().destino, ultimo().fallos, ultimo().espera_h, ultimo().desde],
  [503, yandex, 1, 2 * HORAS_INDEXNOW, 5000]);
assert.deepEqual(ultimo().fallidos.map((f) => [f.destino, f.estado]), [[yandex, 503], [bing, 429], [seznam, 403]]);
// y si luego acepta otro, se queda ese, con todo lo que faltaba
responde[seznam] = 200;
assert.deepEqual(await probados(() => avisarBuscadores(almacen, tres, ultimo(), ahora + 15 * H, porDestino)), [yandex, bing, seznam]);
assert.deepEqual([ultimo().estado, ultimo().destino, ultimo().desde], [200, seznam, 6000]);
assert.ok(enviadas.at(-1).urlList.includes(origen + "/partido/8") && !("fallos" in ultimo()));
console.log("IndexNow: varios destinos en orden hasta que uno acepta, y la vez siguiente primero el que aceptó");
// /porra: qué es y la clasificación (la primera con alguien), con los apodos escapados; sin
// nadie, la invitación
const tp = textosPorra({ periodo: "pasada", desde: "2026-10-26", hasta: "2026-11-01", filas: [
  { puesto: 1, apodo: "Pepe <b>&", jugados: 3, aciertos: 2, web: 1 }, { puesto: 1, apodo: "Otro", jugados: 3, aciertos: 2, web: 2 },
  { puesto: 3, apodo: "Uno", jugados: 1, aciertos: 1, web: 0 }] });
assert.equal(tp.titulo, "La porra: juega contra la web");
assert.equal(tp.texto.h1, "La porra contra la web");
assert.ok(tp.texto.html.includes("<h2>Clasificación, semana del 26 oct al 1 nov</h2>"), tp.texto.html);
assert.ok(tp.texto.html.includes("<li>1. Pepe &lt;b&gt;&amp;: 2 aciertos de 3; la web, 1.</li><li>1. Otro: 2 aciertos de 3; la web, 2.</li>"
  + "<li>3. Uno: 1 acierto de 1; la web, 0.</li>"), tp.texto.html);
assert.ok(!tp.texto.html.includes("<b>&"));
const ts = textosPorra({ periodo: "siempre", desde: null, hasta: null, filas: [{ puesto: 1, apodo: "Uno", jugados: 1, aciertos: 1, web: 1 }] });
assert.ok(ts.texto.html.includes("<h2>Clasificación, desde el principio</h2>"), ts.texto.html);
for (const vacia of [null, { periodo: "siempre", desde: null, filas: [] }]) {
  assert.ok(textosPorra(vacia).texto.html.includes("Todavía no sale nadie en la clasificación"));
}
console.log("/porra: qué es, la clasificación con los apodos escapados, y sin nadie la invitación");
// los archivos de la web cuyos errores acepta el panel de visitas: app.js y los módulos de js/
const modulos = ["app", ...readdirSync(new URL("../public/js/", import.meta.url)).filter((f) => f.endsWith(".js")).map((f) => f.slice(0, -3))];
assert.deepEqual([...ARCHIVOS_WEB].sort(), modulos.sort());
// index.html: un solo punto de entrada (módulo) y los estilos fuera, sin <style> (la CSP no lo dejaría)
const html = readFileSync(new URL("../public/index.html", import.meta.url), "utf8");
assert.ok(html.includes('<script type="module" src="/app.js"></script>') && !/<style\b/.test(html)
  && html.includes('<link rel="stylesheet" href="/estilos.css">'));
console.log(`la web: ${modulos.length} archivos de JavaScript (app.js y js/), los mismos que acepta el panel de visitas; sin <style> en index.html`);
console.log("paginas: OK");
