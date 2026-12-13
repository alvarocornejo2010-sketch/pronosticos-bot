import { ORDEN_LIGAS, escudosRotos } from "./base.js";

// ==========================================
// UTILIDADES
// ==========================================
// Los nombres de equipo vienen de football-data.org, no de nosotros. Todo lo que
// llega de fuera se trata como texto, nunca como HTML.
const ESCAPES = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
export function esc(v) { return String(v === null || v === undefined ? "" : v).replace(/[&<>"']/g, c => ESCAPES[c]); }

export function normalizar(v) {
  return String(v || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");
}

// OJO: new Date("2026-09-06") se interpreta como medianoche UTC y en Lima cae el día
// anterior. Por eso las fechas se parten a mano en todas partes.
export function partes(iso) {
  const p = iso.split("-");
  return { a: Number(p[0]), m: Number(p[1]), d: Number(p[2]) };
}
export const MESES = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];
const MESES_LARGOS = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto",
                      "septiembre", "octubre", "noviembre", "diciembre"];
export function fechaCorta(iso) { const p = partes(iso); return p.d + " " + MESES[p.m - 1]; }
export function fechaLarga(iso) { const p = partes(iso); return p.d + " de " + MESES_LARGOS[p.m - 1]; }
// Lun, Mar, Sáb...: con las tarjetas de día estrechas, "Sábado" no cabía y salía "Sába…".
export function diaCorto(d) { return d === "Hoy" || d === "Mañana" ? d : d.slice(0, 3); }
// "Sáb 31 oct", o solo "Hoy" / "Mañana", que ya dicen el día (y "Mañana 25 oct" no cabía)
export function diaConFecha(p) { return p.dia === "Hoy" || p.dia === "Mañana" ? p.dia : diaCorto(p.dia) + " " + fechaCorta(p.fecha); }
function pct(v) { return Number(v).toFixed(1) + " %"; }

// Hoy en Lima ("2026-10-21"): UTC-5 todo el año, sin horario de verano. Hoy, Mañana
// y el día de la semana se ponen aquí y no se toman del servidor, que los pone en
// cada pasada: tras la medianoche se quedaban viejos hasta la siguiente (~25 min).
export function hoyLima() { return new Date(Date.now() - 5 * 3600000).toISOString().slice(0, 10); }
export const NOMBRES_DIA = ["Domingo", "Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado"];
function etiquetaDia(fecha, hoy) {
  const p = partes(fecha), h = partes(hoy);
  const dia = Date.UTC(p.a, p.m - 1, p.d);
  const dif = Math.round((dia - Date.UTC(h.a, h.m - 1, h.d)) / 86400000);
  return dif === 0 ? "Hoy" : dif === 1 ? "Mañana" : NOMBRES_DIA[new Date(dia).getUTCDay()];
}
export function f2(v) { return Number(v).toFixed(2); }

// Los que ya empezaron se quitan aquí: el servidor los quita en su pasada
// siguiente, hasta 25 minutos después.
export function aplanar(dias) {
  const out = [], ahora = Date.now(), hoy = hoyLima();
  (dias || []).forEach(d => d.partidos.forEach(p => {
    if (Date.parse(p.utcDate) <= ahora) return;
    out.push(Object.assign({}, p, { fecha: d.fecha, dia: etiquetaDia(d.fecha, hoy) }));
  }));
  return out;
}

// El orden es el de LIGAS, no el de aparición en los datos: si no, la lista de
// ligas se reordena sola conforme van entrando partidos calculados.
export function porLigas(partidos) {
  const m = new Map();
  partidos.forEach(p => {
    const cod = p.liga_codigo || p.liga || "?";
    if (!m.has(cod)) m.set(cod, { codigo: cod, nombre: p.liga, partidos: [] });
    m.get(cod).partidos.push(p);
  });
  const pos = c => { const i = ORDEN_LIGAS.indexOf(c); return i < 0 ? 99 : i; };
  return [...m.values()].sort((a, b) => pos(a.codigo) - pos(b.codigo) || a.nombre.localeCompare(b.nombre));
}

export function porDias(partidos) {
  const m = new Map();
  partidos.forEach(p => {
    if (!m.has(p.fecha)) m.set(p.fecha, { fecha: p.fecha, etiqueta: p.dia, partidos: [] });
    m.get(p.fecha).partidos.push(p);
  });
  return [...m.values()].sort((a, b) => a.fecha.localeCompare(b.fecha));
}

// Nombre corto y sigla de tres letras: vienen de la API desde que la ficha los
// guarda. Hasta que se recalcula una predicción vieja se sacan del nombre.
export const PREFIJOS = /^(?:fc|cf|afc|sc|ac|as|rc|rcd|ogc|ssc|vfb|vfl|tsg|sv|1\.|ca|cd|ud|real|club)\s+/i;
export function cortoDe(p, lado) { return p[lado + "_corto"] || p[lado] || "?"; }
export function siglaDe(p, lado) {
  if (p[lado + "_sigla"]) return p[lado + "_sigla"];
  const n = cortoDe(p, lado).replace(PREFIJOS, "").replace(/[^A-Za-zÀ-ÿ]/g, "");
  return (n.slice(0, 3) || "?").toUpperCase();
}

export function htmlEscudo(url, nombre) {
  const ini = esc((nombre || "?").replace(PREFIJOS, "").charAt(0).toUpperCase());
  if (url && /^https:\/\//.test(url) && !escudosRotos.has(url)) {
    return '<span class="escudo" data-ini="' + ini + '"><img src="' + esc(url)
      + '" alt="" width="24" height="24" loading="lazy" decoding="async"></span>';
  }
  return '<span class="escudo mono" aria-hidden="true">' + ini + '</span>';
}
