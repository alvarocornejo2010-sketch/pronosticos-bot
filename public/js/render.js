import { G, TITULO_WEB } from "./base.js";
import { app, centroEl, fechasEl, limpiarHueco, mqEscritorio, ordenEl, paneLigas, panePan, proximosEl, tiraLigasEl, tituloEl, vista } from "./dom.js";
import { aplanar, esc, hoyLima } from "./utilidades.js";
import { pintarBloques } from "./fila.js";
import { leerRuta } from "./rutas.js";
import { pintarTabla, tablas } from "./tabla.js";
import { bloquesCentro, pintarFechas, pintarOrden, pintarTiraLigas } from "./centro.js";
import { htmlFiabilidad, pintarLigasPane } from "./ligas.js";
import { pintarPanorama, pintarProximos } from "./panorama.js";
import { pintarEstado } from "./barra.js";
import { contar } from "./visitas.js";

// ==========================================
// RENDER
// ==========================================
function estadoVacio() {
  // un error antes de tener ningún partido (en Cloudflare, casi siempre un secreto sin poner)
  if (G.datos.estado === "error") {
    return '<div class="vacio"><h2>No se pudo actualizar</h2><p>' + esc(G.datos.error || "Sin detalle.") + '</p>'
      + '<p>La página lo vuelve a intentar sola cada pocos minutos.</p></div>';
  }
  const sinDatos = G.datos.estado === "sin_datos";
  // el mismo HTML lo sirven Render (app.py) y Cloudflare (worker/), que se llenan distinto
  const cloudflare = G.datos.plataforma === "cloudflare";
  const pasos = cloudflare
    ? '<p>Es la primera vez: la base de datos está vacía y hay que bajarlo todo de football-data.org. Después se guarda y los despliegues ya no la borran.</p>'
      + '<ul class="pasos"><li><b>Ahora</b><span>Un cron de Cloudflare lanza la actualización cada minuto, sin que nadie abra la página.</span></li>'
      + '<li><b>Cada minuto</b><span>Hace como mucho 6 peticiones a la API (el plan gratis da 10 por minuto) y deja el resto para el minuto siguiente.</span></li>'
    : '<p>Cada despliegue en Render borra el disco, así que la caché arranca vacía y la primera pasada tiene que bajarlo todo de nuevo.</p>'
      + '<ul class="pasos"><li><b>Ahora</b><span>El planificador interno lanza la actualización sola, sin esperar al siguiente turno.</span></li>'
      + '<li><b>Cada pasada</b><span>Calcula hasta agotar 40 peticiones a la API y deja el resto para la siguiente.</span></li>';
  return '<div class="vacio"><h2>' + (sinDatos ? "Todavía no hay datos" : "No hay partidos en los próximos días") + '</h2>'
    + (sinDatos
      ? pasos + '<li><b>Esta página</b><span>Se actualiza sola: los partidos aparecen en cuanto haya números.</span></li></ul>'
      : '<p>Ninguna de las ligas juega en la ventana consultada. Es lo normal en parones de selecciones.</p>')
    + '</div>';
}

export function render() {
  if (!G.datos) return;
  pintarEstado();

  if (G.datos.estado === "sin_datos" || G.datos.estado === "sin_partidos" || (G.datos.estado === "error" && !G.datos.total)) {
    G.rutaPintada = null;
    app.classList.add("sin-datos");
    tituloEl.innerHTML = "Pronósticos";
    [fechasEl, tiraLigasEl, ordenEl, proximosEl].forEach(el => { el.innerHTML = ""; el.dataset.huella = ""; });
    vista.innerHTML = estadoVacio();
    const ph = (t) => '<section class="modulo"><h2>' + t + '</h2><p class="placeholder">Se rellena con la primera actualización.</p></section>';
    paneLigas.innerHTML = ph("Ligas") + htmlFiabilidad(); paneLigas.dataset.huella = "";
    panePan.innerHTML = ph("Los más claros") + ph("Confianza del favorito"); panePan.dataset.huella = "";
    return;
  }
  app.classList.remove("sin-datos");

  const todos = aplanar(G.datos.dias);
  let ruta = leerRuta();
  // un enlace guardado a un día que ya pasó lleva a la semana (o a la liga entera),
  // no a "Nada ese día"
  if (ruta.fecha && ruta.fecha < hoyLima()) {
    history.replaceState(null, "", ruta.vista === "liga" ? "#/liga/" + encodeURIComponent(ruta.liga) : "#/");
    ruta = leerRuta();
  }
  const ligaVista = ruta.vista === "liga" ? ruta.liga : null;
  if (ligaVista && ligaVista !== G.ligaContada) contar({ t: "liga", c: ligaVista });
  G.ligaContada = ligaVista;
  const equipoVista = ruta.vista === "equipo" ? ruta.id : null;
  if (equipoVista && equipoVista !== G.equipoContado) contar({ t: "equipo", id: equipoVista });
  if (!equipoVista && G.equipoContado) document.title = TITULO_WEB;   // sale de la página de un equipo
  G.equipoContado = equipoVista;
  if (ruta.vista === "resultados" && !G.resultadosContados) contar({ t: "resultados" });
  if (ruta.vista !== "resultados" && G.resultadosContados) document.title = TITULO_WEB;   // sale de los resultados
  G.resultadosContados = ruta.vista === "resultados";
  const clave = JSON.stringify(ruta) + "|" + G.orden + "|" + (G.busqueda ? "b" : "") + "|" + mqEscritorio.matches;
  const reconstruir = clave !== G.rutaPintada;
  G.rutaPintada = clave;
  if (reconstruir) {
    vista.innerHTML = ""; vista.dataset.huella = ""; vista.scrollTop = 0;
    // a la página de un equipo se llega desde el medio de otra (el detalle de un partido, la tabla),
    // y al historial, desde el tablero Resultados
    if (equipoVista || ruta.vista === "resultados") window.scrollTo(0, 0);
  }

  pintarFechas(todos, ruta);
  pintarTiraLigas(todos, ruta);
  pintarOrden();

  // booleano siempre: con undefined, toggle no fuerza nada y alterna la clase en cada repintado
  // (la vista de una liga se quedaba sin el orden Hora / Claros / Reñidos tras un número impar)
  const enTabla = !!(ruta.vista === "liga" && ruta.tabla && !G.busqueda);
  centroEl.classList.toggle("en-tabla", enTabla);
  if (enTabla) {
    const suya = todos.find(p => (p.liga_codigo || p.liga) === ruta.liga);
    const t = tablas.get(ruta.liga);
    const nombre = (t && t.doc && t.doc.nombre) || (suya ? suya.liga : ruta.liga);
    tituloEl.innerHTML = esc(nombre) + '<small>Tabla y proyección</small>';
    centroEl.classList.remove("mezcla", "con-dia", "sin-cab", "sin-orden");
    limpiarHueco.innerHTML = "";
    pintarTabla(ruta.liga);
    pintarLigasPane(todos, ruta);
    pintarPanorama(todos, ruta);
    pintarProximos(todos);
    return;
  }
  const c = bloquesCentro(todos, ruta);
  tituloEl.innerHTML = esc(c.titulo) + (c.sub ? '<small>' + esc(c.sub) + '</small>' : "");
  if (c.pestana && document.title !== c.pestana) document.title = c.pestana;
  centroEl.classList.toggle("mezcla", !!c.mezcla);
  centroEl.classList.toggle("con-dia", c.bloques.some(b => b.conDia));
  // vistas que empiezan con una tarjeta y no con la tabla: sin su cabecera de columnas (y, en
  // el historial, sin el orden, que ahí no ordena nada)
  centroEl.classList.toggle("sin-cab", !!c.sinCabecera);
  centroEl.classList.toggle("sin-orden", !!c.sinOrden);
  limpiarHueco.innerHTML = G.busqueda ? '<button class="limpiar" id="limpiar">Limpiar búsqueda</button>' : "";
  if (c.vacio) {
    vista.innerHTML = '<div class="vacio"><h2>' + esc(c.vacio[0]) + '</h2><p>' + esc(c.vacio[1]) + '</p></div>'
      + (c.extra || []).map(x => '<div class="' + x.clase + '">' + x.html + '</div>').join("");
  } else {
    pintarBloques(vista, c.bloques);
  }

  pintarLigasPane(todos, ruta);
  pintarPanorama(todos, ruta);
  pintarProximos(todos);
}
