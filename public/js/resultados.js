import { htmlInsignia } from "./base.js";
import { ICONO_ATRAS, ICONO_FLECHA } from "./iconos.js";
import { esc, fechaCorta, fechaLarga, porLigas } from "./utilidades.js";
import { htmlBloque } from "./fila.js";
import { htmlCifraTramos, htmlFilaResultado, htmlFilaSem, htmlLeyendaSem } from "./ligas.js";
import { render } from "./render.js";
import { plural } from "./cuenta.js";
import { pedirSiCambio } from "../app.js";

// ==========================================
// RESULTADOS (#/resultados, #/resultados/2026-10-26)
// El historial de aciertos: lo que dijo la web de cada partido de una semana (de lunes
// a domingo, en hora de Lima), antes de empezar, contra lo que pasó. Arriba, en cuántos
// acertó el favorito frente a lo que esperaban sus probabilidades, por tramo de confianza
// y por liga (lo suma el servidor); debajo, cada día con sus partidos. Sale de
// /api/resultados (worker/resultados.js, solo en Cloudflare).
// ==========================================
const historial = new Map();   // semana ("" = la última) → { doc, etag, pedida, cargando, error }
const DIAS_SEM = ["Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado", "Domingo"];

async function cargarResultados(semana) {
  const h = historial.get(semana) || {};
  historial.set(semana, h);
  h.cargando = true;
  h.pedida = Date.now();
  try {
    const r = await pedirSiCambio("/api/resultados" + (semana ? "?semana=" + semana : ""), h.etag);
    if (r.status !== 304) {
      // 404: una semana sin resultados (lo dice el cuerpo)
      if (!r.ok && r.status !== 404) throw new Error("HTTP " + r.status);
      h.etag = r.headers.get("ETag");
      h.doc = await r.json();
      h.error = null;
    }
  } catch (err) {
    h.error = "No se pudieron cargar los resultados. Se reintenta en un rato.";
  }
  h.cargando = false;
  render();
}

// "del 26 oct al 1 nov"
function nombreSemana(lunes) {
  const fin = new Date(Date.parse(lunes + "T00:00:00Z") + 6 * 86400000).toISOString().slice(0, 10);
  return "del " + fechaCorta(lunes) + " al " + fechaCorta(fin);
}

function htmlResumenSemana(d) {
  const nav = '<nav class="rs-nav" aria-label="Otras semanas">'
    + (d.anterior ? '<a class="eq-ir" href="#/resultados/' + d.anterior + '">' + ICONO_ATRAS + 'Semana ' + esc(nombreSemana(d.anterior)) + '</a>' : '<span></span>')
    + (d.siguiente ? '<a class="eq-ir" href="#/resultados/' + d.siguiente + '">Semana ' + esc(nombreSemana(d.siguiente)) + ICONO_FLECHA + '</a>' : "")
    + '</nav>';
  const t = d.resumen.total;
  if (!t[0]) return htmlBloque("La semana", '<p class="nota">Ningún partido terminado con el pronóstico publicado.</p>' + nav);
  const ligas = porLigas(d.partidos).filter(L => d.resumen.ligas[L.codigo]).map(L =>
    htmlFilaSem(L.nombre, null, d.resumen.ligas[L.codigo], htmlInsignia(L.codigo))).join("");
  return '<div class="det-rejilla"><div class="det-col">'
    + htmlBloque("La semana", htmlCifraTramos(t, d.resumen.tramos)
      + '<p class="nota">Solo cuenta lo publicado antes de empezar. Lo esperado es lo que decían las propias probabilidades:'
      + ' si están bien medidas, el favorito acierta más o menos eso.</p>', plural(t[0], "partido", "partidos"))
    + '</div><div class="det-col">'
    + htmlBloque("Por liga", '<div class="sem-tramos rs-ligas" role="list">' + ligas + '</div>' + htmlLeyendaSem())
    + '</div></div>' + nav;
}

export function bloquesResultados(semana) {
  const clave = semana || "";
  let h = historial.get(clave);
  if (!h || (!h.cargando && Date.now() - h.pedida > 10 * 60000)) { cargarResultados(clave); h = historial.get(clave); }
  const d = h.doc && h.doc.estado === "listo" ? h.doc : null;
  const out = { titulo: "Resultados", sub: d ? "semana " + nombreSemana(d.semana) : "", mezcla: true, bloques: [],
    sinCabecera: true, sinOrden: true,
    pestana: d ? "Resultados de la semana " + nombreSemana(d.semana) + " · Pronósticos" : "Resultados · Pronósticos" };
  if (!d) {
    const doc = h.doc || {};
    out.vacio = doc.estado === "no_disponible" ? ["Solo en la versión de Cloudflare", doc.nota]
      : doc.estado === "sin_datos" ? ["Todavía no hay resultados", doc.nota]
      : doc.estado === "no_encontrado" ? ["No hay resultados de esa semana", "Hay desde la semana " + nombreSemana(doc.primera)
        + " hasta la " + nombreSemana(doc.ultima) + "."]
      : h.error ? ["No se pudieron cargar los resultados", h.error] : ["Cargando los resultados…", "Un momento."];
    return out;
  }
  const resumen = htmlResumenSemana(d);
  out.bloques.push({ id: "rs-resumen", clase: "detalle rs-resumen", html: resumen, huella: resumen });
  const dias = new Map();
  d.partidos.forEach(p => { if (!dias.has(p.fecha)) dias.set(p.fecha, []); dias.get(p.fecha).push(p); });
  dias.forEach((lista, fecha) => {
    let aciertos = 0;
    const filas = lista.map(p => { const f = htmlFilaResultado(p, null, true); if (f.acerto) aciertos++; return f.html; }).join("");
    const dia = DIAS_SEM[(new Date(fecha + "T00:00:00Z").getUTCDay() + 6) % 7] + " " + fechaLarga(fecha);
    const html = htmlBloque(dia, '<div class="claros" role="list">' + filas + '</div>',
      "acertó el favorito en " + aciertos + " de " + lista.length);
    out.bloques.push({ id: "rs-" + fecha, clase: "detalle eq-web rs-dia", html, huella: html });
  });
  if (d.partidos.length) {
    out.bloques.push({ id: "rs-nota", clase: "eq-sin", huella: "nota", html: '<p class="nota">La casilla es lo que la web le dio,'
      + ' antes del partido, a lo que pasó. El favorito es el resultado al que daba más.</p>' });
  }
  return out;
}
