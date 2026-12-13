import { escudosRotos, estiloTramo, favoritos, htmlInsignia } from "./base.js";
import { tituloEl } from "./dom.js";
import { ICONO_COMPARTIR, ICONO_ESTRELLA, ICONO_ESTRELLA_LLENA, ICONO_FLECHA } from "./iconos.js";
import { esc, htmlEscudo } from "./utilidades.js";
import { ordenar } from "./probabilidades.js";
import { bloqueGrupo, bloquesDePartidos, htmlBloque } from "./fila.js";
import { SIMULACIONES, ZONA_CORTA, cargarTabla, pctZona, puestosDe, tablas, textoPct } from "./tabla.js";
import { htmlFilaResultado } from "./ligas.js";
import { render } from "./render.js";
import { avisar } from "./interaccion.js";
import { contar } from "./visitas.js";
import { pedirSiCambio } from "../app.js";

// ==========================================
// EQUIPO (#/equipo/86)
// La página de cada equipo: arriba, su ficha (su puesto, la proyección de la
// temporada con la misma simulación que la tabla de su liga, su forma y su ataque y
// su defensa frente a los de su liga); luego sus próximos partidos, de /api/estado y
// por su nombre, como Mis equipos; y al final lo que dijo la web de sus últimos
// partidos, contra lo que pasó. Lo de la ficha y el final sale de /api/equipo/86
// (worker/equipos.js, solo en Cloudflare): en Render quedan solo sus partidos.
// ==========================================
const equipos = new Map();

async function cargarEquipo(id) {
  const e = equipos.get(id) || {};
  equipos.set(id, e);
  e.cargando = true;
  e.pedida = Date.now();
  try {
    const r = await pedirSiCambio("/api/equipo/" + id, e.etag);
    if (r.status !== 304) {
      // 404: un equipo que no está en ninguna liga ni juega esta semana (lo dice el cuerpo)
      if (!r.ok && r.status !== 404) throw new Error("HTTP " + r.status);
      e.etag = r.headers.get("ETag");
      e.doc = await r.json();
      e.error = null;
    }
  } catch (err) {
    e.error = "No se pudo cargar el equipo. Se reintenta en un rato.";
  }
  e.cargando = false;
  render();
}

// El nombre de un equipo con un enlace a su página (si se sabe su id).
export function htmlEnlaceEquipo(id, html, clase) {
  return id ? '<a class="' + clase + '" href="#/equipo/' + Number(id) + '">' + html + '</a>'
    : '<span class="' + clase + '">' + html + '</span>';
}

function signoPct(v) {
  const n = Math.round(v);
  return (n > 0 ? "+" : n < 0 ? "−" : "±") + Math.abs(n) + " %";
}

// Su puesto en la proyección: cuántas veces acaba en cada zona de su liga y sus
// puntos medios. La simulación es la de la tabla (tablas, simularPorTandas).
function htmlProyeccion(d) {
  const t = tablas.get(d.liga);
  if (!t || (!t.cargando && Date.now() - t.pedida > 10 * 60000)) cargarTabla(d.liga);
  const doc = t && t.doc && t.doc.estado === "listo" ? t.doc : null;
  const i = doc ? doc.equipos.findIndex(x => x.id === d.id) : -1;
  if (i < 0) return '<p class="nota">La proyección sale en cuanto esté la tabla de su liga.</p>';
  const n = doc.equipos.length, sim = t.sim, listo = sim && sim.hechas >= SIMULACIONES;
  const faltan = doc.restantes.filter(([a, b]) => a === i || b === i).length;
  const casillas = (doc.zonas || []).map(z => {
    const v = listo ? pctZona(sim, i, z, n) : null;
    const txt = v === null ? "…" : textoPct(v);
    const [a, b] = puestosDe(z, n);
    const donde = a === b ? "puesto " + a : "puestos " + a + " a " + b;
    // sin número (aún simulando, o no pasa nunca): gris, con la tinta que aguanta la opacidad de la etiqueta
    const estilo = v === null || txt === "—" ? "--bg:var(--panel-alto);--fg:var(--tinta-2)" : estiloTramo(Math.round(v));
    const etiqueta = z[0] + " (" + donde + "): " + (v === null ? "simulando" : txt === "—" ? "no pasa en ninguna temporada simulada"
      : txt + " % de las temporadas simuladas");
    return '<span class="cas" role="group" style="' + estilo + '" aria-label="' + esc(etiqueta) + '">'
      + '<small aria-hidden="true"><span class="largo">' + esc(z[0]) + '</span><span class="corto">' + esc(ZONA_CORTA[z[0]] || z[0])
      + '</span></small><b aria-hidden="true">' + esc(txt) + '</b>'
      + '<span class="que" aria-hidden="true">' + esc(donde) + '</span></span>';
  }).join("");
  const puntos = listo ? Math.round(sim.puntos[i] / sim.hechas) : null;
  return '<div class="casillas" style="grid-template-columns:repeat(' + (doc.zonas || []).length + ',minmax(0,1fr))">' + casillas + '</div>'
    + '<p class="eq-proy">' + (listo
      ? "Acaba con <b>" + puntos + " puntos</b> de media, con " + faltan + " partido" + (faltan === 1 ? "" : "s") + " por jugar."
      : "Simulando la temporada… " + Math.round(100 * (sim ? sim.hechas : 0) / SIMULACIONES) + " %") + '</p>';
}

// Sus últimos partidos de liga, del más viejo al más nuevo: G, E o P y el marcador.
export function htmlFormaEquipo(forma, aria) {
  if (!forma.length) return "";
  const que = { g: ["G", "Ganó"], e: ["E", "Empató"], p: ["P", "Perdió"] };
  return '<ol class="eq-forma" aria-label="' + esc(aria || "Sus últimos partidos de liga, del más antiguo al más reciente") + '">' + forma.map(f => {
    const k = f.gf > f.gc ? "g" : f.gf === f.gc ? "e" : "p";
    const rival = f.rival_corto || f.rival || "su rival";
    const etiqueta = que[k][1] + " " + f.gf + "-" + f.gc + (f.local ? " en casa contra " : " fuera contra ") + rival;
    return '<li class="' + k + '" aria-label="' + esc(etiqueta) + '" title="' + esc(etiqueta) + '"><b aria-hidden="true">'
      + que[k][0] + '</b><span aria-hidden="true">' + f.gf + "-" + f.gc + '</span></li>';
  }).join("") + '</ol>';
}

// Ataque y defensa: 1 es un equipo medio de su liga contra los mismos rivales.
function htmlFuerza(d) {
  const f = d.fuerza;
  const liga = d.liga_nombre || "su liga";
  const fila = (k, v, puesto, texto) => '<div class="eq-fz"><span class="k">' + esc(k) + '</span><b>' + signoPct(v) + '</b>'
    + '<span class="puesto">' + puesto + '.º de ' + f.equipos + '</span><p>' + esc(texto) + '</p></div>';
  const a = (f.ataque - 1) * 100, df = (f.defensa - 1) * 100;
  const cuanto = (v) => Math.abs(Math.round(v)) + " % " + (Math.round(v) >= 0 ? "más" : "menos");
  return '<div class="eq-fuerza">'
    + fila("Marca", a, f.puesto_ataque, Math.round(a) === 0 ? "Lo mismo que un equipo medio de " + liga + " contra las mismas defensas."
      : cuanto(a) + " que un equipo medio de " + liga + " contra las mismas defensas.")
    + fila("Encaja", df, f.puesto_defensa, Math.round(df) === 0 ? "Lo mismo que un equipo medio contra los mismos ataques."
      : cuanto(df) + " que un equipo medio contra los mismos ataques.")
    + '</div><p class="nota">' + (f.partidos
      ? "Con sus " + f.partidos + " partidos de liga de esta temporada y las dos anteriores: sus goles y, donde los hay, sus tiros a"
        + " puerta, que tienen menos azar. Lo más reciente cuenta más. Es lo que usa el modelo."
      : "Recién llegado a la liga: parte de lo que suelen rendir los que llegan, hasta que juegue.") + '</p>';
}

const cuantos = (n, uno, varios) => n + " " + (n === 1 ? uno : varios);

function htmlFichaEquipo(d, nombre, suyo, id) {
  const escudo = d ? d.escudo : suyo && suyo[(suyo.local_id === id ? "local" : "visita") + "_escudo"];
  const sigo = favoritos.has(nombre);
  const corto = (d && d.corto) || nombre;
  const t = d && d.tabla;
  const forma = d ? htmlFormaEquipo(d.forma) : "";
  const cab = '<div class="eq-cab">' + htmlEscudo(escudo, corto)
    + '<div class="eq-que">'
    + (d && d.liga ? '<p class="eq-liga">' + htmlInsignia(d.liga) + '<span>' + esc(d.liga_nombre || d.liga) + '</span></p>' : "")
    + (t ? '<p class="eq-puesto"><b>' + t.pos + '.º</b> de ' + t.equipos + ' · <b>' + cuantos(t.pts, "punto", "puntos") + '</b></p>'
      + '<p class="eq-balance">' + cuantos(t.pj, "jugado", "jugados") + ': ' + cuantos(t.g, "ganado", "ganados") + ', '
      + cuantos(t.e, "empatado", "empatados") + ' y ' + cuantos(t.p, "perdido", "perdidos") + ' · goles ' + t.gf + ':' + t.gc + '</p>' : "")
    + '</div>'
    + (forma ? '<div class="eq-forma-fila"><span class="k">Últimos de liga</span>' + forma + '</div>' : "")
    + '<div class="eq-acciones"><button class="accion" data-seguir="' + esc(nombre) + '" aria-pressed="' + sigo + '"'
    + ' aria-label="' + esc((sigo ? "Dejar de seguir a " : "Seguir a ") + corto) + '">'
    + (sigo ? ICONO_ESTRELLA_LLENA : ICONO_ESTRELLA) + '<span>' + (sigo ? "Siguiendo" : "Seguir") + '</span></button>'
    + '<button class="accion" data-compartir-equipo="' + Number(id) + '">' + ICONO_COMPARTIR + '<span>Compartir</span></button></div></div>';
  if (!d) {
    const e = equipos.get(id);
    const nota = e && e.doc && e.doc.estado === "no_disponible" ? "Su tabla, su fuerza y su historial salen en la versión de Cloudflare."
      : e && e.error ? e.error : "Cargando su tabla y su fuerza…";
    return cab + '<p class="nota">' + esc(nota) + '</p>';
  }
  const tabla = d.tabla ? htmlBloque("En la tabla", htmlProyeccion(d)
      + '<a class="eq-ir" href="#/liga/' + encodeURIComponent(d.liga) + '/tabla">Ver la tabla de ' + esc(d.liga_nombre || d.liga)
      + ICONO_FLECHA + '</a>', "proyección de la temporada")
    : htmlBloque("En la tabla", '<p class="nota">Su liga no está en el plan gratis de football-data: sin tabla ni proyección.</p>');
  const fuerza = d.fuerza ? htmlBloque("Cómo juega", htmlFuerza(d), "frente a su liga") : "";
  return cab + '<div class="det-rejilla' + (fuerza ? "" : " una") + '"><div class="det-col">' + tabla + '</div>'
    + (fuerza ? '<div class="det-col">' + fuerza + '</div>' : "") + '</div>';
}

function htmlWebEquipo(d) {
  const lista = (d && d.ultimos) || [];
  if (!lista.length) {
    return htmlBloque("Lo que dijo la web", '<p class="nota">Todavía no ha terminado ningún partido suyo con el pronóstico'
      + ' publicado antes de empezar. Desde el 18 oct 2026, la web guarda lo que dijo de cada partido.</p>');
  }
  let aciertos = 0;
  const filas = lista.map(p => { const f = htmlFilaResultado(p); if (f.acerto) aciertos++; return f.html; }).join("");
  return htmlBloque("Lo que dijo la web", '<div class="claros" role="list">' + filas + '</div>'
    + '<p class="nota">La casilla es lo que la web le dio, antes del partido, a lo que pasó.</p>',
  "acertó el favorito en " + aciertos + " de " + lista.length);
}

export function bloquesEquipo(todos, id) {
  let e = equipos.get(id);
  if (!e || (!e.cargando && Date.now() - e.pedida > 10 * 60000)) { cargarEquipo(id); e = equipos.get(id); }
  const d = e.doc && e.doc.estado === "listo" ? e.doc : null;
  // el nombre: el de su página o, mientras llega (o en Render), el de un partido suyo de la semana
  const suyo = todos.find(p => p.local_id === id || p.visita_id === id);
  const nombre = d ? d.nombre : suyo ? (suyo.local_id === id ? suyo.local : suyo.visita) : null;
  const out = { titulo: nombre || "Equipo", sub: d && d.tabla ? (d.liga_nombre + " · " + d.tabla.pos + ".º") : "",
    mezcla: true, bloques: [], sinCabecera: true };
  // el título de la pestaña, el mismo que pone el Worker en /equipo/86 (textosEquipo)
  if (nombre) out.pestana = ((d && d.corto) || nombre) + ": próximos partidos y pronóstico · Pronósticos";
  if (!nombre) {
    out.vacio = e.doc && e.doc.estado === "no_encontrado" ? ["No encontramos ese equipo", e.doc.nota]
      : e.error ? ["No se pudo cargar el equipo", e.error] : ["Cargando el equipo…", "Un momento."];
    return out;
  }
  const ficha = htmlFichaEquipo(d, nombre, suyo, id);
  out.bloques.push({ id: "eq-ficha", clase: "detalle eq-ficha", html: ficha,
    huella: ficha + "|" + escudosRotos.size });
  const suyos = todos.filter(p => p.local === nombre || p.visita === nombre);
  // sin quedarse fija: debajo va "Lo que dijo la web", que no es de sus columnas
  out.bloques.push(bloqueGrupo("eq-prox", "Próximos partidos", suyos.length, null, "dia quieto"));
  if (suyos.length) out.bloques.push(...bloquesDePartidos(ordenar(suyos), { conDia: true }));
  else out.bloques.push({ id: "eq-sin", clase: "eq-sin", huella: "sin", html: '<p class="nota">No juega en los próximos días.</p>' });
  if (d || !e.doc || e.doc.estado !== "no_disponible") {
    const web = htmlWebEquipo(d);
    out.bloques.push({ id: "eq-web", clase: "detalle eq-web", html: web, huella: web });
  }
  return out;
}

// Compartir la página del equipo: el menú del sistema, o el enlace al portapapeles.
export async function compartirEquipo(id) {
  const e = equipos.get(Number(id));
  const d = e && e.doc && e.doc.estado === "listo" ? e.doc : null;
  const nombre = d ? d.corto || d.nombre : tituloEl.firstChild && tituloEl.firstChild.textContent;
  const url = location.origin + "/equipo/" + Number(id);
  const texto = (nombre ? nombre + ": " : "") + "sus próximos partidos con el pronóstico, su forma y lo que dijo la web.";
  contar({ t: "compartir_equipo", id: Number(id) });
  if (navigator.share) {
    try { await navigator.share({ title: nombre || "Pronósticos", text: texto, url: url }); return; }
    catch (err) { if (err && err.name === "AbortError") return; }
  }
  try { await navigator.clipboard.writeText(url); avisar("Enlace copiado: pégalo en WhatsApp o donde quieras."); }
  catch (err) { avisar("Copia este enlace: " + url); }
}
