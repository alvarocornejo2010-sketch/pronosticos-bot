import { G, favoritos, guardarFavoritos } from "./base.js";
import { $, paneLigas } from "./dom.js";
import { esc, fechaLarga } from "./utilidades.js";
import { cargarPorra } from "./porra.js";
import { render } from "./render.js";
import { avisar } from "./interaccion.js";

// ==========================================
// CUENTA
// Usuario y contraseña, y un correo si la persona quiere (para entrar con él; aún sin
// verificar). La contraseña no sale del navegador tal cual (claveDe). Crear una cuenta
// pasa por Cloudflare Turnstile si el Worker lo tiene puesto (prepararTurnstile). Con
// la sesión abierta (una cookie que esta página no puede leer), los
// equipos de la cuenta son los de este navegador y cada estrella se guarda también en ella
// (worker/cuentas.js), en orden y con reintento (la cola). Solo en Cloudflare: el
// botón sale con plataforma "cloudflare" en /api/estado, y /api/cuenta solo se pide
// si este navegador entró (pronosticos.sesion): sin cuenta no cuesta una petición.
// ==========================================
export const botonCuenta = $("boton-cuenta");
const dialogoCuenta = $("dialogo-cuenta");
const dentroCuenta = $("cuenta-dentro");
export let cuenta = null;             // { id, usuario, correo, creada, equipos } con la sesión abierta
let vistaCuenta = "crear";     // sin cuenta: crear | entrar; con cuenta: inicio | correo | contrasena | borrar
let ocupado = false, mensajeCuenta = "";
const CLAVE_SESION = "pronosticos.sesion";   // "1" si este navegador entró: las otras pestañas se enteran
const CLAVE_COLA = "pronosticos.cola_cuenta";

export function leerLocal(clave, defecto) {
  try { const v = localStorage.getItem(clave); return v === null ? defecto : JSON.parse(v); } catch (e) { return defecto; }
}
export function guardarLocal(clave, valor) {
  try { localStorage.setItem(clave, JSON.stringify(valor)); } catch (e) { /* sin memoria */ }
}

export async function pedirCuenta(ruta, cuerpo) {
  let r;
  try {
    r = await fetch("/api/cuenta" + ruta, cuerpo === undefined ? {} : {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(cuerpo) });
  } catch (e) { throw Object.assign(new Error("sin conexión; inténtalo otra vez."), { estado: 0 }); }
  const d = await r.json().catch(() => ({}));
  if (r.status === 401 && ruta !== "/entrar") ponerCuenta(null);   // la sesión caducó o se cerró en otro aparato
  if (!r.ok) throw Object.assign(new Error(d.error || "no hubo respuesta; inténtalo otra vez."), { estado: r.status });
  return d;
}

// Las estrellas, a la cuenta de una en una y en el orden en que se pusieron (sin
// eso, quitar y poner rápido podía llegar al revés). Si falla la red o el tope del
// día, se quedan en la cola, guardada en el navegador, y se reintentan con la
// siguiente estrella o al volver a abrir la web; lo que el servidor no puede
// aceptar nunca (un equipo de más), se descarta.
let cola = leerLocal(CLAVE_COLA, []);
if (!Array.isArray(cola)) cola = [];
let enviando = null;
export function encolar(equipo, seguir) {
  cola.push({ equipo, seguir });
  if (cola.length > 200) cola = cola.slice(-200);
  guardarLocal(CLAVE_COLA, cola);
  return vaciarCola();
}
function vaciarCola() {
  enviando = enviando || (async () => {
    try {
      while (cola.length && cuenta) {
        try { await pedirCuenta("/equipo", cola[0]); }
        catch (e) {
          if (e.estado === 0 || e.estado === 429 || e.estado >= 500) {
            avisar("No se guardó en tu cuenta (" + e.message + ") Se reintenta luego; aquí sí está.");
            return false;
          }
          if (e.estado !== 401) avisar("No se guardó en tu cuenta: " + e.message);
        }
        cola.shift();
        guardarLocal(CLAVE_COLA, cola);
      }
      return true;
    } finally { enviando = null; }
  })();
  return enviando;
}

// La cuenta manda: al entrar (o al cargar con la sesión abierta), sus equipos son
// los de este navegador. Al salir, los de este navegador se quedan.
function ponerCuenta(c) {
  cuenta = c;
  if (!c) { cola = []; guardarLocal(CLAVE_COLA, cola); }
  if (c) {
    favoritos.clear();
    c.equipos.forEach(n => favoritos.add(n));
    guardarFavoritos();
    G.versionFav++;
    paneLigas.dataset.huella = "";
    if (G.datos) render();
  }
  try { localStorage.setItem(CLAVE_SESION, c ? "1" : "0"); } catch (e) { /* sin memoria */ }
  if (c) cargarPorra(); else G.porra = { elegidos: {}, resumen: null, ultimos: [], pedida: 0 };
  G.versionPorra++;
  botonCuenta.toggleAttribute("data-con", !!c);
  botonCuenta.querySelector(".txt").textContent = c ? "Mi cuenta" : "Entrar";
  botonCuenta.setAttribute("aria-label", c ? "Mi cuenta" : "Entrar: guarda tus equipos");
}

export async function cargarCuenta() {
  if (leerLocal(CLAVE_SESION, 0) !== 1) return;   // este navegador no entró: nada que pedir
  try {
    const r = await fetch("/api/cuenta");
    if (!r.ok) return;
    let d = await r.json();
    if (!d.disponible) return;
    botonCuenta.hidden = false;
    // lo que quedó sin guardar va antes de traer la lista de la cuenta; si sigue sin
    // poder guardarse, manda lo de este navegador
    if (d.cuenta && cola.length) {
      cuenta = d.cuenta;
      if (!(await vaciarCola())) { ponerCuenta({ ...d.cuenta, equipos: [...favoritos] }); return; }
      d = await (await fetch("/api/cuenta")).json();
    }
    ponerCuenta(d.cuenta);
  } catch (e) { /* sin cuenta: las estrellas siguen en el navegador */ }
}

// La primera estrella sin cuenta: dónde se guarda y cómo llevarla a otros aparatos.
export function avisoCuenta() {
  if (cuenta || botonCuenta.hidden) return;
  try {
    if (localStorage.getItem("pronosticos.aviso_cuenta")) return;
    localStorage.setItem("pronosticos.aviso_cuenta", "1");
  } catch (e) { return; }
  avisar("Guardado en este navegador. Para tenerlo en todos tus aparatos, crea una cuenta en «Entrar».");
}

const fechaDe = (iso) => fechaLarga(new Date(Date.parse(iso) - 5 * 3600000).toISOString().slice(0, 10));
export const plural = (n, uno, varios) => n + " " + (n === 1 ? uno : varios);

// La contraseña no sale del navegador: se manda PBKDF2-SHA256 de ella con el usuario
// como sal (y, si la cuenta tiene correo, otra vez con el correo de sal, para entrar
// con él), y worker/cuentas.js guarda el SHA-256 de eso con una sal suya. Las 600.000
// vueltas hacen lento probar contraseñas aunque alguien leyera la base, y en el
// navegador cuestan medio segundo. Si algún día cambia ITERACIONES, las contraseñas
// guardadas dejan de valer.
const ITERACIONES = 600000;
async function claveDe(nombre, contrasena) {   // nombre: el usuario o el correo
  const t = new TextEncoder();
  const base = await crypto.subtle.importKey("raw", t.encode(contrasena.normalize("NFC")), "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256",
    salt: t.encode("pronosticos-bot/" + nombre), iterations: ITERACIONES }, base, 256);
  return [...new Uint8Array(bits)].map(b => b.toString(16).padStart(2, "0")).join("");
}

// Las mismas reglas que el Worker (normalizarUsuario), para avisar antes de mandar.
function normalizarUsuario(texto) {
  const u = String(texto || "").trim().toLowerCase();
  return /^[a-z0-9][a-z0-9._-]{2,23}$/.test(u) ? u : null;
}
const TEXTO_USUARIO = "El usuario lleva de 3 a 24 letras (sin tildes ni ñ), números, punto, guion o guion bajo,"
  + " y empieza por letra o número.";
function normalizarCorreo(texto) {   // igual que en el Worker
  const c = String(texto || "").trim().toLowerCase();
  return c.length <= 254 && /^[a-z0-9._%+-]{1,64}@[a-z0-9-]+(\.[a-z0-9-]+)*\.[a-z]{2,}$/.test(c) ? c : null;
}
const TEXTO_CORREO = "Ese correo no parece bien escrito.";
const MUY_COMUNES = new Set(["12345678", "123456789", "1234567890", "87654321", "11111111", "00000000", "12341234",
  "password", "password1", "contraseña", "contrasena", "qwerty123", "qwertyui", "abc12345", "iloveyou", "futbol123"]);
function problemaContrasena(contrasena, repetida, usuario) {
  if (contrasena.length < 8) return "La contraseña tiene que tener al menos 8 caracteres.";
  if (contrasena.length > 128) return "La contraseña puede tener 128 caracteres como mucho.";
  if (contrasena.toLowerCase() === usuario || MUY_COMUNES.has(contrasena.toLowerCase())) {
    return "Esa contraseña es muy fácil de adivinar: elige otra.";
  }
  if (contrasena !== repetida) return "Las dos contraseñas no son iguales.";
  return null;
}

const campo = (nombre, etiqueta, tipo, auto, extra, ayuda) => '<label class="campo"><span>' + etiqueta + '</span>'
  + '<input name="' + nombre + '" type="' + tipo + '" autocomplete="' + auto + '"' + (extra || "") + '>'
  + (ayuda ? '<small>' + ayuda + '</small>' : "") + '</label>';
const CAMPO_USUARIO = (auto) => campo("usuario", "Usuario", "text", auto || "username",
  ' autocapitalize="none" spellcheck="false" maxlength="24"');
const CAMPO_CORREO = (etiqueta, valor, ayuda) => campo("correo", etiqueta, "email", "email",
  ' autocapitalize="none" spellcheck="false" maxlength="254"' + (valor ? ' value="' + esc(valor) + '"' : ""), ayuda);
const AYUDA_CORREO = "Para entrar también con él y, más adelante, recuperar la contraseña. Por ahora no te mandamos nada.";
const ERROR_CUENTA = '<p class="error" role="alert" hidden></p>';
// La política de privacidad (public/privacidad.html), enlazada donde se guarda algo.
export const ENLACE_PRIVACIDAD = '<a class="privacidad" href="/privacidad">Qué se guarda</a>';
const NOTA_DATOS = '<p class="nota">Qué guardamos: tu usuario, tu contraseña cifrada (tu navegador la cifra antes de'
  + ' enviarla), tu correo si lo pones y los equipos que sigues. Ni nombre ni IP. Puedes borrarlo todo cuando quieras.'
  + ' <a href="/privacidad">Política de privacidad</a>.</p>';
// crear: con correo (opcional) y el recuadro de Turnstile; usuario: la cuenta de la primera versión
const FORM_USUARIO = (form, boton) => '<form data-cuenta-form="' + form + '" novalidate>'
  + CAMPO_USUARIO() + (form === "crear" ? CAMPO_CORREO("Correo (opcional)", "", AYUDA_CORREO) : "")
  + campo("contrasena", "Contraseña", "password", "new-password", ' maxlength="128"')
  + campo("repetida", "Repite la contraseña", "password", "new-password", ' maxlength="128"')
  + (form === "crear" ? '<div class="turnstile" hidden></div>' : "")
  + ERROR_CUENTA + '<button class="accion principal" type="submit">' + boton + '</button></form>';

function htmlCuenta() {
  if (!cuenta && !["crear", "entrar"].includes(vistaCuenta)) vistaCuenta = "entrar";   // la sesión se cerró por el camino
  if (cuenta && ["crear", "entrar"].includes(vistaCuenta)) vistaCuenta = "inicio";
  const n = favoritos.size;
  if (vistaCuenta === "entrar") {
    return '<h2 id="cuenta-titulo">Entra en tu cuenta</h2>'
      + '<form data-cuenta-form="entrar" novalidate>'
      + campo("usuario", "Usuario o correo", "text", "username", ' autocapitalize="none" spellcheck="false" maxlength="254"')
      + campo("contrasena", "Contraseña", "password", "current-password", ' maxlength="128"')
      + ERROR_CUENTA + '<button class="accion principal" type="submit">Entrar</button></form>'
      + '<div class="bloque"><h3>¿No tienes cuenta?</h3>'
      + '<button class="accion" type="button" data-cuenta="ir-crear">Crear una cuenta</button></div>';
  }
  if (vistaCuenta === "crear") {
    return '<h2 id="cuenta-titulo">Guarda tus equipos</h2>'
      + '<p>' + (n === 1 ? 'El equipo que sigues se guarda' : n ? 'Los ' + n + ' equipos que sigues se guardan'
        : 'Los equipos que sigas se guardan')
      + ' <strong>solo en este navegador</strong>. Con una cuenta se guardan en la web y los ves en cualquier aparato'
      + ' donde entres con tu usuario y contraseña.</p>'
      + FORM_USUARIO("crear", "Crear mi cuenta")
      + '<p class="nota">Si olvidas la contraseña, por ahora no se puede recuperar (tampoco con el correo): solo cambiarla'
      + ' desde un aparato donde ya hayas entrado.</p>'
      + '<div class="bloque"><h3>¿Ya tienes cuenta?</h3>'
      + '<button class="accion" type="button" data-cuenta="ir-entrar">Entrar con mi usuario o correo</button></div>' + NOTA_DATOS;
  }
  if (vistaCuenta === "correo") {
    return '<h2 id="cuenta-titulo">' + (cuenta.correo ? 'Cambiar el correo' : 'Añadir un correo') + '</h2>'
      + '<form data-cuenta-form="correo" novalidate>'
      + '<input name="usuario" type="text" autocomplete="username" value="' + esc(cuenta.usuario) + '" hidden>'
      + CAMPO_CORREO("Correo", cuenta.correo, cuenta.correo ? "Déjalo vacío para quitarlo." : "")
      + campo("actual", "Tu contraseña", "password", "current-password", ' maxlength="128"')
      + ERROR_CUENTA + '<button class="accion principal" type="submit">Guardar</button>'
      + '<button class="accion" type="button" data-cuenta="inicio">Cancelar</button></form>'
      + '<p class="nota">' + AYUDA_CORREO + '</p>';
  }
  if (vistaCuenta === "contrasena") {
    return '<h2 id="cuenta-titulo">Cambiar la contraseña</h2>'
      + '<form data-cuenta-form="contrasena" novalidate>'
      + '<input name="usuario" type="text" autocomplete="username" value="' + esc(cuenta.usuario) + '" hidden>'
      + campo("actual", "Contraseña actual", "password", "current-password", ' maxlength="128"')
      + campo("contrasena", "Contraseña nueva", "password", "new-password", ' maxlength="128"')
      + campo("repetida", "Repite la nueva", "password", "new-password", ' maxlength="128"')
      + ERROR_CUENTA + '<button class="accion principal" type="submit">Cambiar la contraseña</button>'
      + '<button class="accion" type="button" data-cuenta="inicio">Cancelar</button></form>'
      + '<p class="nota">Las sesiones de tus otros aparatos se cierran; en este sigues dentro.</p>';
  }
  if (vistaCuenta === "borrar") {
    return '<h2 id="cuenta-titulo">¿Borrar tu cuenta?</h2>'
      + '<p>Se borran la cuenta' + (cuenta.usuario ? ' <strong>' + esc(cuenta.usuario) + '</strong>' : '')
      + ', sus sesiones y ' + plural(n, "equipo guardado", "equipos guardados")
      + '. No se puede deshacer. Los equipos que ves en este navegador se quedan aquí.</p>' + ERROR_CUENTA
      + '<div class="acciones"><button class="accion borrar principal" type="button" data-cuenta="borrar-si">Sí, borrar mi cuenta</button>'
      + '<button class="accion" type="button" data-cuenta="inicio">Cancelar</button></div>';
  }
  return '<h2 id="cuenta-titulo">Mi cuenta</h2>'
    + (mensajeCuenta ? '<p class="mensaje" role="status">' + esc(mensajeCuenta) + '</p>' : "")
    + '<dl class="ficha-cuenta"><dt>Usuario</dt><dd>' + (cuenta.usuario ? esc(cuenta.usuario) : "sin usuario") + '</dd>'
    + (cuenta.usuario ? '<dt>Correo</dt><dd>' + (cuenta.correo ? esc(cuenta.correo) + ' <span class="apagado">(sin verificar)</span>'
      : '<span class="apagado">sin correo</span>') + '</dd>' : "")
    + '<dt>ID de cuenta</dt><dd class="id">' + esc(cuenta.id) + '</dd>'
    + '<dt>Creada</dt><dd>' + esc(fechaDe(cuenta.creada)) + '</dd></dl>'
    + (cuenta.usuario ? "" : '<div class="bloque"><h3>Ponle usuario y contraseña</h3><p class="nota">Tu cuenta es de la primera'
      + ' versión, que se entraba con un código. Con usuario y contraseña entras desde cualquier aparato; el código deja de valer.</p>'
      + FORM_USUARIO("usuario", "Guardar usuario y contraseña") + '</div>')
    + '<p>' + (n ? 'Sigues a ' + plural(n, "equipo", "equipos") + ', guardados en tu cuenta.'
      : 'Aún no sigues a ningún equipo: abre un partido y pulsa «Seguir».') + '</p>'
    + (n ? '<ul class="equipos">' + [...favoritos].map(e => '<li>' + esc(e) + '</li>').join("") + '</ul>' : "")
    + '<p class="error error-general" role="alert" hidden></p>'
    + (cuenta.usuario ? '<div class="bloque"><h3>Tu correo y tu contraseña</h3><div class="acciones">'
      + '<button class="accion" type="button" data-cuenta="ir-correo">' + (cuenta.correo ? 'Cambiar o quitar el correo'
        : 'Añadir un correo') + '</button>'
      + '<button class="accion" type="button" data-cuenta="ir-contrasena">Cambiar la contraseña</button></div></div>' : "")
    + '<div class="bloque"><h3>Tus datos</h3><div class="acciones">'
    + '<a class="accion" href="/api/cuenta/datos" download="pronosticos-mi-cuenta.json">Descargar mis datos</a>'
    + '<button class="accion" type="button" data-cuenta="salir">Cerrar sesión en este aparato</button>'
    + '<button class="accion" type="button" data-cuenta="salir-todas">Cerrar sesión en todos</button>'
    + '<button class="accion borrar" type="button" data-cuenta="pedir-borrar">Borrar mi cuenta</button></div></div>'
    + NOTA_DATOS;
}

function pintarCuenta(vista) {
  if (vista) vistaCuenta = vista;
  quitarTurnstile();
  dentroCuenta.innerHTML = htmlCuenta();
  const foco = dentroCuenta.querySelector("input:not([hidden]), .accion.principal, .accion");
  if (foco) foco.focus();
  if (vistaCuenta === "crear") prepararTurnstile();
}

export function abrirCuenta() {
  mensajeCuenta = "";
  pintarCuenta(cuenta ? "inicio" : "crear");
  if (!dialogoCuenta.open) dialogoCuenta.showModal();
}

// Cloudflare Turnstile en "Crear cuenta": la clave pública la da GET /api/cuenta (null si
// el Worker no lo tiene puesto) y su script se carga solo al llegar aquí. La ficha vale
// una vez: tras cada intento de crear, el recuadro se rehace. Esa misma petición sirve
// para recuperar una sesión que este navegador olvidó (pronosticos.sesion borrado).
let sitioTurnstile;            // undefined: sin preguntar; null: sin Turnstile
let widgetTurnstile = null, fichaTurnstile = "", cargaTurnstile = null;
function scriptTurnstile() {
  cargaTurnstile = cargaTurnstile || new Promise((listo, fallo) => {
    const js = document.createElement("script");
    js.src = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
    js.async = true;
    js.onload = listo;
    js.onerror = () => { cargaTurnstile = null; fallo(new Error("no cargó")); };
    document.head.appendChild(js);
  });
  return cargaTurnstile;
}
async function prepararTurnstile() {
  if (sitioTurnstile === undefined) {
    try {
      const d = await (await fetch("/api/cuenta")).json();
      if (d.cuenta) { ponerCuenta(d.cuenta); if (vistaCuenta === "crear") pintarCuenta("inicio"); return; }
      sitioTurnstile = d.turnstile || null;
    } catch (e) { return; }   // sin red: crear dirá lo que pase
  }
  const caja = dentroCuenta.querySelector(".turnstile");
  if (!sitioTurnstile || !caja || widgetTurnstile !== null) return;
  caja.hidden = false;
  try { await scriptTurnstile(); } catch (e) { caja.textContent = "No cargó la comprobación de Cloudflare: recarga la página."; return; }
  if (!caja.isConnected || widgetTurnstile !== null) return;
  fichaTurnstile = "";
  widgetTurnstile = window.turnstile.render(caja, { sitekey: sitioTurnstile, action: "crear", theme: "dark",
    language: "es", size: "flexible",
    callback: (t) => { fichaTurnstile = t; },
    "expired-callback": () => { fichaTurnstile = ""; },
    "error-callback": () => { fichaTurnstile = ""; } });
}
function quitarTurnstile() {
  if (widgetTurnstile === null) return;
  try { window.turnstile.remove(widgetTurnstile); } catch (e) { /* ya no estaba */ }
  widgetTurnstile = null;
  fichaTurnstile = "";
}
function rehacerTurnstile() {
  fichaTurnstile = "";
  if (widgetTurnstile !== null) try { window.turnstile.reset(widgetTurnstile); } catch (e) { /* se rehará al volver */ }
}

// Mientras va una petición, todo apagado (también la X) y la ventana no se cierra;
// si falla, el error sale junto a lo que se pulsó y lo escrito se queda.
function ocupar(si) {
  ocupado = si;
  dialogoCuenta.querySelectorAll("button, input, a.accion").forEach(el => {
    if (el.tagName === "A") el.toggleAttribute("aria-disabled", si); else el.disabled = si;
  });
}
async function enCuenta(fn, donde) {
  const aviso = (donde && donde.querySelector(".error")) || dentroCuenta.querySelector(".error-general")
    || dentroCuenta.querySelector(".error");
  if (aviso) aviso.hidden = true;
  ocupar(true);
  try { await fn(); }
  catch (e) {
    if (!aviso || !aviso.isConnected) { avisar(e.message); return; }
    aviso.textContent = e.message;
    aviso.hidden = false;
  }
  finally { if (ocupado) ocupar(false); }
}

function dentroDeLaCuenta(d, texto) {
  cola = []; guardarLocal(CLAVE_COLA, cola);   // lo de este navegador ya está en la cuenta
  ponerCuenta(d.cuenta);
  mensajeCuenta = texto;
}

const ENVIOS_CUENTA = {
  crear: async (v) => {
    const usuario = normalizarUsuario(v.usuario);
    if (!usuario) throw new Error(TEXTO_USUARIO);
    const correo = v.correo.trim() ? normalizarCorreo(v.correo) : null;
    if (v.correo.trim() && !correo) throw new Error(TEXTO_CORREO);
    const mal = problemaContrasena(v.contrasena, v.repetida, usuario);
    if (mal) throw new Error(mal);
    if (sitioTurnstile && !fichaTurnstile) throw new Error("Espera a que Cloudflare compruebe que no eres un robot (el recuadro de arriba).");
    const [clave, claveCorreo] = await Promise.all([claveDe(usuario, v.contrasena), correo && claveDe(correo, v.contrasena)]);
    const cuerpo = { usuario, clave, equipos: [...favoritos], ...(correo ? { correo, clave_correo: claveCorreo } : {}),
      ...(fichaTurnstile ? { turnstile: fichaTurnstile } : {}) };
    let d;
    try { d = await pedirCuenta("/crear", cuerpo); } finally { rehacerTurnstile(); }
    dentroDeLaCuenta(d, "Cuenta creada. Entra con «" + usuario + "»" + (correo ? " o con tu correo" : "")
      + " y tu contraseña desde cualquier aparato.");
    pintarCuenta("inicio");
  },
  entrar: async (v) => {
    const texto = String(v.usuario || "");
    const correo = texto.includes("@") ? normalizarCorreo(texto) : null;
    const usuario = correo ? null : normalizarUsuario(texto);
    if (!(correo || usuario) || !v.contrasena) throw new Error("Usuario o contraseña incorrectos.");
    const clave = await claveDe(correo || usuario, v.contrasena);
    const d = await pedirCuenta("/entrar", { ...(correo ? { correo } : { usuario }), clave, equipos: [...favoritos] });
    dentroDeLaCuenta(d, "");
    dialogoCuenta.close();
    const k = d.cuenta.equipos.length;
    avisar("Dentro: " + (k ? plural(k, "equipo", "equipos") + " de tu cuenta." : "tu cuenta aún no sigue a ningún equipo."));
  },
  usuario: async (v) => {
    const usuario = normalizarUsuario(v.usuario);
    if (!usuario) throw new Error(TEXTO_USUARIO);
    const mal = problemaContrasena(v.contrasena, v.repetida, usuario);
    if (mal) throw new Error(mal);
    const d = await pedirCuenta("/usuario", { usuario, clave: await claveDe(usuario, v.contrasena) });
    dentroDeLaCuenta(d, "Listo: ya entras con «" + usuario + "» y tu contraseña.");
    pintarCuenta("inicio");
  },
  contrasena: async (v) => {
    if (!v.actual) throw new Error("Escribe tu contraseña actual.");
    const mal = problemaContrasena(v.contrasena, v.repetida, cuenta.usuario);
    if (mal) throw new Error(mal);
    if (v.contrasena === v.actual) throw new Error("La nueva es igual a la actual.");
    // con correo, la nueva también con su sal: si no, entrar con el correo pediría la vieja
    const [actual, nueva, nuevaCorreo] = await Promise.all([claveDe(cuenta.usuario, v.actual),
      claveDe(cuenta.usuario, v.contrasena), cuenta.correo && claveDe(cuenta.correo, v.contrasena)]);
    await pedirCuenta("/contrasena", { actual, nueva, ...(cuenta.correo ? { nueva_correo: nuevaCorreo } : {}) });
    mensajeCuenta = "Contraseña cambiada. Las sesiones de tus otros aparatos se cerraron.";
    pintarCuenta("inicio");
  },
  correo: async (v) => {
    const correo = v.correo.trim() ? normalizarCorreo(v.correo) : null;
    if (v.correo.trim() && !correo) throw new Error(TEXTO_CORREO);
    if (!correo && !cuenta.correo) throw new Error("Escribe tu correo.");
    if (correo && correo === cuenta.correo) throw new Error("Ese ya es tu correo.");
    if (!v.actual) throw new Error("Escribe tu contraseña.");
    const [actual, claveCorreo] = await Promise.all([claveDe(cuenta.usuario, v.actual), correo && claveDe(correo, v.actual)]);
    const d = await pedirCuenta("/correo", { correo: correo || "", actual, ...(correo ? { clave_correo: claveCorreo } : {}) });
    cuenta = { ...cuenta, correo: d.cuenta.correo };
    mensajeCuenta = correo ? "Correo guardado: ya puedes entrar también con él." : "Correo quitado de tu cuenta.";
    pintarCuenta("inicio");
  },
};

const ACCIONES_CUENTA = {
  cerrar: () => dialogoCuenta.close(),
  inicio: () => { mensajeCuenta = ""; pintarCuenta("inicio"); },
  "ir-crear": () => pintarCuenta("crear"),
  "ir-entrar": () => pintarCuenta("entrar"),
  "ir-contrasena": () => { mensajeCuenta = ""; pintarCuenta("contrasena"); },
  "ir-correo": () => { mensajeCuenta = ""; pintarCuenta("correo"); },
  "pedir-borrar": () => { mensajeCuenta = ""; pintarCuenta("borrar"); },
  salir: () => enCuenta(async () => {
    await pedirCuenta("/salir", { todas: false });
    ponerCuenta(null);
    dialogoCuenta.close();
    avisar("Sesión cerrada. Tus equipos siguen en este navegador.");
  }),
  "salir-todas": () => enCuenta(async () => {
    await pedirCuenta("/salir", { todas: true });
    ponerCuenta(null);
    dialogoCuenta.close();
    avisar("Sesión cerrada en todos tus aparatos.");
  }),
  "borrar-si": () => enCuenta(async () => {
    await pedirCuenta("/borrar", {});
    ponerCuenta(null);
    dialogoCuenta.close();
    avisar("Cuenta borrada. Tus equipos siguen en este navegador.");
  }),
};
let pulsadoFuera = false;

// Lo que en el app.js de antes corría al cargarlo (escuchas y arranques): lo llama
// app.js en el mismo orden de siempre, con todos los módulos ya cargados.
export function iniciarCuenta() {

  botonCuenta.addEventListener("click", abrirCuenta);
  // Mientras va una petición, la ventana no se cierra (ni con Esc ni con un clic fuera).
  dialogoCuenta.addEventListener("cancel", (e) => { if (ocupado) e.preventDefault(); });
  dialogoCuenta.addEventListener("pointerdown", (e) => { pulsadoFuera = e.target === dialogoCuenta; });
  window.addEventListener("storage", (e) => {
    if (e.key === CLAVE_SESION && e.newValue !== (cuenta ? "1" : "0")) cargarCuenta();
  });
  dialogoCuenta.addEventListener("click", (e) => {
    if (e.target === dialogoCuenta) {   // un clic fuera de la ventana (empezado fuera: no al soltar una selección)
      if (pulsadoFuera && !ocupado) dialogoCuenta.close();
      return;
    }
    const b = e.target.closest("[data-cuenta]");
    if (b && ACCIONES_CUENTA[b.dataset.cuenta] && !b.disabled) ACCIONES_CUENTA[b.dataset.cuenta](b);
  });
  dialogoCuenta.addEventListener("submit", (e) => {
    e.preventDefault();
    const form = e.target, enviar = ENVIOS_CUENTA[form.dataset.cuentaForm];
    if (!enviar || ocupado) return;
    const valores = Object.fromEntries(new FormData(form));
    enCuenta(() => enviar(valores), form);
  });
}

