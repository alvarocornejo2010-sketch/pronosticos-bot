import { G } from "./base.js";
import { BOTON_COMPARTIR_PORRA, ICONO_FLECHA } from "./iconos.js";
import { cortoDe, esc, fechaCorta } from "./utilidades.js";
import { ordenar, veredictoDe } from "./probabilidades.js";
import { bloqueGrupo, bloquesDePartidos, htmlBloque } from "./fila.js";
import { htmlFilaResultado, porc } from "./ligas.js";
import { render } from "./render.js";
import { avisar } from "./interaccion.js";
import { contar } from "./visitas.js";
import { cuenta, pedirCuenta, plural } from "./cuenta.js";
import { pedirSiCambio } from "../app.js";

// ==========================================
// PORRA (#/porra y el bloque "Tu pronóstico" del detalle)
// La porra contra el modelo (worker/porra.js): con la cuenta abierta, quien quiera elige
// 1, X o 2 en cada partido antes de que empiece (y lo cambia hasta entonces), y al
// terminar se ve en cuántos acertó frente a la web en esos mismos partidos. Sin dinero ni
// premios, y sin clasificación: cada uno ve solo lo suyo. Solo en Cloudflare.
// ==========================================
const NOMBRE_SIGNO = { "1": "local", "X": "empate", "2": "visitante" };

export async function cargarPorra() {
  if (!cuenta || G.porra.cargando) return;
  G.porra.cargando = true;
  G.porra.pedida = Date.now();
  try {
    const d = await pedirCuenta("/porra");
    G.porra = { ...d, pedida: G.porra.pedida };
  } catch (e) { G.porra.error = "No se pudo cargar tu porra. Se reintenta en un rato."; }
  G.porra.cargando = false;
  G.versionPorra++;
  if (G.datos) render();
}

// Elegir (o quitar, si ya era ese) lo de un partido. Se ve al momento; si el servidor no
// lo acepta, vuelve atrás y lo dice.
export async function elegirPorra(id, signo) {
  const antes = G.porra.elegidos[id] || null;
  const nuevo = antes === signo ? null : signo;
  if (nuevo) G.porra.elegidos[id] = nuevo; else delete G.porra.elegidos[id];
  G.versionPorra++;
  render();
  try { await pedirCuenta("/porra", { id: Number(id), signo: nuevo }); }
  catch (e) {
    if (antes) G.porra.elegidos[id] = antes; else delete G.porra.elegidos[id];
    G.versionPorra++;
    if (e.estado !== 401) avisar("No se guardó tu pronóstico: " + e.message);
    render();
  }
}

// "Acertaste 7 de 12; la web, en esos mismos, 6."
function frasePorra(r) {
  return "Acertaste " + r.aciertos + " de " + r.jugados + "; la web, en esos mismos, " + r.web + ".";
}

// En el detalle de un partido por jugar: los tres botones con la cuenta abierta, o la
// invitación a jugar sin ella.
export function htmlPorra(p) {
  if (!G.datos || G.datos.plataforma !== "cloudflare" || p.pendiente || Date.parse(p.utcDate) <= Date.now()) return "";
  if (!cuenta) {
    return '<div class="det-porra"><p><b>Juega contra la web.</b> Elige 1, X o 2 antes de cada partido y mira si aciertas'
      + ' más que ella. Gratis, sin dinero ni premios.</p><button class="accion" data-abrir-cuenta>Entrar o crear cuenta</button>'
      + '<p class="porra-ir"><a href="#/porra" data-hash="#/porra">Ver la clasificación</a></p></div>';
  }
  const mio = G.porra.elegidos[p.id] || null;
  const boton = (signo, texto) => '<button class="accion" data-porra="' + p.id + '" data-signo="'
    + signo + '" aria-pressed="' + (mio === signo) + '"><b>' + signo + '</b><span>' + esc(texto) + '</span></button>';
  const r = G.porra.resumen;
  return '<div class="det-porra"><p><b>Tu pronóstico.</b> ' + (mio ? "Elegiste " + mio + " (" + NOMBRE_SIGNO[mio]
    + "): puedes cambiarlo hasta que empiece." : "Elige antes de que empiece; la web dice lo de arriba.") + '</p>'
    + '<div class="porra-botones" role="group" aria-label="Tu pronóstico para este partido">'
    + boton("1", cortoDe(p, "local")) + boton("X", "Empate") + boton("2", cortoDe(p, "visita")) + '</div>'
    + '<p class="porra-ir"><a href="#/porra" data-hash="#/porra">Tu porra</a>' + (r && r.jugados ? ": " + esc(frasePorra(r)) : "") + '</p></div>';
}

// La fila de la porra en el tablero de Ligas: Tu porra con la cuenta abierta, con lo
// sumado y cuántos tiene elegidos; sin ella, La porra, la invitación (nov 2026: antes solo
// salía con cuenta, y sin cuenta casi nadie llegaba a saber que existe).
export function filaPorra(ruta) {
  if (!G.datos || G.datos.plataforma !== "cloudflare") return "";
  const r = G.porra.resumen, n = Object.keys(G.porra.elegidos).length;
  return '<button class="liga-fila" data-hash="#/porra" aria-current="' + (ruta.vista === "porra") + '">'
    + '<span class="insignia grande todas porra-ins" aria-hidden="true">1X2</span><span class="nom">' + (cuenta ? "Tu porra" : "La porra") + '</span>'
    + '<span class="stats">' + (cuenta && r && r.jugados ? r.aciertos + " de " + r.jugados + " · la web, " + r.web : "Juega contra la web") + '</span>'
    + (cuenta ? '<span class="n">' + n + '</span>' : "") + '</button>';
}

// La porra en la tira de ligas del móvil, después de Mis equipos.
export function chipPorra(ruta) {
  if (!G.datos || G.datos.plataforma !== "cloudflare") return "";
  return '<button data-hash="#/porra" aria-current="' + (ruta.vista === "porra") + '">'
    + '<span class="insignia redonda todas porra-ins" aria-hidden="true">1X2</span>' + (cuenta ? "Tu porra" : "La porra") + '</button>';
}

// Compartir la porra: lo sumado, si ya hay, y el enlace a /porra (con su tarjeta).
export async function compartirPorra() {
  const r = cuenta && G.porra.resumen;
  const url = location.origin + "/porra";
  const texto = r && r.jugados
    ? "En la porra contra la web acerté " + r.aciertos + " de " + r.jugados + "; la web, " + r.web + ". ¿Le ganas?"
    : "Juega contra la web: elige 1, X o 2 antes de cada partido y mira si aciertas más que ella. Gratis.";
  contar({ t: "compartir_porra" });
  if (navigator.share) {
    try { await navigator.share({ title: "La porra contra la web", text: texto, url: url }); return; }
    catch (err) { if (err && err.name === "AbortError") return; }
  }
  try { await navigator.clipboard.writeText(texto + " " + url); avisar("Copiado: pégalo en WhatsApp o donde quieras."); }
  catch (err) { avisar("Copia este enlace: " + url); }
}

// ---- La clasificación (worker/porra.js): quien quiere sale con un apodo, que no es su
// usuario. Esta semana, la pasada o desde siempre; se pide al abrir Tu porra y cada 10
// minutos con la vista abierta (el servidor la guarda otros tantos).
const clasif = new Map();   // periodo → { doc, etag, pedida, cargando, error }
const PERIODOS_CLASIF = { semana: "Esta semana", pasada: "Semana pasada", siempre: "Siempre" };
let apodoError = "", apodoGuardando = false;
let apodoEscrito = null;   // lo que se mandó y no se aceptó: se queda en el campo para corregirlo

async function cargarClasificacion(p) {
  const h = clasif.get(p) || {};
  clasif.set(p, h);
  h.cargando = true;
  h.pedida = Date.now();
  try {
    const r = await pedirSiCambio("/api/porra/clasificacion?periodo=" + p, h.etag);
    if (r.status !== 304) {
      if (!r.ok) throw new Error("HTTP " + r.status);
      h.etag = r.headers.get("ETag");
      h.doc = await r.json();
      h.error = null;
    }
  } catch (e) { h.error = "No se pudo cargar la clasificación. Se reintenta en un rato."; }
  h.cargando = false;
  render();
}

// La tabla de la clasificación (también los primeros, en el tablero La porra), con la fila
// propia marcada.
function htmlTablaClasif(filas, caption) {
  const mio = cuenta ? G.porra.apodo : null;
  return '<div class="tabla-desliza"><table class="tabla-liga clasif"><caption class="oculto">' + esc(caption) + '</caption>'
    + '<thead><tr><th scope="col" class="pos"><abbr title="Puesto">#</abbr></th><th scope="col">Apodo</th>'
    + '<th scope="col" class="n">Aciertos</th><th scope="col" class="n"><abbr title="Lo que acertó la web en esos mismos partidos">La web</abbr></th></tr></thead><tbody>'
    + filas.map(f => '<tr' + (f.apodo === mio ? ' class="mia"' : "") + '><td class="pos">' + f.puesto + '</td>'
      + '<th scope="row" class="eq">' + esc(f.apodo) + (f.apodo === mio ? ' <span class="tu">(tú)</span>' : "") + '</th>'
      + '<td class="n"><b>' + f.aciertos + '</b> de ' + f.jugados + '</td><td class="n">' + f.web + '</td></tr>').join("")
    + '</tbody></table></div>';
}

// El tablero La porra de Panorama (nov 2026), para que se sepa que existe: qué es, los tres
// primeros de la clasificación (esta semana; si aún no hay nadie, la pasada, y si no, desde
// siempre) y el enlace a #/porra. Con la cuenta abierta, además, lo suyo. Solo en Cloudflare.
const PERIODO_TABLERO = { semana: "esta semana", pasada: "la semana pasada", siempre: "desde el principio" };
export function htmlTableroPorra() {
  if (!G.datos || G.datos.plataforma !== "cloudflare") return "";
  let d = null, cargando = false;
  for (const per of Object.keys(PERIODOS_CLASIF)) {
    let h = clasif.get(per);
    if (!h || (!h.cargando && Date.now() - h.pedida > 10 * 60000)) { cargarClasificacion(per); h = clasif.get(per); }
    const doc = h.doc && h.doc.estado === "listo" ? h.doc : null;
    if (!doc) { cargando = !h.error; break; }
    if (doc.filas.length) { d = doc; break; }
  }
  const r = cuenta && G.porra.resumen;
  const tuyo = r && r.jugados ? '<p class="porra-tuyo"><b>Tú:</b> ' + esc(frasePorra(r)) + '</p>' : "";
  const cuerpo = d ? htmlTablaClasif(d.filas.slice(0, 3), "Los primeros de la clasificación de la porra, " + PERIODO_TABLERO[d.periodo])
    : cargando ? "" : '<p class="nota">Nadie sale todavía en la clasificación: el primero que elija un apodo y acierte, va arriba.</p>';
  return '<section class="modulo m-porra"><h2>La porra <span class="meta">' + (d ? "los primeros, " + PERIODO_TABLERO[d.periodo]
    : "contra la web") + '</span></h2>'
    + '<p class="porra-que">Elige 1, X o 2 antes de cada partido y mira si aciertas más que la web. Gratis, sin dinero ni premios.</p>'
    + tuyo + cuerpo
    + '<a class="eq-ir" href="#/porra" data-hash="#/porra">' + (cuenta ? "Tu porra y la clasificación" : "Juega contra la web")
    + ICONO_FLECHA + '</a></section>';
}

function htmlClasificacion() {
  let h = clasif.get(G.periodoClasif);
  if (!h || (!h.cargando && Date.now() - h.pedida > 10 * 60000)) { cargarClasificacion(G.periodoClasif); h = clasif.get(G.periodoClasif); }
  const d = h.doc && h.doc.estado === "listo" ? h.doc : null;
  // un lunes, esta semana aún no tiene nada: si nadie eligió otro periodo, la pasada
  if (d && !d.filas.length && G.periodoClasif === "semana" && !G.periodoElegido) { G.periodoClasif = "pasada"; return htmlClasificacion(); }
  const botones = '<div class="clasif-periodos" role="group" aria-label="Periodo de la clasificación">'
    + Object.keys(PERIODOS_CLASIF).map(k => '<button class="accion" data-clasif="' + k + '" aria-pressed="' + (k === G.periodoClasif)
      + '">' + PERIODOS_CLASIF[k] + '</button>').join("") + '</div>';
  const cuando = d && d.desde ? "del " + fechaCorta(d.desde) + " al " + fechaCorta(d.hasta) : G.periodoClasif === "siempre" ? "desde el principio" : "";
  let cuerpo;
  if (!d) cuerpo = '<p class="nota">' + esc(h.error || "Cargando la clasificación…") + '</p>';
  else if (!d.filas.length) {
    cuerpo = '<p class="nota">' + (G.periodoClasif === "siempre" ? "Todavía no sale nadie: elige un apodo y sé el primero."
      : "Nadie con apodo tiene todavía partidos terminados en esa semana.") + '</p>';
  } else {
    cuerpo = htmlTablaClasif(d.filas, "Clasificación de la porra, " + PERIODOS_CLASIF[G.periodoClasif].toLowerCase()
      + (cuando ? ", " + cuando : "")) + (d.mas ? '<p class="nota">Salen los 100 primeros.</p>' : "");
  }
  return htmlBloque("Clasificación", botones + cuerpo + '<p class="nota">Con los mismos aciertos va delante quien jugó menos'
    + ' partidos. La web, en los mismos partidos de cada uno. Solo sale quien elige un apodo.</p>', cuando);
}

// El apodo: ponerlo, cambiarlo o quitárselo (y dejar de salir).
function htmlApodo() {
  const a = G.porra.apodo;
  return '<form class="apodo" data-apodo novalidate><label class="campo"><span>' + (a ? "Sales como «" + esc(a) + "». Cambiar el apodo"
    : "Para salir en la clasificación, elige un apodo") + '</span><input name="apodo" maxlength="20" autocomplete="off"'
    + ' spellcheck="false" value="' + esc(apodoEscrito ?? a ?? "") + '"></label>'
    + '<div class="botones"><button class="accion principal" type="submit"' + (apodoGuardando ? " disabled" : "") + '>'
    + (a ? "Cambiar" : "Salir en la clasificación") + '</button>'
    + (a ? '<button class="accion" type="button" data-quitar-apodo' + (apodoGuardando ? " disabled" : "") + '>Quitarme</button>' : "")
    + '</div><small>No es tu usuario: ese sirve para entrar y no lo ve nadie. El apodo y tus aciertos los ve quien abra'
    + ' la clasificación. Puedes cambiarlo o quitarlo cuando quieras.</small>'
    + (apodoError ? '<p class="error" role="alert">' + esc(apodoError) + '</p>' : "") + '</form>';
}

export async function guardarApodo(valor) {
  if (apodoGuardando) return;
  apodoGuardando = true; apodoError = ""; apodoEscrito = valor;
  render();
  try {
    const r = await pedirCuenta("/apodo", { apodo: valor });
    G.porra.apodo = r.apodo; apodoEscrito = null;
    clasif.forEach(h => { h.pedida = 0; });   // la del servidor ya se tiró: se pide otra vez
  } catch (e) { apodoError = e.estado === 401 ? "" : e.message.charAt(0).toUpperCase() + e.message.slice(1); }
  apodoGuardando = false;
  render();
}

export function bloquesPorra(todos) {
  const out = { titulo: cuenta ? "Tu porra" : "La porra", sub: "contra la web", mezcla: true, bloques: [],
    pestana: (cuenta ? "Tu porra" : "La porra") + " · Pronósticos", sinCabecera: true, sinOrden: !cuenta };
  if (!G.datos || G.datos.plataforma !== "cloudflare") {
    out.vacio = ["Solo en la versión de Cloudflare", "La porra necesita una cuenta, y las cuentas viven allí."];
    return out;
  }
  const tabla = htmlClasificacion();
  const bloqueClasif = { id: "porra-clasif", clase: "detalle eq-web porra-clasif", html: tabla, huella: tabla };
  if (!cuenta) {
    const inv = '<div class="avisos-tarjeta porra-tarjeta"><div><h2>Juega contra la web</h2><p>Con una cuenta (gratis), elige 1, X'
      + ' o 2 antes de cada partido y mira si aciertas más que ella. Sin dinero ni premios; si quieres, sales en la clasificación'
      + ' con un apodo.</p><div class="botones"><button class="accion principal" data-abrir-cuenta>Entrar o crear cuenta</button>'
      + BOTON_COMPARTIR_PORRA + '</div></div></div>';
    out.bloques.push({ id: "porra-invita", clase: "porra-invita", html: inv, huella: inv }, bloqueClasif);
    return out;
  }
  if (!G.porra.cargando && Date.now() - G.porra.pedida > 10 * 60000) cargarPorra();
  const r = G.porra.resumen;
  const resumen = htmlBloque("Tú contra la web", r && r.jugados
    ? '<p class="sem-cifra"><span class="num">' + porc(r.aciertos, r.jugados) + ' %</span><span>' + esc(frasePorra(r))
      + ' La web acertó el ' + porc(r.web, r.jugados) + ' %.</span></p>'
    : '<p class="nota">' + (G.porra.error ? esc(G.porra.error) : G.porra.resumen ? "Todavía no ha terminado ningún partido que"
      + " elegiste. Abre uno de la semana y elige 1, X o 2." : "Cargando tu porra…") + '</p>', r && r.jugados ? plural(r.jugados, "partido", "partidos") : "")
    + '<p class="nota">La web juega con su favorito: el resultado al que daba más, antes de empezar. Solo cuentan los partidos'
    + ' que terminaron con su pronóstico publicado.</p><div class="botones">' + BOTON_COMPARTIR_PORRA + '</div>';
  out.bloques.push({ id: "porra-resumen", clase: "detalle eq-web", html: resumen, huella: resumen });
  const apodo = htmlApodo();
  out.bloques.push(bloqueClasif, { id: "porra-apodo", clase: "detalle eq-web porra-apodo", html: apodo, huella: apodo });
  const suyos = todos.filter(p => G.porra.elegidos[p.id]);
  out.bloques.push(bloqueGrupo("porra-prox", "Por jugar", suyos.length, null, "dia"));
  if (suyos.length) {
    out.bloques.push(...bloquesDePartidos(ordenar(suyos), { conDia: true }));
    out.bloques.push({ id: "porra-leyenda", clase: "eq-sin", huella: "leyenda", html: '<p class="nota">El recuadro blanco es lo que'
      + ' elegiste. Lo cambias abriendo el partido, hasta que empiece.</p>' });
  } else out.bloques.push({ id: "porra-sin", clase: "eq-sin", huella: "sin", html: '<p class="nota">Abre un partido de la semana'
    + ' y elige 1, X o 2: saldrá aquí.</p>' });
  if ((G.porra.ultimos || []).length) {
    const filas = G.porra.ultimos.map(p => {
      const paso = p.gl > p.gv ? "1" : p.gl === p.gv ? "X" : "2", web = veredictoDe(p).signo;
      return htmlFilaResultado(p, ["Tú, " + p.signo + (p.signo === paso ? ": acertaste" : ": fallaste"),
        "La web, " + web + (web === paso ? ": acertó" : ": falló")]).html;
    }).join("");
    const jugados = '<div class="claros" role="list">' + filas + '</div>'
      + '<p class="nota">La casilla es lo que la web le dio, antes del partido, a lo que pasó.</p>';
    out.bloques.push(bloqueGrupo("porra-jugados", "Ya jugados", G.porra.ultimos.length, null, "dia sin-cols"));
    out.bloques.push({ id: "porra-jugados", clase: "detalle eq-web porra-jugados", html: jugados, huella: jugados });
  }
  return out;
}
