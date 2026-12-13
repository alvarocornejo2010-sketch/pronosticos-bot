import { G, esFavorito, favoritos } from "./base.js";
import { ICONO_CAMPANA } from "./iconos.js";
import { esc } from "./utilidades.js";
import { render } from "./render.js";
import { avisar } from "./interaccion.js";
import { ENLACE_PRIVACIDAD, guardarLocal, leerLocal } from "./cuenta.js";
import { calendarioAlDia } from "./calendario.js";

// ==========================================
// AVISOS
// Los de Mis equipos (worker/avisos.js): uno 2 h antes de cada partido de los equipos
// con estrella, con el pronóstico, y otro con el resultado, por el servicio de avisos
// del navegador (Web Push; los enseña sw.js). Sin cuenta: la suscripción es de este
// navegador y lleva su lista de equipos, que se vuelve a mandar cuando cambian las
// estrellas y una vez por semana (así el servidor sabe que sigue viva). Solo en
// Cloudflare, y donde el navegador sabe: en el iPhone, con la web instalada.
// ==========================================
const CLAVE_AVISOS = "pronosticos.avisos";            // { huella, cuando }: lo último mandado; sin él, apagados
const CLAVE_NO_AVISOS = "pronosticos.avisos_no";      // dijo "Ahora no" a la invitación del detalle
const CLAVE_VAPID = "pronosticos.avisos_clave";       // { clave, cuando }: la pública del servidor, de hoy
const RESINCRONIZAR_MS = 7 * 86400000;
// ? (aún no se sabe, o Render: allí no hay avisos) | pendiente | no_soportado | ios_instalar | bloqueados | apagados
// | activos
const avisos = { estado: "?", ocupado: false, mensaje: "" };
export let versionAvisos = 0, sincronia = null;

const deB64u = (s) => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/")), c => c.charCodeAt(0));
const aB64u = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const soportaAvisos = () => "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
const esIOS = () => /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
const enApp = () => window.matchMedia("(display-mode: standalone)").matches || navigator.standalone === true;

function repintarAvisos() {
  versionAvisos++;
  if (G.datos) render();
}

// La clave pública VAPID del servidor, guardada un día en el navegador: así, al pulsar
// "Activar avisos", ya está y el permiso se pide en el mismo clic (Safari lo exige).
async function claveServidor() {
  const g = leerLocal(CLAVE_VAPID, null);
  if (g && g.clave && Date.now() - g.cuando < 86400000) return g.clave;
  const d = await (await fetch("/api/avisos")).json();
  if (!d.disponible || !d.clave) return null;
  guardarLocal(CLAVE_VAPID, { clave: d.clave, cuando: Date.now() });
  return d.clave;
}

async function suscripcionActual() {
  const reg = await navigator.serviceWorker.getRegistration();
  return reg ? reg.pushManager.getSubscription() : null;
}

// La suscripción de este navegador, con la clave de ahora (si el servidor la cambió, la
// de antes ya no sirve): la que hay, o una nueva si hay permiso.
async function suscribir(clave) {
  // ready no termina nunca si el navegador no dejó registrar sw.js (algunas ventanas privadas)
  const reg = await Promise.race([navigator.serviceWorker.ready, new Promise((_, mal) =>
    setTimeout(() => mal(new Error("este navegador no deja recibir avisos aquí.")), 10000))]);
  let sub = await reg.pushManager.getSubscription();
  const suya = sub && sub.options && sub.options.applicationServerKey;
  if (sub && suya && aB64u(suya) !== clave) { await sub.unsubscribe(); sub = null; }
  return sub || reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: deB64u(clave) });
}

// Manda la suscripción y los equipos si cambiaron (o hace una semana que no).
async function sincronizar(sub, forzar) {
  const j = sub.toJSON();
  const equipos = [...favoritos].sort();
  const huella = j.endpoint + "|" + equipos.join("|");
  const antes = leerLocal(CLAVE_AVISOS, null);
  if (!forzar && antes && antes.huella === huella && Date.now() - antes.cuando < RESINCRONIZAR_MS) return;
  const r = await fetch("/api/avisos/alta", { method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ endpoint: j.endpoint, p256dh: j.keys.p256dh, auth: j.keys.auth, equipos }) });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(d.error || "no hubo respuesta; inténtalo otra vez.");
  guardarLocal(CLAVE_AVISOS, { huella, cuando: Date.now() });
}

// Al abrir la web en Cloudflare: en qué punto están los avisos de este navegador, y si
// están activos, que sigan bien (suscripción viva, con la clave de ahora y los equipos
// de ahora).
export async function prepararAvisos() {
  if (avisos.estado !== "?") return;
  avisos.estado = "pendiente";
  try {
    if (!soportaAvisos()) avisos.estado = esIOS() && !enApp() ? "ios_instalar" : "no_soportado";
    else if (Notification.permission === "denied") avisos.estado = "bloqueados";
    else if (leerLocal(CLAVE_AVISOS, null) && Notification.permission === "granted") {
      await sincronizar(await suscribir(await claveServidor()), false);
      avisos.estado = "activos";
    } else {
      avisos.estado = "apagados";
      if (favoritos.size) claveServidor().catch(() => {});   // para que el clic no tenga que esperarla
    }
  } catch (e) {
    // la suscripción se perdió y no se pudo rehacer: se vuelve a activar con el botón
    try { localStorage.removeItem(CLAVE_AVISOS); } catch (err) { /* sin memoria */ }
    avisos.estado = "apagados";
  }
  repintarAvisos();
}

// Cambiaron las estrellas: con los avisos activos, los equipos van al servidor (juntos,
// si se tocan varias seguidas).
export function equiposCambiados() {
  calendarioAlDia();
  if (avisos.estado === "apagados" && favoritos.size) claveServidor().catch(() => {});
  if (avisos.estado !== "activos") return;
  clearTimeout(sincronia);
  sincronia = setTimeout(async () => {
    try { const sub = await suscripcionActual(); if (sub) await sincronizar(sub, false); }
    catch (e) { /* se reintenta con la próxima estrella o al volver a abrir la web */ }
  }, 1500);
}

async function activarAvisos() {
  const clave = await claveServidor();
  if (!clave) throw new Error("los avisos no están disponibles ahora mismo.");
  const permiso = Notification.permission === "granted" ? "granted" : await Notification.requestPermission();
  if (permiso !== "granted") { avisos.estado = permiso === "denied" ? "bloqueados" : "apagados"; return; }
  await sincronizar(await suscribir(clave), true);
  avisos.estado = "activos";
  avisar("Avisos activados: te avisamos antes de cada partido de tus equipos y con el resultado.");
}

async function desactivarAvisos() {
  const sub = await suscripcionActual();
  if (sub) {
    const j = sub.toJSON();
    const r = await fetch("/api/avisos/baja", { method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ endpoint: j.endpoint, auth: j.keys.auth }) });
    if (!r.ok) throw new Error("no hubo respuesta; inténtalo otra vez.");
    await sub.unsubscribe();
  }
  try { localStorage.removeItem(CLAVE_AVISOS); } catch (e) { /* sin memoria */ }
  avisos.estado = "apagados";
}

export async function accionAvisos(que) {
  if (que === "no") { guardarLocal(CLAVE_NO_AVISOS, true); repintarAvisos(); return; }
  if (avisos.ocupado) return;
  avisos.ocupado = true;
  avisos.mensaje = "";
  repintarAvisos();
  try { await (que === "activar" ? activarAvisos() : desactivarAvisos()); }
  catch (e) { avisos.mensaje = (que === "activar" ? "No se pudieron activar: " : "No se pudieron quitar: ") + (e.message || e); }
  finally { avisos.ocupado = false; repintarAvisos(); }
}

const botonAvisos = (que, texto, principal) => '<button class="accion' + (principal ? " principal" : "") + '" data-avisos="'
  + que + '"' + (avisos.ocupado ? " disabled" : "") + '>' + esc(avisos.ocupado ? "Un momento…" : texto) + '</button>';

// La tarjeta de los avisos, arriba de Mis equipos; null donde no hay avisos (Render).
export function bloqueAvisos() {
  const e = avisos.estado;
  if (e === "?" || e === "pendiente") return null;
  const n = favoritos.size;
  const textos = {
    activos: ["Avisos activados en este aparato", "Te avisamos 2 h antes de cada partido de tus " + n
      + (n === 1 ? " equipo" : " equipos") + ", con el pronóstico, y cuando termina, con el resultado. Si cae de madrugada"
      + " (hora de Lima), el aviso llega la noche antes.", botonAvisos("desactivar", "Quitar los avisos")],
    apagados: ["Avisos de tus equipos", "Te avisamos 2 h antes de cada partido de los equipos que sigues, con el"
      + " pronóstico, y cuando termina, con el resultado. Solo en este aparato; sin cuenta ni correo.",
      botonAvisos("activar", "Activar avisos", true)],
    bloqueados: ["Los avisos están bloqueados", "Este navegador tiene bloqueados los avisos de esta web. Para recibirlos,"
      + " permítelos en los ajustes del sitio (el icono junto a la dirección) y vuelve a esta página.", ""],
    ios_instalar: ["Avisos en el iPhone", "En el iPhone solo llegan con la web instalada: toca Compartir, luego"
      + " «Añadir a pantalla de inicio», y ábrela desde ese icono.", ""],
    no_soportado: ["Avisos", "Este navegador no puede recibir avisos de webs.", ""],
  };
  const [titulo, texto, boton] = textos[e];
  return {
    id: "avisos", clase: "avisos-tarjeta", huella: e + "|" + n + "|" + avisos.ocupado + "|" + avisos.mensaje,
    html: ICONO_CAMPANA + '<div><h2>' + esc(titulo) + '</h2><p>' + esc(texto)
      + (e === "activos" || e === "apagados" ? ' ' + ENLACE_PRIVACIDAD : "") + '</p>'
      + (avisos.mensaje ? '<p class="error" role="status">' + esc(avisos.mensaje) + '</p>' : "")
      + (boton ? '<div class="botones">' + boton + '</div>' : "") + '</div>',
  };
}

// En el detalle de un partido de un equipo que sigues, si los avisos están apagados y
// no dijo "Ahora no".
export function htmlInvitacionAvisos(p) {
  if (avisos.estado !== "apagados" || !esFavorito(p) || leerLocal(CLAVE_NO_AVISOS, false)) return "";
  return '<div class="det-avisos">' + ICONO_CAMPANA + '<p>¿Te avisamos 2 h antes de los partidos de tus equipos, y'
    + ' con el resultado?</p>' + (avisos.mensaje ? '<p class="error" role="status">' + esc(avisos.mensaje) + '</p>' : "")
    + botonAvisos("activar", "Activar avisos", true) + (avisos.ocupado ? "" : botonAvisos("no", "Ahora no")) + '</div>';
}
