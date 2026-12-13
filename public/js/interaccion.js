import { CLAVE_FAVORITOS, G, MAX_FAVORITOS, abiertos, escudosRotos, favoritos, guardarFavoritos, leerFavoritos, ligaDe, tramo } from "./base.js";
import { $, app, fechasEl, inputBuscar, mqEscritorio, paneLigas, proximosEl, tip, vista } from "./dom.js";
import { NOMBRES_DIA, PREFIJOS, aplanar, cortoDe, f2, fechaCorta, normalizar } from "./utilidades.js";
import { conGoles, reparto } from "./probabilidades.js";
import { veredictoTexto } from "./fila.js";
import { irA } from "./rutas.js";
import { compartirEquipo } from "./equipo.js";
import { compartirPorra, elegirPorra, guardarApodo } from "./porra.js";
import { render } from "./render.js";
import { contar } from "./visitas.js";
import { abrirCuenta, avisoCuenta, cuenta, encolar } from "./cuenta.js";
import { accionAvisos } from "./avisos.js";
import { accionCalendario } from "./calendario.js";

// ==========================================
// INTERACCIÓN
// ==========================================
function ponerPestana(p) {
  app.dataset.pestana = p;
  document.querySelectorAll(".pestanas button").forEach(b => b.setAttribute("aria-current", String(b.dataset.p === p)));
}

function limpiarBusqueda() { G.busqueda = ""; inputBuscar.value = ""; }

// Un aviso que se va solo (enlace copiado, partido que ya no está).
const avisoEl = $("aviso-flotante");
let quitarAviso = null;
export function avisar(texto) {
  avisoEl.textContent = texto;
  avisoEl.hidden = false;
  clearTimeout(quitarAviso);
  quitarAviso = setTimeout(() => { avisoEl.hidden = true; }, 4500);
}

function alternarFavorito(nombre, boton) {
  if (favoritos.has(nombre)) favoritos.delete(nombre);
  else if (favoritos.size < MAX_FAVORITOS) { favoritos.add(nombre); contar({ t: "favorito" }); avisoCuenta(); }
  else { avisar("Ya sigues a " + MAX_FAVORITOS + " equipos: quita alguno antes."); return; }
  guardarFavoritos();
  if (cuenta) encolar(nombre, favoritos.has(nombre));
  G.versionFav++;
  paneLigas.dataset.huella = "";
  const bloque = boton.closest(".partido");
  const antes = boton.getBoundingClientRect().top;
  render();
  // el partido puede cambiar de grupo (Mis equipos va primero): el botón se queda
  // donde estaba en la pantalla, y con el foco
  const nuevo = bloque && bloque.isConnected
    && [...bloque.querySelectorAll("[data-seguir]")].find(b => b.dataset.seguir === nombre);
  if (!nuevo) return;
  const dy = nuevo.getBoundingClientRect().top - antes;
  const caja = contenedorDeScroll(nuevo);
  if (caja) caja.scrollTop += dy; else window.scrollBy(0, dy);
  nuevo.focus({ preventScroll: true });
}

// La caja que se desplaza con el elemento dentro (la tabla en escritorio), o null si es la página.
function contenedorDeScroll(el) {
  for (let n = el.parentElement; n && n !== document.body; n = n.parentElement) {
    const o = getComputedStyle(n).overflowY;
    if ((o === "auto" || o === "scroll") && n.scrollHeight > n.clientHeight) return n;
  }
  return null;
}

// En el móvil, el menú de compartir del sistema (WhatsApp, Telegram...); si no
// lo hay, el enlace al portapapeles. La tarjeta con los números la pone el
// Worker en /partido/123.
async function compartir(id) {
  const p = G.datos && aplanar(G.datos.dias).find(x => String(x.id) === String(id));
  if (!p) return;
  const url = location.origin + "/partido/" + p.id;
  const r = reparto(p);
  const titulo = cortoDe(p, "local") + " – " + cortoDe(p, "visita");
  // como la tarjeta (compartir.js): el mensaje se lee otro día y quizá en otro país,
  // así que la fecha va escrita y la hora con su zona, no "Mañana 14:00"
  const dia = NOMBRES_DIA[new Date(p.fecha + "T00:00:00Z").getUTCDay()].slice(0, 3).toLowerCase();
  const texto = titulo + ". " + p.liga + " · " + dia + " " + fechaCorta(p.fecha) + ", " + p.hora + " (hora de Lima). "
    + cortoDe(p, "local") + " " + r.l + " % · empate " + r.x + " % · " + cortoDe(p, "visita") + " " + r.v + " %.";
  contar({ t: "compartir", id: Number(p.id) });
  if (navigator.share) {
    try { await navigator.share({ title: titulo, text: texto, url: url }); return; }
    catch (e) { if (e && e.name === "AbortError") return; }
  }
  try { await navigator.clipboard.writeText(url); avisar("Enlace copiado: pégalo en WhatsApp o donde quieras."); }
  catch (e) { avisar("Copia este enlace: " + url); }
}

// La imagen del pronóstico para historias (public/imagen.js, que se carga solo al
// pulsar): con el menú del sistema si deja compartir archivos (Android, iPhone) y
// si no, se descarga. Mismos enteros, tonos y frase que el detalle.
const valorCss = (v, porDefecto) => {
  const m = /^var\((--[\w-]+)\)$/.exec(v || "");
  const r = m ? getComputedStyle(document.documentElement).getPropertyValue(m[1]).trim() : v;
  return /^#[0-9a-f]{3,8}$/i.test(r || "") ? r : porDefecto;
};
const sinTildes = (s) => normalizar(s).replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 30);
async function imagenPartido(id, boton) {
  const p = G.datos && aplanar(G.datos.dias).find(x => String(x.id) === String(id));
  if (!p || p.pendiente) return;
  boton.disabled = true;
  avisar("Preparando la imagen…");
  try {
    const { dibujarImagen } = await import("/imagen.js");
    const r = reparto(p), v = veredictoTexto(p), L = ligaDe(p.liga_codigo);
    const dia = NOMBRES_DIA[new Date(p.fecha + "T00:00:00Z").getUTCDay()].slice(0, 3).toLowerCase();
    const parte = (valor, nombre) => { const t = tramo(valor); return { v: valor, nombre, bg: t.bg, fg: valorCss(t.fg, "#0a120e") }; };
    const marcador = (p.marcadores || [])[0];
    const extras = conGoles(p)
      ? [["Más de 2.5 goles", Math.round(p.prob_mas_25) + " %"], ["Ambos marcan", Math.round(p.prob_ambos) + " %"]]
        .concat(marcador ? [["Marcador", marcador[0] + "–" + marcador[1]]] : [])
      : [["Goles esperados", f2(p.xg_local) + "–" + f2(p.xg_visita)]];
    const blob = await dibujarImagen({
      liga: p.liga, sigla: L.sigla, tono: L.tono === "none" ? "none" : valorCss(L.tono, "#87968c"), tinta: valorCss(L.tinta, "#0a120e"),
      cuando: dia + " " + fechaCorta(p.fecha) + " · " + p.hora + ", hora de Lima",
      local: cortoDe(p, "local"), visita: cortoDe(p, "visita"),
      iniLocal: cortoDe(p, "local").replace(PREFIJOS, "").charAt(0).toUpperCase(),
      iniVisita: cortoDe(p, "visita").replace(PREFIJOS, "").charAt(0).toUpperCase(),
      escudoLocal: p.local_escudo, escudoVisita: p.visita_escudo,
      veredicto: v.titulo, frase: v.frase,
      reparto: [parte(r.l, cortoDe(p, "local")), parte(r.x, "Empate"), parte(r.v, cortoDe(p, "visita"))],
      extras, web: location.host,
    });
    const nombre = "pronostico-" + sinTildes(cortoDe(p, "local")) + "-" + sinTildes(cortoDe(p, "visita")) + ".png";
    const archivo = new File([blob], nombre, { type: "image/png" });
    contar({ t: "imagen", id: Number(p.id) });
    if (navigator.canShare && navigator.canShare({ files: [archivo] })) {
      try { await navigator.share({ files: [archivo], title: cortoDe(p, "local") + " – " + cortoDe(p, "visita") }); avisoEl.hidden = true; return; }
      catch (e) { if (e && e.name === "AbortError") { avisoEl.hidden = true; return; } }
    }
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url; a.download = nombre;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
    avisar("Imagen descargada: súbela a tus historias.");
  } catch (e) {
    avisar("No se pudo hacer la imagen.");
  } finally {
    boton.disabled = false;
  }
}

// El partido de un enlace /partido/123, cuando ya hay datos.
export function abrirEnlazado() {
  const id = Number(G.partidoEnlazado);
  G.partidoEnlazado = null;
  const p = aplanar(G.datos.dias).find(x => Number(x.id) === id);
  history.replaceState(null, "", "/" + (p ? "#/dia/" + p.fecha : "#/"));
  if (p) { ponerPestana("partidos"); abrirPartido(p.fecha, p.id); return; }
  render();
  avisar("Ese partido ya empezó o ya no está entre los de esta semana.");
}

function abrirPartido(fecha, id) {
  limpiarBusqueda();
  if (!abiertos.has(String(id))) contar({ t: "partido", id: Number(id) });
  abiertos.add(String(id));
  ponerPestana("partidos");
  irA("#/dia/" + fecha);
  const el = document.getElementById("p-" + id);
  if (el) { el.scrollIntoView({ block: "center" }); const b = el.querySelector(".fila"); if (b) b.focus({ preventScroll: true }); }
}

// Tooltip: uno solo, que sigue al foco o al ratón. Lo mismo está siempre en la tabla
// o en la etiqueta accesible: el tooltip ayuda, no esconde nada.
function mostrarTip(el) {
  const txt = el.getAttribute("data-tip");
  if (!txt) return;
  tip.textContent = txt;
  tip.hidden = false;
  const r = el.getBoundingClientRect();
  const w = tip.offsetWidth, h = tip.offsetHeight;
  let x = r.left + r.width / 2 - w / 2;
  x = Math.max(8, Math.min(x, window.innerWidth - w - 8));
  let y = r.top - h - 8;
  if (y < 8) y = r.bottom + 8;
  tip.style.left = x + "px";
  tip.style.top = y + "px";
}
function ocultarTip() { tip.hidden = true; }

// La rueda del ratón mueve en horizontal la tira de días y la de próximos: en
// escritorio no siempre caben todos y, sin barra, no había forma de llegar al último.
function ruedaHorizontal(el) {
  el.addEventListener("wheel", (e) => {
    if (Math.abs(e.deltaY) <= Math.abs(e.deltaX) || el.scrollWidth <= el.clientWidth) return;
    const antes = el.scrollLeft;
    el.scrollLeft += e.deltaY;
    if (el.scrollLeft !== antes) e.preventDefault();   // en el borde, la página sigue con su scroll
  }, { passive: false });
}

// Lo que en el app.js de antes corría al cargarlo (escuchas y arranques): lo llama
// app.js en el mismo orden de siempre, con todos los módulos ya cargados.
export function iniciarInteraccion() {

  // Las estrellas que cambió otra pestaña: esta las toma, para no borrarlas al guardar
  // las suyas.
  window.addEventListener("storage", (e) => {
    if (e.key !== CLAVE_FAVORITOS && e.key !== null) return;
    favoritos.clear();
    leerFavoritos().forEach(n => favoritos.add(n));
    G.versionFav++;
    paneLigas.dataset.huella = "";
    if (G.datos) render();
  });

  // Delegación: un solo listener que sobrevive a cualquier repintado.
  // El formulario del apodo de la porra (Tu porra): el único de la vista central.
  vista.addEventListener("submit", (e) => {
    const f = e.target.closest("form[data-apodo]");
    if (!f) return;
    e.preventDefault();
    guardarApodo(f.elements.apodo.value);
  });

  document.addEventListener("click", (e) => {
    const t = e.target;
    const pest = t.closest(".pestanas button");
    if (pest) {
      if (app.dataset.pestana !== pest.dataset.p) contar({ t: "pestana", p: pest.dataset.p });
      ponerPestana(pest.dataset.p); window.scrollTo(0, 0); return;
    }
    const seguir = t.closest("[data-seguir]");
    if (seguir) { alternarFavorito(seguir.dataset.seguir, seguir); return; }
    const comp = t.closest("[data-compartir]");
    if (comp) { compartir(comp.dataset.compartir); return; }
    if (t.closest("[data-compartir-porra]")) { compartirPorra(); return; }
    const compEq = t.closest("[data-compartir-equipo]");
    if (compEq) { compartirEquipo(compEq.dataset.compartirEquipo); return; }
    const img = t.closest("[data-imagen]");
    if (img) { imagenPartido(img.dataset.imagen, img); return; }
    const av = t.closest("[data-avisos]");
    if (av) { accionAvisos(av.dataset.avisos); return; }
    const qu = t.closest("[data-porra]");
    if (qu) { elegirPorra(qu.dataset.porra, qu.dataset.signo); return; }
    const cl = t.closest("[data-clasif]");
    if (cl) { G.periodoClasif = cl.dataset.clasif; G.periodoElegido = true; render(); return; }
    if (t.closest("[data-quitar-apodo]")) { guardarApodo(null); return; }
    if (t.closest("[data-abrir-cuenta]")) { abrirCuenta(); return; }
    const cal = t.closest("[data-calendario]");
    if (cal) { accionCalendario(cal.dataset.calendario); return; }

    const liga = t.closest("[data-liga]");
    if (liga && (liga.classList.contains("liga-fila") || liga.closest(".tira-ligas"))) {
      limpiarBusqueda(); ponerPestana("partidos");
      irA(liga.dataset.liga ? "#/liga/" + encodeURIComponent(liga.dataset.liga) : "#/");
      return;
    }
    const conHash = t.closest("[data-hash]");
    if (conHash) { limpiarBusqueda(); ponerPestana("partidos"); irA(conHash.dataset.hash); return; }

    const ord = t.closest("[data-orden]");
    if (ord) { G.orden = ord.dataset.orden; G.rutaPintada = null; render(); return; }

    const merc = t.closest("[data-mercado]");
    if (merc) { G.mercadoFiab = merc.dataset.mercado; render(); return; }
    const fuente = t.closest("[data-fuente]");
    if (fuente) { G.fuenteFiab = fuente.dataset.fuente; render(); return; }

    if (t.closest("#limpiar")) { limpiarBusqueda(); G.rutaPintada = null; render(); inputBuscar.focus(); return; }

    const salto = t.closest(".claro, .prox");
    if (salto) { abrirPartido(salto.dataset.fecha, salto.dataset.id); return; }

    const fila = t.closest(".fila");
    if (fila) {
      const id = fila.dataset.id;
      if (abiertos.has(id)) abiertos.delete(id); else { abiertos.add(id); contar({ t: "partido", id: Number(id) }); }
      render();
    }
  });

  inputBuscar.addEventListener("input", () => { G.busqueda = inputBuscar.value.trim() ? inputBuscar.value : ""; G.rutaPintada = null; render(); });
  // "change" salta al salir del buscador: una búsqueda, no una por letra
  inputBuscar.addEventListener("change", () => { if (inputBuscar.value.trim()) contar({ t: "busqueda" }); });

  // "/" para buscar y Escape para salir, como en los buscadores de código
  document.addEventListener("keydown", (e) => {
    const escribiendo = /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement.tagName);
    if (e.key === "/" && !escribiendo && !e.ctrlKey && !e.metaKey && !e.altKey) {
      e.preventDefault(); ponerPestana("partidos"); inputBuscar.focus(); inputBuscar.select();
    } else if (e.key === "Escape" && document.activeElement === inputBuscar) {
      limpiarBusqueda(); G.rutaPintada = null; render(); inputBuscar.blur();
    }
  });

  // Un escudo que no carga se queda en monograma, y se recuerda para no volver a pedirlo.
  document.addEventListener("error", (e) => {
    const img = e.target;
    if (img.tagName !== "IMG" || !img.parentNode || !img.parentNode.classList.contains("escudo")) return;
    escudosRotos.add(img.getAttribute("src"));
    const s = img.parentNode;
    s.classList.add("mono");
    s.setAttribute("aria-hidden", "true");
    s.textContent = s.dataset.ini || "?";
  }, true);
  document.addEventListener("mouseover", (e) => { const el = e.target.closest("[data-tip]"); if (el) mostrarTip(el); else ocultarTip(); });
  document.addEventListener("focusin", (e) => { const el = e.target.closest("[data-tip]"); if (el) mostrarTip(el); else ocultarTip(); });
  document.addEventListener("scroll", ocultarTip, true);

  window.addEventListener("hashchange", () => render());
  [fechasEl, proximosEl].forEach(ruedaHorizontal);
  mqEscritorio.addEventListener("change", () => { G.rutaPintada = null; render(); });
}

