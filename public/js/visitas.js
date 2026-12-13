import { erroresWeb } from "./errores.js";
import { enlaceEquipo, enlaceLiga, enlacePartido, enlacePorra, enlaceResultados, favoritos } from "./base.js";
import { hoyLima } from "./utilidades.js";

// ==========================================
// VISITAS
// Cuánta gente entra, si vuelve y qué mira, sin cookies: el navegador solo guarda
// el día de su última visita. Los avisos van a /api/contar (worker/visitas.js), uno
// al entrar y el resto juntos al irse. En Render, /api/contar no hace nada.
// ==========================================
const CLAVE_VISITA = "pronosticos.ultima_visita";
let colaVisitas = [];
export function enviarVisitas() {
  colaVisitas.push(...erroresWeb.splice(0));
  if (!colaVisitas.length) return;
  const cuerpo = JSON.stringify(colaVisitas);
  colaVisitas = [];
  try {
    if (navigator.sendBeacon && navigator.sendBeacon("/api/contar", cuerpo)) return;
    fetch("/api/contar", { method: "POST", body: cuerpo, keepalive: true }).catch(() => {});
  } catch (e) { /* sin aviso: la web no lo necesita para nada */ }
}
export function contar(evento) {
  colaVisitas.push(evento);
  if (colaVisitas.length >= 20) enviarVisitas();
}

// Lo que en el app.js de antes corría al cargarlo (escuchas y arranques): lo llama
// app.js en el mismo orden de siempre, con todos los módulos ya cargados.
export function iniciarVisitas() {
  (function entrada() {
    const hoy = hoyLima();
    let ultima = null;
    try { ultima = localStorage.getItem(CLAVE_VISITA); localStorage.setItem(CLAVE_VISITA, hoy); }
    catch (e) { /* sin memoria (modo privado estricto): cuenta como nuevo */ }
    if (ultima && !/^\d{4}-\d{2}-\d{2}$/.test(ultima)) ultima = null;
    const v = !ultima ? "nuevo" : ultima < hoy ? "vuelve" : "repite";
    let o = "";
    try { if (document.referrer) o = new URL(document.referrer).hostname; } catch (e) { /* sin origen: directo */ }
    const ancho = window.innerWidth;
    const ev = { t: "entrada", v, d: ancho >= 1180 ? "escritorio" : ancho >= 880 ? "intermedio" : "movil", o };
    if (enlacePartido) ev.via = "partido";
    else if (enlaceEquipo) ev.via = "equipo";
    else if (enlaceLiga) ev.via = "liga";
    else if (enlaceResultados) ev.via = "resultados";
    else if (enlacePorra) ev.via = "porra";
    if (favoritos.size) ev.f = 1;
    if (window.matchMedia("(display-mode: standalone)").matches || navigator.standalone) ev.app = 1;
    if (v === "vuelve") ev.hace = Math.round((Date.parse(hoy) - Date.parse(ultima)) / 86400000);
    contar(ev);
    enviarVisitas();
  })();
  window.addEventListener("pagehide", enviarVisitas);
}

