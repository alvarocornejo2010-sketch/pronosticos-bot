import { G } from "./base.js";
import { cortoDe, esc, fechaCorta } from "./utilidades.js";
import { htmlBloque } from "./fila.js";
import { htmlFormaEquipo } from "./equipo.js";
import { render } from "./render.js";
import { pedirSiCambio } from "../app.js";

// ==========================================
// PREVIA (en el detalle de cada partido)
// El cara a cara (los últimos enfrentamientos de liga entre los dos, en cualquier
// campo) y la forma del local en casa y de la visita fuera. Sale de /api/previa/123
// (worker/previa.js, solo en Cloudflare), que se pide al abrir el detalle y como mucho
// una vez cada 10 minutos por partido. Sin datos (la Champions con equipos de ligas
// distintas, Render, un error o aún cargando), el bloque no sale.
// ==========================================
const previas = new Map();   // id → { doc, etag, pedida, cargando }

async function cargarPrevia(id) {
  const e = previas.get(id) || {};
  previas.set(id, e);
  e.cargando = true;
  e.pedida = Date.now();
  try {
    const r = await pedirSiCambio("/api/previa/" + id, e.etag);
    if (r.status !== 304) {
      if (!r.ok) throw new Error("HTTP " + r.status);
      e.etag = r.headers.get("ETag");
      e.doc = await r.json();
    }
  } catch (err) {
    e.doc = null;   // sin previa: los bloques no salen, y se vuelve a pedir en 10 minutos
    e.etag = null;
  }
  e.cargando = false;
  render();
}

// Lo que cambia el detalle abierto al llegar la previa (bloquesDePartidos): su ETag.
export function huellaPrevia(id) {
  const e = previas.get(id);
  return e && e.doc ? e.etag || "sin-etag" : "";
}

export function htmlPrevia(p) {
  if (!G.datos || G.datos.plataforma !== "cloudflare") return "";
  const e = previas.get(p.id);
  if (!e || (!e.cargando && Date.now() - e.pedida > 10 * 60000)) cargarPrevia(p.id);
  const d = e && e.doc && e.doc.estado === "listo" ? e.doc : null;
  if (!d) return "";
  const local = cortoDe(p, "local"), visita = cortoDe(p, "visita");
  const fila = (k, forma, aria) => forma.length ? '<div class="eq-forma-fila"><span class="k">' + esc(k) + '</span>'
    + htmlFormaEquipo(forma, aria) + '</div>' : "";
  const forma = fila(local + " en casa", d.forma_local, "Últimos partidos de liga de " + local + " en casa, del más antiguo al más reciente")
    + fila(visita + " fuera", d.forma_visita, "Últimos partidos de liga de " + visita + " fuera, del más antiguo al más reciente");
  let cara = "";
  if (d.cara_a_cara.length && d.resumen) {
    const r = d.resumen;
    const filas = d.cara_a_cara.map(x => {
      const [l, v] = x.en_casa ? [local, visita] : [visita, local];
      return '<li><span class="cc-fecha">' + esc(fechaCorta(x.fecha) + " " + x.fecha.slice(0, 4)) + '</span>'
        + '<span class="cc-loc">' + esc(l) + '</span><b class="cc-marc">' + x.gl + "–" + x.gv + '</b>'
        + '<span class="cc-vis">' + esc(v) + '</span></li>';
    }).join("");
    cara = htmlBloque("Cara a cara", '<p class="cc-resumen"><b>' + esc(local) + ':</b> ' + r.g + " G · " + r.e + " E · " + r.p + " P"
      + ' <small>en los últimos ' + d.cara_a_cara.length + '</small></p><ol class="cc-lista">' + filas + '</ol>', "de liga");
  }
  return (forma ? htmlBloque("Forma en casa / fuera", forma, "últimos de liga") : "") + cara;
}
