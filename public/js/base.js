import { ICONO_AVISO } from "./iconos.js";
import { esc } from "./utilidades.js";
import { equiposCambiados } from "./avisos.js";

// Los equipos que sigue quien mira, por su nombre completo, en su navegador (sin
// cuenta). Sus partidos salen en "Mis equipos", primero en cada día y primero en
// los próximos. versionFav entra en la huella de las filas: cambia su estrella.
export const CLAVE_FAVORITOS = "pronosticos.favoritos";
export const MAX_FAVORITOS = 60;
export const favoritos = new Set(leerFavoritos());
export function leerFavoritos() {
  try {
    const v = JSON.parse(localStorage.getItem(CLAVE_FAVORITOS) || "[]");
    return Array.isArray(v) ? v.filter(x => typeof x === "string" && x).slice(0, MAX_FAVORITOS) : [];
  } catch (e) { return []; }
}
export function guardarFavoritos() {
  try { localStorage.setItem(CLAVE_FAVORITOS, JSON.stringify([...favoritos])); }
  catch (e) { /* sin memoria: dura lo que la pestaña */ }
  equiposCambiados();   // los avisos llevan la lista de equipos (sección AVISOS)
}
export function esFavorito(p) { return favoritos.has(p.local) || favoritos.has(p.visita); }

// /partido/123: un enlace compartido (worker/compartir.js le pone la tarjeta de
// WhatsApp). En cuanto llegan los datos se abre ese partido y la dirección vuelve
// a la de siempre.
export const enlacePartido = (location.pathname.match(/^\/partido\/(\d+)\/?$/) || [])[1] || null;
// /equipo/86: la página de un equipo compartida (worker/equipos.js le pone la tarjeta).
// Es una vista más de la web: la dirección pasa en el acto a /#/equipo/86. Igual
// /liga/PD (worker/ligas.js), que pasa a /#/liga/PD.
export const enlaceEquipo = (location.pathname.match(/^\/equipo\/(\d{1,9})\/?$/) || [])[1] || null;
if (enlaceEquipo) history.replaceState(null, "", "/#/equipo/" + enlaceEquipo);
export const enlaceLiga = (location.pathname.match(/^\/liga\/([A-Z0-9]{2,4})\/?$/) || [])[1] || null;
if (enlaceLiga) history.replaceState(null, "", "/#/liga/" + enlaceLiga);
// /resultados y /resultados/2026-10-26 (worker/resultados.js): a /#/resultados...
export const enlaceResultados = location.pathname.match(/^\/resultados(?:\/(\d{4}-\d{2}-\d{2}))?\/?$/);
if (enlaceResultados) history.replaceState(null, "", "/#/resultados" + (enlaceResultados[1] ? "/" + enlaceResultados[1] : ""));
// /porra (worker/porra.js, con su tarjeta para compartirla): a /#/porra
export const enlacePorra = /^\/porra\/?$/.test(location.pathname);
if (enlacePorra) history.replaceState(null, "", "/#/porra");
// el título de la portada (el de index.html), para cuando se sale de la página de un equipo
export const TITULO_WEB = "Pronósticos de fútbol: 1 X 2 y goles";
export const abiertos = new Set();
export const escudosRotos = new Set();

// Identidad de liga: la SIGLA es el canal principal y va siempre dentro de la
// insignia; el tono acompaña. Ninguna paleta de cuatro o más colores pasa la
// prueba de todos-los-pares, así que donde cualquier liga puede quedar junto a
// cualquier otra (tabla ordenada, próximos) es la sigla la que distingue.
// "tinta": la que contrasta con el tono (todas >= 4.8:1). La Champions va primera
// y con insignia de contorno: es un torneo, no una liga, y no gasta un tono.
export const LIGAS = {
  CL:  { sigla: "UCL", tono: "none",            tinta: "var(--tinta)", copa: true },
  PD:  { sigla: "ESP", tono: "var(--liga-PD)",  tinta: "var(--oscura)" },
  PL:  { sigla: "ENG", tono: "var(--liga-PL)",  tinta: "var(--oscura)" },
  FL1: { sigla: "FRA", tono: "var(--liga-FL1)", tinta: "var(--oscura)" },
  BL1: { sigla: "ALE", tono: "var(--liga-BL1)", tinta: "var(--oscura)" },
  SA:  { sigla: "ITA", tono: "var(--liga-SA)",  tinta: "var(--oscura)" },
  DED: { sigla: "NED", tono: "var(--liga-DED)", tinta: "var(--oscura)" },
  PPL: { sigla: "POR", tono: "var(--liga-PPL)", tinta: "var(--oscura)" },
  ELC: { sigla: "EN2", tono: "var(--liga-ELC)", tinta: "#ffffff" },
  BSA: { sigla: "BRA", tono: "var(--liga-BSA)", tinta: "var(--oscura)" },
};
export const ORDEN_LIGAS = Object.keys(LIGAS);

// Las ligas donde el modelo aporta poco: su mejora sobre "no saber nada" (skill del
// 1X2 frente a la base "equipo medio"), medida con afinar_liga.py en las temporadas
// de prueba (modelo 7, nov 2026). En las demás ligas va de +8.4 a +16.9 %. Son las más igualadas: el
// número es tan honesto como en las otras, pero se separa poco de la moneda al aire.
export const POCO_FIABLES = {
  ELC: { skill: 3.2, partidos: "2.760", cuando: "las temporadas 2021/22 a 2025/26" },
  BSA: { skill: 2.9, partidos: "657", cuando: "2020 y 2026" },
};
export function textoPocoFiable(cod, nombre) {
  const f = POCO_FIABLES[cod];
  return "En " + (nombre || cod) + " el modelo acierta poco más que no saber nada: mejora un +" + f.skill
    + " % medido en " + f.partidos + " partidos (" + f.cuando + "), frente a entre +8.4 y +16.9 % en las demás ligas."
    + " Es de las ligas más igualadas: tómalo con cautela.";
}
export function htmlMarcaPocoFiable(cod, nombre) {
  return POCO_FIABLES[cod]
    ? '<span class="poco-fiable" data-tip="' + esc(textoPocoFiable(cod, nombre)) + '" tabindex="0" role="note"'
      + ' aria-label="' + esc("Fiabilidad baja. " + textoPocoFiable(cod, nombre)) + '">' + ICONO_AVISO
      + '<span>fiabilidad baja</span></span>'
    : "";
}
export function ligaDe(cod) {
  return LIGAS[cod] || { sigla: (cod || "?").slice(0, 3).toUpperCase(), tono: "var(--tinta-3)", tinta: "var(--oscura)" };
}
export function htmlInsignia(cod, clase) {
  const L = ligaDe(cod);
  return '<span class="insignia' + (L.copa ? " copa" : "") + (clase ? " " + clase : "") + '" style="--tono:' + L.tono
    + ";--tono-t:" + L.tinta + '">' + esc(L.sigla) + '</span>';
}

// Escala secuencial de probabilidad: un solo tono ámbar, 8 tramos con
// luminosidad monótona, validada con el script de dataviz. Tinta blanca en los
// tres primeros y oscura en el resto (todas >= 4.8:1). El tramo se decide con el
// entero que se enseña, para que una celda que dice 60 caiga en 60-70.
// op: la opacidad del texto secundario de una casilla (la etiqueta, qué es y la cuota
// justa; 0.8 si no se dice). En los tramos de 30 y de 40 la tinta va entera: con 0.8
// bajaba a 3.8 y 4.0:1, por debajo del 4.5 que pide el texto pequeño (axe, oct 2026).
const RAMPA = [
  { min: 0,  bg: "#594d39", fg: "#ffffff" },
  { min: 20, bg: "#705d3e", fg: "#ffffff" },
  { min: 30, bg: "#876e42", fg: "#ffffff", op: 1 },
  { min: 40, bg: "#a18047", fg: "var(--oscura)", op: 1 },
  { min: 50, bg: "#ba934a", fg: "var(--oscura)" },
  { min: 60, bg: "#d4a64c", fg: "var(--oscura)" },
  { min: 70, bg: "#ebbb4c", fg: "var(--oscura)" },
  { min: 80, bg: "#ffd24c", fg: "var(--oscura)" },
];
export function tramo(v) {
  let t = RAMPA[0];
  for (const r of RAMPA) if (v >= r.min) t = r;
  return t;
}
export function estiloTramo(v) { const t = tramo(v); return "--bg:" + t.bg + ";--fg:" + t.fg + (t.op ? ";--op:" + t.op : ""); }

// Lo que se cambia desde más de un módulo (un módulo no puede reasignar una variable
// importada): el estado compartido de la web, en un solo objeto.
export const G = {
  datos: null,   // último /api/estado
  validacion: null,   // /api/validacion: puede no haberse ejecutado nunca
  registro: null,   // /api/registro: lo publicado contra lo que pasó (solo en Cloudflare)
  infoLigas: null,   // /api/ligas: medias de goles que usa el modelo
  rutaPintada: null,
  ligaContada: null,   // la liga en la que ya se contó la entrada (visitas)
  equipoContado: null,   // y el equipo
  resultadosContados: false,   // y el historial de aciertos
  versionFav: 0,
  partidoEnlazado: enlacePartido,
  orden: "hora",
  mercadoFiab: "1x2",   // qué mercado enseña el panel de fiabilidad
  fuenteFiab: "validacion",   // y de dónde: la temporada pasada o el registro en vivo
  busqueda: "",
  porra: { elegidos: {}, resumen: null, ultimos: [], pedida: 0 },
  versionPorra: 0,   // para que el detalle abierto se vuelva a pintar (bloquesDePartidos)
  periodoClasif: "semana",
  periodoElegido: false,
};

