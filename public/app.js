// La lógica de la web, en módulos ES (public/js/, sin build ni dependencias): este es el
// único punto de entrada (index.html lo carga con <script type="module">), y cada
// módulo es una sección del app.js de antes. Va aparte de index.html para que la
// política de seguridad (CSP: script-src 'self') no tenga que permitir JavaScript en
// línea: si algún día se colara HTML ajeno por un fallo de escapado, un <script> o un
// onerror= inyectados no se ejecutarían.
import "./js/errores.js";
import { G, estiloTramo } from "./js/base.js";
import { estadoBarra, estadoCorto, paneLigas, panePan } from "./js/dom.js";
import { render } from "./js/render.js";
import { abrirEnlazado, iniciarInteraccion } from "./js/interaccion.js";
import { enviarVisitas, iniciarVisitas } from "./js/visitas.js";
import { iniciarInstalar } from "./js/instalar.js";
import { botonCuenta, cargarCuenta, cuenta, iniciarCuenta } from "./js/cuenta.js";
import { htmlCuota } from "./js/fila.js";
import { prepararAvisos } from "./js/avisos.js";
import { calendarioAlDia } from "./js/calendario.js";

// Lo que el app.js de antes hacía al cargarse (escuchas, la entrada de las visitas, el
// service worker), en el mismo orden, ya con todos los módulos cargados.
iniciarInteraccion();
iniciarVisitas();
iniciarInstalar();
iniciarCuenta();

// Para las pruebas (pruebas/interfaz.mjs): con módulos, el estado ya no es global.
window.__web = { G, render, estiloTramo, htmlCuota, get cuenta() { return cuenta; } };


// ==========================================
// SONDEO
// Con la pestaña oculta no se pregunta: una pestaña olvidada costaba hasta 2.880
// peticiones al día, y el plan gratis de Cloudflare da 100.000 para todos.
// Al volver a ella, se pide en el acto. Los números cambian como mucho una vez por
// minuto (una pasada del cron), y con la web al día cada 25: se pregunta cada 15 s
// mientras se calcula y cada minuto el resto del tiempo.
// ==========================================
let periodo = 15000;
let estadoPrevio = null;
let etagEstado = null, etagRegistro = null;
// Con el ETag de la vez anterior el servidor contesta 304 si nada cambió, y no
// vuelven a viajar los ~100 KB del estado.
export const pedirSiCambio = (ruta, etag) => fetch(ruta, etag ? { headers: { "If-None-Match": etag } } : {});
async function refrescar() {
  try {
    const r = await pedirSiCambio("/api/estado", etagEstado);
    // sin cambios se repinta igual: la cuenta atrás, los que ya empezaron, Hoy y Mañana
    if (r.status === 304 && G.datos) { render(); return; }
    if (!r.ok) throw new Error("HTTP " + r.status);   // un 500 no pisa los datos que ya hay
    etagEstado = r.headers.get("ETag");
    G.datos = await r.json();
    if (G.datos.plataforma === "cloudflare") { botonCuenta.hidden = false; prepararAvisos(); calendarioAlDia(); }   // solo existen allí
    periodo = (G.datos.estado === "actualizando") ? 15000 : 60000;
    // las medias de liga y el registro en vivo solo cambian cuando termina una pasada
    if (estadoPrevio === "actualizando" && G.datos.estado !== "actualizando") { cargarLigas(); cargarRegistro(); }
    estadoPrevio = G.datos.estado;
    render();
    if (G.partidoEnlazado && G.datos.dias && G.datos.dias.length) abrirEnlazado();
  } catch (e) {
    estadoCorto.dataset.modo = "error";
    estadoCorto.querySelector(".txt").textContent = "Sin conexión";
    estadoBarra.dataset.modo = "error";
    estadoBarra.innerHTML = '<span><span class="punto"></span>Sin conexión con el servidor. Reintentando…</span>';
    estadoBarra.dataset.huella = "";
  }
}

async function cargarLigas() {
  try {
    G.infoLigas = await (await fetch("/api/ligas")).json();
    paneLigas.dataset.huella = "";
    if (G.datos) render();
  } catch (e) { /* sin medias: el panel enseña solo los recuentos */ }
}

// La validación es cara de calcular pero no cambia casi nunca: se pide al arrancar.
async function cargarValidacion() {
  try {
    G.validacion = await (await fetch("/api/validacion")).json();
    paneLigas.dataset.huella = "";
    if (G.datos) render();
  } catch (e) { /* sin fiabilidad medida: el panel lo dice */ }
}

// El registro en vivo cambia cuando una pasada baja resultados: unas pocas veces al
// día. En Render no existe (responde no_disponible) y los paneles no lo enseñan.
async function cargarRegistro() {
  try {
    const r = await pedirSiCambio("/api/registro", etagRegistro);
    if (!r.ok) return;   // también el 304: el que ya hay sigue valiendo
    etagRegistro = r.headers.get("ETag");
    G.registro = await r.json();
    paneLigas.dataset.huella = "";
    panePan.dataset.huella = "";
    if (G.datos) render();
  } catch (e) { /* sin registro: los paneles no lo enseñan */ }
}

let espera = null, pidiendo = false;
async function bucle() {
  clearTimeout(espera);
  espera = null;
  if (pidiendo) return;
  pidiendo = true;
  await refrescar();
  pidiendo = false;
  if (!document.hidden) espera = setTimeout(bucle, periodo);
}
document.addEventListener("visibilitychange", () => {
  if (document.hidden) { clearTimeout(espera); espera = null; enviarVisitas(); }
  else if (!espera && !pidiendo) bucle();
});
bucle();
cargarCuenta();
cargarLigas();
cargarValidacion();
cargarRegistro();
setInterval(() => { if (!document.hidden) cargarRegistro(); }, 15 * 60000);
