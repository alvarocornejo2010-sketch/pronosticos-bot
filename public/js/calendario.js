import { G, favoritos } from "./base.js";
import { ICONO_CALENDARIO } from "./iconos.js";
import { esc } from "./utilidades.js";
import { render } from "./render.js";
import { avisar } from "./interaccion.js";
import { ENLACE_PRIVACIDAD, guardarLocal, leerLocal } from "./cuenta.js";

// ==========================================
// CALENDARIO
// El de Mis equipos (worker/calendario.js): una dirección .ics que se suscribe una vez
// desde Google Calendar, el iPhone u Outlook, con los partidos de los equipos con estrella
// y su pronóstico (y el resultado al terminar). Sin cuenta: el servidor da una clave al azar
// para la lista de equipos de este navegador, y cada vez que cambian las estrellas la lista
// nueva va con la misma clave, así que el calendario suscrito la sigue solo. Solo en
// Cloudflare.
// ==========================================
const CLAVE_CALENDARIO = "pronosticos.calendario";   // { clave, huella }: el de este navegador y lo último mandado
const calendario = { ocupado: false, mensaje: "" };
let sincroniaCal = null;

async function mandarCalendario(clave) {
  const equipos = [...favoritos].sort();
  const r = await fetch("/api/calendario", { method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify(clave ? { clave, equipos } : { equipos }) });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(d.error || "no hubo respuesta; inténtalo otra vez.");
  guardarLocal(CLAVE_CALENDARIO, { clave: d.clave, huella: equipos.join("|") });
  return d.clave;
}

// Si las estrellas cambiaron desde lo último que se mandó (en esta pestaña, en otra o con la
// cuenta), la lista nueva va al servidor; juntas, si se tocan varias seguidas.
export function calendarioAlDia() {
  const cal = leerLocal(CLAVE_CALENDARIO, null);
  if (!cal || !cal.clave || cal.huella === [...favoritos].sort().join("|")) return;
  clearTimeout(sincroniaCal);
  sincroniaCal = setTimeout(() => mandarCalendario(cal.clave).catch(() => { /* con la próxima estrella o visita */ }), 1500);
}

export async function accionCalendario(que) {
  const cal = leerLocal(CLAVE_CALENDARIO, null);
  if (que === "copiar") {
    const url = location.origin + "/calendario/" + cal.clave + ".ics";
    try { await navigator.clipboard.writeText(url); avisar("Enlace del calendario copiado: pégalo donde se añaden calendarios por URL."); }
    catch (e) { avisar("Copia este enlace: " + url); }
    return;
  }
  if (calendario.ocupado) return;
  calendario.ocupado = true;
  calendario.mensaje = "";
  render();
  try {
    if (que === "quitar") {
      const r = await fetch("/api/calendario", { method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ clave: cal.clave, borrar: true }) });
      if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error || "no hubo respuesta; inténtalo otra vez.");
      try { localStorage.removeItem(CLAVE_CALENDARIO); } catch (e) { /* sin memoria */ }
      avisar("Calendario quitado: su dirección ya no funciona. Bórralo también de tu aplicación de calendario.");
    } else {
      await mandarCalendario(null);
    }
  } catch (e) { calendario.mensaje = (que === "quitar" ? "No se pudo quitar: " : "No se pudo crear: ") + (e.message || e); }
  finally { calendario.ocupado = false; render(); }
}

// La tarjeta del calendario, en Mis equipos (solo en Cloudflare y con algún equipo).
export function bloqueCalendario() {
  if (!G.datos || G.datos.plataforma !== "cloudflare" || !favoritos.size) return null;
  const cal = leerLocal(CLAVE_CALENDARIO, null);
  const n = favoritos.size;
  let titulo, texto, botones;
  if (cal && cal.clave) {
    const webcal = "webcal://" + location.host + "/calendario/" + cal.clave + ".ics";
    titulo = "Tu calendario de Mis equipos";
    texto = "Suscríbete una vez y se pone al día solo: los partidos de tus " + n + (n === 1 ? " equipo" : " equipos")
      + ", con el pronóstico y, al terminar, el resultado. También cuando sigas a otro.";
    botones = '<a class="accion principal" href="https://calendar.google.com/calendar/render?cid=' + encodeURIComponent(webcal)
      + '" target="_blank" rel="noopener">Google Calendar</a>'
      + '<a class="accion" href="' + esc(webcal) + '">iPhone, Mac u Outlook</a>'
      + '<button class="accion" data-calendario="copiar">Copiar el enlace</button>'
      + '<button class="accion" data-calendario="quitar"' + (calendario.ocupado ? " disabled" : "") + '>Quitar el calendario</button>';
  } else {
    titulo = "Tus partidos en tu calendario";
    texto = "Los partidos de tus equipos, con el pronóstico, en Google Calendar, el iPhone u Outlook. Se pone al día"
      + " solo, también cuando sigues a otro equipo. Sin cuenta.";
    botones = '<button class="accion principal" data-calendario="crear"' + (calendario.ocupado ? " disabled" : "") + '>'
      + esc(calendario.ocupado ? "Un momento…" : "Añadir a mi calendario") + '</button>';
  }
  return {
    id: "calendario", clase: "avisos-tarjeta", huella: (cal && cal.clave) + "|" + n + "|" + calendario.ocupado + "|" + calendario.mensaje,
    html: ICONO_CALENDARIO + '<div><h2>' + esc(titulo) + '</h2><p>' + esc(texto) + ' ' + ENLACE_PRIVACIDAD + '</p>'
      + (calendario.mensaje ? '<p class="error" role="status">' + esc(calendario.mensaje) + '</p>' : "")
      + '<div class="botones">' + botones + '</div></div>',
  };
}
