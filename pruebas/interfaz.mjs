// Revisión de la interfaz con un navegador de verdad (Playwright), contra el Worker
// local ya lleno con la API falsa (lo deja así e2e.sh). En 14 vistas y 7 anchos,
// de 360 a 1920 px, busca:
//   - texto que se sale de su caja sin recortarse (scrollWidth > clientWidth);
//   - piezas de una misma fila que se pisan (la hora, el escudo, los números...);
//   - errores de JavaScript;
// que la imagen para historias sale (un PNG de 1080x1920 al menú de compartir), que
// Mis equipos ofrece los avisos (y que activarlos y quitarlos funciona contra el Worker,
// con el servicio de avisos del navegador de mentira: sin red, Chromium no puede
// suscribirse), que crear el calendario de Mis equipos da sus enlaces (y quitarlo, que su
// dirección deje de funcionar), que la página de privacidad se lee en todos los anchos, que
// Fiabilidad medida, En vivo, trae una fila por versión del modelo, que la porra deja elegir
// en el detalle y enseña lo tuyo (con una cuenta de mentira), que el detalle de
// un partido de un equipo seguido propone los avisos, que sus nombres enlazan con la
// página de cada equipo y que «Cómo gana» trae sus cuatro casillas, que el texto ya escrito de
// la portada, de un partido, de un equipo y de una liga (el que lee quien no ejecuta
// JavaScript) se lee en todos los anchos y la web lo cambia por lo suyo al arrancar, y pasa
// axe-core (accesibilidad) por la semana, Mis equipos, el detalle, la tabla, la página de un
// equipo, el historial de resultados (con una semana de mentira: aquí no termina ningún
// partido) y ese texto, en el móvil y en escritorio. Así se vio en oct 2026 que la fecha se
// metía bajo el escudo y que "Seguir" no cabía en el móvil.
// Uso: node pruebas/interfaz.mjs PUERTO_WORKER PUERTO_API
// Las fuentes vienen de Google; sin red, FUENTES=carpeta con fuentes.css, mapa.txt
// (URL de cada woff2 y su archivo) y los woff2.
import { chromium } from "playwright";
import { createRequire } from "node:module";
import fs from "node:fs";
import path from "node:path";
import { lunesDe, resumirSemana } from "../worker/resultados.js";

const W = `http://127.0.0.1:${process.argv[2]}`;
const API = `http://127.0.0.1:${process.argv[3]}`;   // su /push/... es el servicio de avisos de mentira (PUSH_PRUEBA)
// process.argv[4]: UPDATE_SECRET, para el panel de visitas
const AXE = fs.readFileSync(createRequire(import.meta.url).resolve("axe-core/axe.min.js"), "utf8");
const FUENTES = process.env.FUENTES;
const mapa = FUENTES ? Object.fromEntries(fs.readFileSync(path.join(FUENTES, "mapa.txt"), "utf8").trim().split("\n")
  .map((l) => l.split(" "))) : null;

const estado = await (await fetch(W + "/api/estado")).json();
const conPartidos = estado.dias.filter((d) => d.partidos.length);
if (conPartidos.length < 3) throw new Error("hacen falta partidos en al menos 3 días");
// los equipos que más juegan, para "Mis equipos"
const veces = new Map();
for (const d of estado.dias) for (const p of d.partidos) for (const e of [p.local, p.visita]) veces.set(e, (veces.get(e) || 0) + 1);
const FAVORITOS = [...veces.entries()].sort((a, b) => b[1] - a[1]).slice(0, 4).map(([e]) => e);
// un equipo de LaLiga para su página (tiene tabla, fuerza y forma)
const EQUIPO = estado.dias.flatMap((d) => d.partidos).find((p) => p.liga_codigo === "PD").local_id;
// su forma: sus últimos de liga, hasta 5. Cuántos lleva depende del calendario de mentira de
// la hora (el 16 dic 2026 tocó uno con 3 y la prueba, que pedía siempre 5, falló sin motivo)
const FORMA = (await (await fetch(W + "/api/equipo/" + EQUIPO)).json()).forma.length;
if (FORMA < 1 || FORMA > 5) { console.error(`la API no da la forma del equipo ${EQUIPO} (${FORMA})`); process.exit(1); }
// el historial de resultados, de mentira: los partidos de la semana con pronóstico, "terminados"
const MARCADORES = [[2, 0], [1, 1], [0, 1], [3, 2], [0, 0], [1, 2], [4, 1]];
const jugados = estado.dias.flatMap((d) => d.partidos.filter((p) => !p.pendiente).map((p) => ({ ...p, fecha: d.fecha })))
  .slice(0, 40).map((p, i) => ({ ...p, gl: MARCADORES[i % 7][0], gv: MARCADORES[i % 7][1] }));
const SEMANA = lunesDe(jugados[0].fecha);
const HISTORIAL = { estado: "listo", plataforma: "cloudflare", semana: SEMANA, hasta: SEMANA, anterior: "2026-10-19",
  siguiente: null, primera: "2026-10-19", ultima: SEMANA, resumen: resumirSemana(jugados), partidos: jugados };

const VISTAS = [
  ["semana", "#/semana"], ["día", "#/dia/" + conPartidos[1].fecha], ["liga", "#/liga/PD"],
  ["liga por claros", "#/liga/PD", "claros"], ["semana por claros", "#/semana", "claros"],
  ["día por reñidos", "#/dia/" + conPartidos[2].fecha, "renidos"], ["búsqueda", "#/semana", "buscar"],
  ["mis equipos", "#/favoritos"], ["mis equipos por claros", "#/favoritos", "claros"],
  ["detalle", "#/dia/" + conPartidos[1].fecha, "abrir"], ["tabla", "#/liga/PD/tabla", "tabla"],
  ["detalle de mis equipos", "#/favoritos", "abrir-fav"], ["equipo", "#/equipo/" + EQUIPO, "equipo"],
  ["resultados", "#/resultados", "resultados"],
];
const ANCHOS = [[360, 780], [390, 844], [768, 1024], [1024, 768], [1180, 820], [1440, 900], [1920, 1080]];
const AXE_EN = new Set(["390/semana", "390/detalle", "390/tabla", "390/mis equipos", "390/detalle de mis equipos",
  "1440/semana", "1440/detalle", "1440/tabla", "1440/mis equipos", "1440/detalle de mis equipos", "390/equipo", "1440/equipo",
  "390/resultados", "1440/resultados"]);

// El servicio de avisos del navegador, de mentira: una suscripción con claves de verdad
// (el Worker comprueba que son un punto de la curva) y una dirección del servicio de
// mentira, y el permiso concedido al pedirlo.
function avisosDeMentira(api) {
  let permiso = "default", sub = null;
  const b64u = (b) => btoa(String.fromCharCode(...b)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  const nueva = async (clave) => {
    const par = await crypto.subtle.generateKey({ name: "ECDH", namedCurve: "P-256" }, true, ["deriveBits"]);
    const keys = { p256dh: b64u(new Uint8Array(await crypto.subtle.exportKey("raw", par.publicKey))),
      auth: b64u(crypto.getRandomValues(new Uint8Array(16))) };
    const endpoint = api + "/push/interfaz-" + keys.auth;
    return { endpoint, options: { applicationServerKey: clave.buffer }, toJSON: () => ({ endpoint, keys }),
      unsubscribe: async () => { sub = null; return true; } };
  };
  const pm = { getSubscription: async () => sub, subscribe: async (o) => (sub = await nueva(o.applicationServerKey)) };
  const reg = { pushManager: pm };
  Object.defineProperty(navigator, "serviceWorker", { value: { ready: Promise.resolve(reg),
    getRegistration: async () => reg, register: async () => reg } });
  Object.defineProperty(Notification, "permission", { get: () => permiso, configurable: true });
  Notification.requestPermission = async () => (permiso = "granted");
}

// Lo que se sale y lo que se pisa (se corre dentro de la página).
function revisar() {
  const fuera = [];
  for (const el of document.querySelectorAll("body *")) {
    if (!el.offsetParent && getComputedStyle(el).position !== "fixed") continue;
    const cs = getComputedStyle(el);
    if (cs.overflowX !== "visible" || cs.textOverflow === "ellipsis" || cs.display === "inline") continue;
    if (el.scrollWidth > el.clientWidth + 1 && el.clientWidth > 0 && el.textContent.trim()) {
      const r = el.getBoundingClientRect();
      if (r.width === 0 || r.bottom < 0 || r.top > innerHeight * 3) continue;
      fuera.push((typeof el.className === "string" && el.className ? "." + el.className.split(" ").join(".") : el.tagName)
        + " [" + el.textContent.trim().replace(/\s+/g, " ").slice(0, 40) + "] " + el.clientWidth + "<" + el.scrollWidth);
    }
  }
  const caja = (el) => {   // lo que pinta: la caja del elemento y las de sus hijos
    const rs = [el, ...el.querySelectorAll("*")].map((h) => h.getBoundingClientRect()).filter((r) => r.width > 0 && r.height > 0);
    return rs.length ? { l: Math.min(...rs.map((r) => r.left)), r: Math.max(...rs.map((r) => r.right)),
      t: Math.min(...rs.map((r) => r.top)), b: Math.max(...rs.map((r) => r.bottom)) } : null;
  };
  const pisadas = [];
  for (const fila of document.querySelectorAll(".fila, .prox, .claro, .res, .dia-celda, .liga-fila, .det-cab, .tabla-liga tr, .eq-cab, .eq-fz, .fiab-v")) {
    const hijos = [...fila.children].filter((h) => getComputedStyle(h).display !== "none" && getComputedStyle(h).visibility !== "hidden");
    const cajas = hijos.map(caja);
    for (let i = 0; i < hijos.length; i++) for (let j = i + 1; j < hijos.length; j++) {
      const a = cajas[i], c = cajas[j];
      if (!a || !c) continue;
      const x = Math.min(a.r, c.r) - Math.max(a.l, c.l), y = Math.min(a.b, c.b) - Math.max(a.t, c.t);
      if (x > 1 && y > 1) pisadas.push(fila.className + ": " + hijos[i].className + " / " + hijos[j].className + " (" + Math.round(x) + "px)");
    }
  }
  return { fuera: [...new Set(fuera)].slice(0, 15), pisadas: [...new Set(pisadas)].slice(0, 15) };
}

const navegador = await chromium.launch();
let fallos = 0;
const fallo = (txt) => { fallos++; console.log("  ✗ " + txt); };
const previasVistas = [];   // si algún detalle abierto enseñó la forma y el cara a cara
for (const [ancho, alto] of ANCHOS) {
  const ctx = await navegador.newContext({ viewport: { width: ancho, height: alto }, timezoneId: "America/Lima",
    serviceWorkers: "block", deviceScaleFactor: ancho < 500 ? 2 : 1, isMobile: ancho < 500, hasTouch: ancho < 500 });
  if (FUENTES) {
    await ctx.route("https://fonts.googleapis.com/**", (r) => r.fulfill({ contentType: "text/css",
      body: fs.readFileSync(path.join(FUENTES, "fuentes.css"), "utf8") }));
    await ctx.route("https://fonts.gstatic.com/**", (r) => {
      const f = mapa[r.request().url()];
      return f ? r.fulfill({ contentType: "font/woff2", body: fs.readFileSync(path.join(FUENTES, f)) }) : r.abort();
    });
  }
  await ctx.route("https://crests.football-data.org/**", (r) => r.abort());   // sin escudo: el monograma
  await ctx.route("**/api/resultados**", (r) => r.fulfill({ contentType: "application/json", body: JSON.stringify(HISTORIAL) }));
  await ctx.addInitScript((fav) => {   // también corre en about:blank, que no tiene localStorage
    if (location.protocol.startsWith("http")) localStorage.setItem("pronosticos.favoritos", JSON.stringify(fav));
    // sin ventana, Chromium da siempre los avisos por bloqueados ("denied"): aquí, sin
    // decidir, como para quien entra por primera vez
    Object.defineProperty(Notification, "permission", { get: () => "default", configurable: true });
  }, FAVORITOS);
  const p = await ctx.newPage();
  const errores = [];
  p.on("pageerror", (e) => errores.push(e.message));
  // los datos estructurados (application/ld+json) son datos: si la CSP los tomara por un guion en línea, lo diría aquí
  p.on("console", (m) => { if (m.type() === "error" && /inline script/i.test(m.text())) errores.push(m.text()); });
  for (const [nombre, hash, extra] of VISTAS) {
    await p.goto("about:blank");   // cada vista desde cero: cambiar solo el hash no recarga (la búsqueda seguiría puesta)
    await p.goto(W + "/" + hash);
    await p.waitForSelector(extra === "tabla" ? ".tabla-liga" : extra === "resultados" ? ".rs-dia .res" : ".fila", { timeout: 15000 });
    if (extra === "resultados") {
      // la semana entera: un día por bloque, todos sus partidos, y el resumen por liga
      const r = await p.evaluate(() => ({ dias: document.querySelectorAll(".rs-dia").length, filas: document.querySelectorAll(".rs-dia .res").length,
        ligas: document.querySelectorAll(".rs-ligas .sem-fila").length }));
      const dias = new Set(jugados.map((x) => x.fecha)).size, ligas = Object.keys(HISTORIAL.resumen.ligas).length;
      if (r.dias !== dias || r.filas !== jugados.length || r.ligas !== ligas) {
        fallo(`${ancho}px: el historial no trae sus ${dias} días, ${jugados.length} partidos y ${ligas} ligas (${JSON.stringify(r)})`);
      }
    }
    if (hash === "#/favoritos") await p.waitForSelector(".avisos-tarjeta", { timeout: 15000 });
    if (extra === "tabla") await p.waitForFunction(() => !document.querySelector(".tabla-sim"), null, { timeout: 30000 });
    if (extra === "equipo") {
      // su ficha entera: la fuerza (de /api/equipo) y la proyección ya simulada
      await p.waitForFunction(() => document.querySelector(".eq-fuerza") && document.querySelector(".eq-proy b"), null, { timeout: 30000 });
      const n = await p.locator(".eq-forma li").count();
      if (n !== FORMA) fallo(`${ancho}px: la página del equipo no trae su forma (${n} de ${FORMA})`);
    }
    await p.evaluate(() => document.fonts.ready);
    if (extra === "claros" || extra === "renidos") {
      const b = p.locator(`[data-orden="${extra}"]:visible`).first();
      if (await b.count()) await b.click(); else await p.evaluate((o) => { __web.G.orden = o; __web.render(); }, extra);
    }
    if (extra === "buscar") await p.evaluate(() => { __web.G.busqueda = "a"; __web.render(); });
    if (extra === "abrir" || extra === "abrir-fav") await p.locator(".partido:not(.pendiente) .fila").first().click();
    if (extra === "abrir" && !(await p.locator('.det-eq a.n[href^="#/equipo/"]').count())) {
      fallo(`${ancho}px: los nombres del detalle no enlazan con la página de su equipo`);
    }
    if (extra === "abrir") {
      // cómo gana: cuatro casillas, ninguna por encima del entero con que gana ese equipo
      const r = await p.evaluate(() => {
        const cas = [...document.querySelectorAll(".detalle .casillas.dos .cas b")].map((b) => Number(b.textContent));
        const ley = [...document.querySelectorAll(".detalle .rep-ley b")].slice(0, 3).map((b) => parseInt(b.textContent, 10));
        return { cas, ley };
      });
      if (r.cas.length !== 4 || r.cas[0] > r.ley[0] || r.cas[2] > r.ley[0] || r.cas[1] > r.ley[2] || r.cas[3] > r.ley[2]) {
        fallo(`${ancho}px: «Cómo gana» no trae sus cuatro casillas o pasa del 1X2 (${JSON.stringify(r)})`);
      }
    }
    if (extra === "abrir" || extra === "abrir-fav") {
      // la previa: "Forma en casa / fuera" y "Cara a cara" salen si /api/previa trae datos, y no si no
      const id = await p.locator('.fila[aria-expanded="true"]').first().getAttribute("data-id");
      const d = await p.evaluate(async (i) => (await fetch("/api/previa/" + i)).json(), id);
      const forma = d.forma_local.length + d.forma_visita.length, cara = d.cara_a_cara.length;
      const titulos = () => p.evaluate(() => [...document.querySelectorAll(".detalle .det-bloque h2")].map((h) => h.firstChild.textContent.trim()));
      if (forma) await p.locator(".detalle .eq-forma-fila").first().waitFor({ timeout: 15000 }).catch(() => {});
      else await p.waitForTimeout(500);
      const t = await titulos();
      if (t.includes("Forma en casa / fuera") !== !!forma || t.includes("Cara a cara") !== !!cara
        || (forma && (await p.locator(".detalle .eq-forma-fila .eq-forma li").count()) !== forma)
        || (cara && (await p.locator(".detalle .cc-lista li").count()) !== cara)) {
        fallo(`${ancho}px: la previa del partido ${id} no sale como sus datos (${JSON.stringify({ forma, cara, t })})`);
      }
      previasVistas.push(!!forma, !!cara);
    }
    if (extra === "abrir-fav" && !(await p.locator(".det-avisos [data-avisos=activar]").count())) {
      fallo(`${ancho}px: el detalle de un partido de Mis equipos no propone los avisos`);
    }
    if (nombre === "mis equipos" && ancho === 1440) {
      // activar y quitar, contra el Worker de verdad
      await p.evaluate(avisosDeMentira, API);
      const tarjeta = p.locator(".avisos-tarjeta");
      await tarjeta.locator("[data-avisos=activar]").click();
      await tarjeta.locator("h2", { hasText: "Avisos activados en este aparato" }).waitFor({ timeout: 15000 });
      await tarjeta.locator("[data-avisos=desactivar]").click();
      await tarjeta.locator("[data-avisos=activar]").waitFor({ timeout: 15000 });
      // el calendario: se crea contra el Worker y da los enlaces para suscribirse
      await p.locator("[data-calendario=crear]").click();
      const google = p.locator('#calendario a[href^="https://calendar.google.com/calendar/render?cid=webcal%3A%2F%2F"]');
      await google.waitFor({ timeout: 15000 });
      const webcal = await p.locator('#calendario a[href^="webcal://"]').getAttribute("href");
      const ics = await fetch(webcal.replace(/^webcal:/, "http:"));
      if (ics.status !== 200 || !(await ics.text()).startsWith("BEGIN:VCALENDAR")) fallo(`${ancho}px: el calendario creado no se sirve`);
      // y se quita: la tarjeta vuelve a ofrecerlo y su dirección deja de funcionar
      await p.locator("[data-calendario=quitar]").click();
      await p.locator("[data-calendario=crear]").waitFor({ timeout: 15000 });
      if ((await fetch(webcal.replace(/^webcal:/, "http:"))).status !== 404) fallo(`${ancho}px: el calendario quitado se sigue sirviendo`);
    }
    if (extra === "abrir" && (ancho === 390 || ancho === 1440)) {
      // la imagen para historias: lo que llegaría al menú de compartir del sistema
      await p.evaluate(() => {
        navigator.canShare = () => true;
        navigator.share = async ({ files }) => {
          const b = await createImageBitmap(files[0]);
          window.__imagen = { tipo: files[0].type, nombre: files[0].name, bytes: files[0].size, w: b.width, h: b.height };
        };
      });
      await p.locator("[data-imagen]").first().click();
      await p.waitForFunction(() => window.__imagen, null, { timeout: 15000 });
      const im = await p.evaluate(() => window.__imagen);
      if (im.tipo !== "image/png" || im.w !== 1080 || im.h !== 1920 || im.bytes < 30000 || !/^pronostico-[a-z0-9-]+\.png$/.test(im.nombre)) {
        fallo(`${ancho}px: la imagen para historias no es la esperada: ${JSON.stringify(im)}`);
      }
    }
    await p.waitForTimeout(200);
    const r = await p.evaluate(revisar);
    for (const x of r.fuera) fallo(`${ancho}px, ${nombre}: se sale ${x}`);
    for (const x of r.pisadas) fallo(`${ancho}px, ${nombre}: se pisan ${x}`);
    if (AXE_EN.has(`${ancho}/${nombre}`)) {
      await p.evaluate(AXE);   // por evaluate: la CSP de la web no deja un <script> en línea
      const v = await p.evaluate(async () => (await axe.run(document, { resultTypes: ["violations"] })).violations
        .map((x) => `${x.impact} ${x.id} (${x.nodes.length}): ${x.nodes[0].target.join(" ")}`));
      for (const x of v) fallo(`${ancho}px, ${nombre}: accesibilidad ${x}`);
    }
  }
  // Fiabilidad medida, En vivo, con tres versiones del modelo. El registro es de mentira:
  // aquí ningún partido termina (nadie llama a /__jugar), así que sale vacío. Las ligas,
  // de la validación, que tiene la misma forma.
  const val = await (await fetch(W + "/api/validacion")).json();
  const versiones = [[4, "2026-10-25", 12, -3.4, 50], [3, "2026-10-23", 79, 8.1, 55.6], [2, "2026-10-18", 1, 10.2, 57.4]]
    .map(([version, desde_fecha, partidos, skill_score, acierto]) => ({ version, desde_fecha, partidos, skill_score, acierto,
      mercados: { mas_25: { skill_score: 1.2, acierto: 54.1 }, ambos: { skill_score: -0.4, acierto: 51 } } }));
  const falso = { ...val, estado: "listo", plataforma: "cloudflare", partidos: 92, desde_fecha: "2026-10-18", ultimos: [],
    semana: [], version_actual: 4, versiones };
  await p.route("**/api/registro", (r) => r.fulfill({ contentType: "application/json", body: JSON.stringify(falso) }));
  await p.goto("about:blank");
  await p.goto(W + "/#/semana");
  await p.waitForSelector(".fila", { timeout: 15000 });
  await p.waitForFunction(() => __web.G.registro && (__web.G.registro.versiones || []).length === 3, null, { timeout: 15000 });
  await p.evaluate(() => { __web.G.fuenteFiab = "registro"; __web.render(); });
  const lig = p.locator('.pestanas button[data-p="ligas"]');
  if (await lig.isVisible()) await lig.click();
  await p.evaluate(() => document.fonts.ready);
  const filas = await p.locator(".m-fiab .fiab-versiones .fiab-v").allInnerTexts();
  if (filas.length !== 3 || !/Modelo 4 \(el de ahora\)/.test(filas[0]) || !/desde el 18 oct · 1 partido\b/.test(filas[2])
      || !/-3\.4/.test(filas[0])) {
    fallo(`${ancho}px: Fiabilidad medida, En vivo, no trae sus versiones del modelo: ${JSON.stringify(filas)}`);
  }
  const rf = await p.evaluate(revisar);
  for (const x of rf.fuera) fallo(`${ancho}px, versiones del modelo: se sale ${x}`);
  for (const x of rf.pisadas) fallo(`${ancho}px, versiones del modelo: se pisan ${x}`);
  if (ancho === 390 || ancho === 1440) {
    await p.evaluate(AXE);
    const v = await p.evaluate(async () => (await axe.run(document.querySelector(".m-fiab"), { resultTypes: ["violations"] })).violations
      .map((x) => `${x.impact} ${x.id} (${x.nodes.length}): ${x.nodes[0].target.join(" ")}`));
    for (const x of v) fallo(`${ancho}px, versiones del modelo: accesibilidad ${x}`);
    // una casilla en cada tramo de la rampa: que el contraste de su texto no dependa de
    // qué probabilidades traen los datos del día (el 27 oct, una doble oportunidad de 40 y
    // pico no llegaba al 4.5:1 con la etiqueta y la cuota a 0.8 de opacidad)
    const t = await p.evaluate(async () => {
      const caja = document.createElement("div");
      caja.className = "casillas";
      caja.id = "prueba-tramos";
      caja.innerHTML = [5, 25, 35, 45, 55, 65, 75, 85].map((x) => '<span class="cas" role="group" aria-label="Prueba ' + x
        + '" style="' + __web.estiloTramo(x) + '"><small>1X</small><b>' + x + '</b><span class="que">Local o empate</span><span>'
        + __web.htmlCuota(x) + '</span></span>').join("");
      document.querySelector(".m-fiab").prepend(caja);
      const r = (await axe.run("#prueba-tramos", { runOnly: ["color-contrast"], resultTypes: ["violations"] })).violations
        .flatMap((x) => x.nodes.map((n) => n.target.join(" ") + ": " + (n.any[0] || {}).message));
      caja.remove();
      return r;
    });
    for (const x of t) fallo(`${ancho}px, casillas de la rampa: contraste ${x}`);
  }
  await p.unroute("**/api/registro");

  // la porra, con una cuenta de mentira: el bloque "Tu pronóstico" del detalle (elegir se ve
  // en el acto) y la vista Tu porra, con un partido ya jugado
  if (ancho === 390 || ancho === 1440) {
    // antes, sin cuenta: la porra se ve igual (la fila de Ligas, el botón de la tira del móvil y
    // el tablero de Panorama, que lleva a #/porra)
    await p.goto(W + "/#/semana");
    await p.waitForSelector(".m-porra a[href='#/porra']", { state: "attached", timeout: 15000 })   // en el móvil, en la pestaña Panorama.catch(() => fallo(`${ancho}px: sin cuenta, no sale el tablero La porra`));
    const sinC = await p.evaluate(() => ({ fila: document.querySelector('.m-ligas [data-hash="#/porra"] .nom')?.textContent || "",
      chip: document.querySelector('.tira-ligas [data-hash="#/porra"]')?.textContent || "" }));
    if (sinC.fila !== "La porra" || !sinC.chip.includes("La porra")) fallo(`${ancho}px: sin cuenta, la porra no sale en Ligas (${JSON.stringify(sinC)})`);
    const jugado = { ...jugados[0], signo: "2" };
    let elegido = null;
    await p.route("**/api/cuenta", (r) => r.fulfill({ contentType: "application/json", body: JSON.stringify({ disponible: true,
      cuenta: { id: "K7P4-QX2M", usuario: "prueba", correo: null, creada: "2026-10-24T00:00:00.000Z", equipos: [] } }) }));
    await p.route("**/api/cuenta/porra", (r) => {
      if (r.request().method() === "POST") { elegido = JSON.parse(r.request().postData()); return r.fulfill({ contentType: "application/json", body: JSON.stringify({ ok: true, ...elegido }) }); }
      return r.fulfill({ contentType: "application/json", body: JSON.stringify({ estado: "listo", elegidos: {},
        resumen: { jugados: 1, aciertos: 1, web: 0 }, ultimos: [jugado], apodo: "Yo Mismo" }) });
    });
    // la clasificación, con su fila marcada; y el apodo, que se cambia
    let apodoMandado = null;
    await p.route("**/api/porra/clasificacion**", (r) => r.fulfill({ contentType: "application/json", body: JSON.stringify({
      estado: "listo", periodo: "semana", desde: "2026-11-02", hasta: "2026-11-08", mas: false,
      filas: [{ puesto: 1, apodo: "Gol de Media Cancha1", jugados: 14, aciertos: 9, web: 8 },
              { puesto: 2, apodo: "Yo Mismo", jugados: 12, aciertos: 7, web: 7 },
              { puesto: 2, apodo: "Otro", jugados: 12, aciertos: 7, web: 6 }] }) }));
    await p.route("**/api/cuenta/apodo", (r) => { apodoMandado = JSON.parse(r.request().postData()).apodo;
      if (apodoMandado === "Otro") return r.fulfill({ status: 409, contentType: "application/json", body: JSON.stringify({ error: "Ese apodo ya lo usa otra persona: elige otro." }) });
      return r.fulfill({ contentType: "application/json", body: JSON.stringify({ ok: true, apodo: apodoMandado.trim() }) }); });
    await p.goto(W + "/#/dia/" + conPartidos[1].fecha);
    await p.evaluate(() => localStorage.setItem("pronosticos.sesion", "1"));   // como si este navegador hubiera entrado
    await p.reload();
    await p.waitForSelector(".fila", { timeout: 15000 });
    await p.waitForFunction(() => __web.cuenta && __web.G.porra.resumen, null, { timeout: 15000 });
    await p.locator(".partido:not(.pendiente) .fila").first().click();
    await p.locator('.det-porra [data-signo="X"]').click();
    await p.waitForFunction(() => document.querySelector('.det-porra [data-signo="X"][aria-pressed="true"]'), null, { timeout: 5000 });
    const cortados = await p.evaluate(() => [...document.querySelectorAll(".porra-botones .accion span")]
      .filter((s) => s.scrollWidth > s.clientWidth + 1).map((s) => s.textContent));
    if (cortados.length) fallo(`${ancho}px: los botones de la porra cortan ${cortados.join(", ")}`);
    if (!elegido || elegido.signo !== "X") fallo(`${ancho}px: elegir en la porra no llega al servidor (${JSON.stringify(elegido)})`);
    for (const [nombre, hash] of [["detalle con porra", null], ["tu porra", "#/porra"]]) {
      if (hash) { await p.evaluate((h) => { location.hash = h; }, hash); await p.waitForSelector(".porra-tarjeta, #vista .res", { timeout: 15000 }); }
      await p.evaluate(() => document.fonts.ready);
      const r = await p.evaluate(revisar);
      for (const x of r.fuera) fallo(`${ancho}px, ${nombre}: se sale ${x}`);
      for (const x of r.pisadas) fallo(`${ancho}px, ${nombre}: se pisan ${x}`);
      await p.evaluate(AXE);
      const v = await p.evaluate(async () => (await axe.run(document, { resultTypes: ["violations"] })).violations
        .map((x) => `${x.impact} ${x.id} (${x.nodes.length}): ${x.nodes[0].target.join(" ")}`));
      for (const x of v) fallo(`${ancho}px, ${nombre}: accesibilidad ${x}`);
    }
    if (!(await p.textContent("#vista")).includes("Acertaste 1 de 1; la web, en esos mismos, 0.")) fallo(`${ancho}px: Tu porra no trae lo sumado`);
    // Compartir: el enlace a /porra con lo sumado (sin menú del sistema, al portapapeles o en el aviso)
    await p.click("#vista [data-compartir-porra]");
    await p.waitForFunction(() => /\/porra/.test(document.querySelector("#aviso-flotante")?.textContent || "") || /Copiado/.test(document.querySelector("#aviso-flotante")?.textContent || ""),
      null, { timeout: 5000 }).catch(() => fallo(`${ancho}px: Compartir de Tu porra no hace nada`));
    // lo elegido, con su recuadro en la fila; los jugados, con su propia cabecera y lo de cada uno en
    // su línea; y sin la cabecera de columnas de la tabla, que aquí no va con nada
    const vp = await p.evaluate((id) => ({
      mia: [...document.querySelectorAll(`#vista .fila[data-id="${id}"] .c-p.mia`)].map((c) => c.classList.contains("c-x")),
      etiqueta: document.querySelector(`#vista .fila[data-id="${id}"]`)?.getAttribute("aria-label") || "",
      grupos: [...document.querySelectorAll("#vista .grupo .txt")].map((g) => g.textContent),
      lineas: [...document.querySelectorAll("#vista .porra-jugados .res .contra")].map((c) => c.textContent),
      cab: getComputedStyle(document.querySelector(".cab-tabla")).display,
    }), elegido.id);
    if (vp.mia.length !== 1 || !vp.mia[0] || !vp.etiqueta.includes("elegiste X")) fallo(`${ancho}px: Tu porra no marca lo elegido (${JSON.stringify(vp)})`);
    if (vp.grupos.join("|") !== "Por jugar|Ya jugados") fallo(`${ancho}px: Tu porra, cabeceras ${vp.grupos.join("|")}`);
    const probs = [jugado.prob_local, jugado.prob_empate, jugado.prob_visita];
    const web = "1X2"[probs.indexOf(Math.max(...probs))], paso = jugado.gl > jugado.gv ? "1" : jugado.gl === jugado.gv ? "X" : "2";
    if (vp.lineas.join("|") !== `Tú, 2: ${paso === "2" ? "acertaste" : "fallaste"}|La web, ${web}: ${web === paso ? "acertó" : "falló"}`)
      fallo(`${ancho}px: Tu porra, los jugados dicen ${vp.lineas.join("|")}`);
    if (vp.cab !== "none") fallo(`${ancho}px: Tu porra lleva la cabecera de la tabla`);
    const cl = await p.evaluate(() => ({
      filas: [...document.querySelectorAll("#vista .clasif tbody tr")].map((f) => f.textContent.replace(/\s+/g, " ").trim()),
      mia: document.querySelector("#vista .clasif tr.mia")?.textContent || "",
      form: document.querySelector("#vista form.apodo .campo span")?.textContent || "",
    }));
    if (cl.filas.length !== 3 || !cl.mia.includes("Yo Mismo (tú)") || !cl.form.includes("Sales como «Yo Mismo»"))
      fallo(`${ancho}px: la clasificación (${JSON.stringify(cl)})`);
    await p.fill("#vista form.apodo input", "Nuevo Apodo");
    await p.click("#vista form.apodo button[type=submit]");
    await p.waitForFunction(() => document.querySelector("#vista form.apodo .campo span")?.textContent.includes("«Nuevo Apodo»"), null, { timeout: 5000 })
      .catch(() => fallo(`${ancho}px: cambiar el apodo no se ve`));
    if (apodoMandado !== "Nuevo Apodo") fallo(`${ancho}px: el apodo no llega al servidor (${apodoMandado})`);
    // uno repetido: el error, y lo escrito se queda en el campo para corregirlo
    await p.fill("#vista form.apodo input", "Otro");
    await p.click("#vista form.apodo button[type=submit]");
    await p.waitForSelector("#vista form.apodo .error", { timeout: 5000 }).catch(() => fallo(`${ancho}px: el apodo repetido no da error`));
    const queda = await p.inputValue("#vista form.apodo input");
    if (queda !== "Otro") fallo(`${ancho}px: tras el error, el campo del apodo dice «${queda}»`);
    // el apodo entero, sin cortar
    const apodoCortado = await p.evaluate(() => [...document.querySelectorAll("#vista .clasif th.eq")].some((t) => t.scrollWidth > t.clientWidth + 1));
    if (apodoCortado) fallo(`${ancho}px: la clasificación corta un apodo`);
    await p.unroute("**/api/porra/clasificacion**");
    await p.unroute("**/api/cuenta/apodo");
    await p.unroute("**/api/cuenta");
    await p.unroute("**/api/cuenta/porra");
    await p.evaluate(() => localStorage.setItem("pronosticos.sesion", "0"));
  }

  // el texto ya escrito (sin app.js, como lo lee quien no ejecuta JavaScript) de la portada, de
  // un partido, de un equipo y de una liga; y con JavaScript, que la web lo cambia por lo suyo
  const PARTIDO = conPartidos[1].partidos.find((x) => !x.pendiente) || conPartidos[1].partidos[0];
  await p.route("**/app.js", (r) => r.abort());
  for (const ruta of ["/", `/partido/${PARTIDO.id}`, `/equipo/${EQUIPO}`, "/liga/PD"]) {
    await p.goto(W + ruta);
    await p.waitForSelector(".escrito");
    await p.evaluate(() => document.fonts.ready);
    const r = await p.evaluate(revisar);
    for (const x of r.fuera) fallo(`${ancho}px, ${ruta} sin JavaScript: se sale ${x}`);
    if (await p.evaluate(() => document.documentElement.scrollWidth > innerWidth)) fallo(`${ancho}px, ${ruta} sin JavaScript: la página se sale de ancho`);
    if (ancho === 390 || ancho === 1440) {
      await p.evaluate(AXE);
      const v = await p.evaluate(async () => (await axe.run(document, { resultTypes: ["violations"] })).violations
        .map((x) => `${x.impact} ${x.id} (${x.nodes.length}): ${x.nodes[0].target.join(" ")}`));
      for (const x of v) fallo(`${ancho}px, ${ruta} sin JavaScript: accesibilidad ${x}`);
    }
  }
  await p.unroute("**/app.js");
  await p.goto(W + "/liga/PD");
  await p.waitForFunction(() => !document.querySelector(".escrito") && document.querySelector("#vista .fila, #vista .vacio"));
  const dir = await p.evaluate(() => location.pathname + location.hash);
  if (dir !== "/#/liga/PD") fallo(`${ancho}px, /liga/PD no pasa a #/liga/PD (${dir})`);
  if (!(await p.textContent("#titulo-vista")).includes("La Liga")) fallo(`${ancho}px, /liga/PD no pinta la liga`);

  // la política de privacidad: una página aparte, sin JavaScript, enlazada desde la web
  await p.goto(W + "/privacidad");
  await p.waitForSelector("h1");
  await p.evaluate(() => document.fonts.ready);
  const r = await p.evaluate(revisar);
  for (const x of r.fuera) fallo(`${ancho}px, privacidad: se sale ${x}`);
  if (await p.evaluate(() => document.documentElement.scrollWidth > innerWidth)) fallo(`${ancho}px, privacidad: la página se sale de ancho`);
  if (ancho === 390 || ancho === 1440) {
    await p.evaluate(AXE);
    const v = await p.evaluate(async () => (await axe.run(document, { resultTypes: ["violations"] })).violations
      .map((x) => `${x.impact} ${x.id} (${x.nodes.length}): ${x.nodes[0].target.join(" ")}`));
    for (const x of v) fallo(`${ancho}px, privacidad: accesibilidad ${x}`);
  }
  for (const e of errores) fallo(`${ancho}px: error de JavaScript: ${e}`);
  await ctx.close();
}
if (!previasVistas.includes(true)) fallo("ningún detalle abierto enseñó la previa (forma ni cara a cara)");
// el panel de visitas (/visitas): pide el secreto en un campo y trae el panel con fetch,
// con el secreto en la cabecera Authorization; no lo guarda en ningún sitio
const SECRETO = process.argv[4];
for (const [ancho, alto] of [[390, 844], [1440, 900]]) {
  // una IP por ancho: el freno del secreto (5 por minuto e IP) se prueba en secreto.py
  const ctx = await navegador.newContext({ viewport: { width: ancho, height: alto }, serviceWorkers: "block",
    extraHTTPHeaders: { "CF-Connecting-IP": `10.77.0.${ancho % 250}` } });
  const p = await ctx.newPage();
  const errores = [];
  p.on("pageerror", (e) => errores.push(e.message));
  p.on("console", (m) => { if (m.type() === "error") errores.push(m.text()); });
  let cabecera = null;
  p.on("request", (r) => { if (r.url().endsWith("/visitas") && r.method() === "GET" && r.resourceType() === "fetch") cabecera = r.headers()["authorization"]; });
  await p.goto(W + "/visitas");
  await p.waitForSelector("#secreto");
  if ((await p.evaluate(() => document.activeElement && document.activeElement.id)) !== "secreto") fallo(`${ancho}px, /visitas: el campo no tiene el foco`);
  await p.evaluate(AXE);
  const v = await p.evaluate(async () => (await axe.run(document, { resultTypes: ["violations"] })).violations
    .map((x) => `${x.impact} ${x.id} (${x.nodes.length}): ${x.nodes[0].target.join(" ")}`));
  for (const x of v) fallo(`${ancho}px, /visitas (el campo): accesibilidad ${x}`);
  await p.fill("#secreto", "x".repeat(40));
  await p.click("#entrada button");
  await p.waitForFunction(() => document.getElementById("error").textContent.length > 0);
  if (!(await p.textContent("#error")).includes("no es el secreto")) fallo(`${ancho}px, /visitas: un secreto malo no lo dice`);
  await p.fill("#secreto", SECRETO);
  await p.press("#secreto", "Enter");
  await p.waitForSelector("text=Partidos más abiertos");
  if (cabecera !== "Bearer " + SECRETO) fallo(`${ancho}px, /visitas: el secreto no viajó en la cabecera Authorization (${cabecera})`);
  if (p.url() !== W + "/visitas") fallo(`${ancho}px, /visitas: la dirección cambió (${p.url()})`);
  const guardado = await p.evaluate(() => [localStorage.length, sessionStorage.length, document.cookie]);
  if (guardado[0] || guardado[1] || guardado[2]) fallo(`${ancho}px, /visitas: se guardó algo en el navegador (${guardado})`);
  if ((await ctx.cookies()).length) fallo(`${ancho}px, /visitas: quedó una cookie`);
  if (await p.evaluate(() => document.documentElement.scrollWidth > innerWidth)) fallo(`${ancho}px, /visitas: el panel se sale de ancho`);
  if (!(await p.evaluate(() => getComputedStyle(document.querySelector(".cifra")).borderRadius === "14px"))) fallo(`${ancho}px, /visitas: el panel sale sin sus estilos`);
  // 403 del secreto malo: el navegador lo apunta en la consola, no es un fallo de la página
  for (const e of errores.filter((e) => !/status of 403/.test(e))) fallo(`${ancho}px, /visitas: error ${e}`);
  await ctx.close();
}
await navegador.close();

console.log(`interfaz: ${VISTAS.length} vistas, el texto sin JavaScript de 4 páginas y la privacidad × ${ANCHOS.length} anchos,`
  + ` el panel de visitas en 2, axe en ${AXE_EN.size + 12}: ${fallos ? fallos + " fallos" : "todo bien"}`);
process.exit(fallos ? 1 : 0);
