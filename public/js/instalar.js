import { $ } from "./dom.js";
import { contar, enviarVisitas } from "./visitas.js";

const botonInstalar = $("instalar");
let ofertaInstalar = null;

// Lo que en el app.js de antes corría al cargarlo (escuchas y arranques): lo llama
// app.js en el mismo orden de siempre, con todos los módulos ya cargados.
export function iniciarInstalar() {

  // ==========================================
  // INSTALAR COMO APP
  // El manifiesto (manifest.webmanifest) y un service worker que solo dice "sin
  // conexión" cuando no hay red (sw.js). Si el navegador ofrece instalarla
  // (Chrome, Edge, Android), sale el botón "Instalar app" en la cabecera; en el
  // iPhone se instala desde Compartir → "Añadir a pantalla de inicio".
  // ==========================================
  if ("serviceWorker" in navigator) navigator.serviceWorker.register("/sw.js").catch(() => {});
  window.addEventListener("beforeinstallprompt", (e) => {
    e.preventDefault();
    ofertaInstalar = e;
    botonInstalar.hidden = false;
  });
  botonInstalar.addEventListener("click", async () => {
    if (!ofertaInstalar) return;
    const oferta = ofertaInstalar;
    ofertaInstalar = null;
    botonInstalar.hidden = true;
    try { await oferta.prompt(); } catch (e) { /* el navegador ya no la ofrece */ }
  });
  window.addEventListener("appinstalled", () => {
    ofertaInstalar = null;
    botonInstalar.hidden = true;
    contar({ t: "instalada" });
    enviarVisitas();
  });
}

