import { G, ORDEN_LIGAS, POCO_FIABLES, esFavorito, estiloTramo, favoritos, htmlInsignia, textoPocoFiable } from "./base.js";
import { paneLigas } from "./dom.js";
import { ICONO_FLECHA, ICONO_TODAS } from "./iconos.js";
import { cortoDe, esc, f2, fechaCorta, fechaLarga, hoyLima, porLigas } from "./utilidades.js";
import { favorito, pctFavorito, reparto, veredictoDe } from "./probabilidades.js";
import { htmlInsigniaFav } from "./fila.js";
import { filaPorra } from "./porra.js";

// ==========================================
// TABLERO DE LIGAS
// ==========================================
const MERCADOS_FIAB = {
  "1x2":  { etiqueta: "1X2",   nombre: "1X2" },
  mas_25: { etiqueta: "+2.5",  nombre: "más de 2.5 goles" },
  ambos:  { etiqueta: "Ambos", nombre: "ambos marcan" },
};

const validacionLista = () => !!(G.validacion && G.validacion.estado === "listo");
const registroListo = () => !!(G.registro && G.registro.estado === "listo" && G.registro.partidos > 0);

/** Skill y acierto de una liga en el mercado elegido, o null si no se midió.
 *  fuente es la validación o el registro en vivo: los dos tienen la misma forma. */
function medidaFiab(fuente, c, mercado) {
  const det = (fuente.ligas || {})[c] || {};
  if (mercado === "1x2") {
    const r = (fuente.resumen || {})[c];
    if (!r) return null;
    return { skill: r.skill_score, acierto: det.modelo ? det.modelo.acierto : undefined,
             tip: (det.liga || c) + ", 1X2" + (det.partidos ? "\n" + det.partidos + " partidos" : "") };
  }
  const mk = (det.mercados || {})[mercado];
  if (!mk) return null;
  return { skill: mk.skill_score, acierto: mk.modelo.acierto,
           tip: (det.liga || c) + ", " + MERCADOS_FIAB[mercado].nombre + "\nPredicho de media " + Math.round(mk.modelo.predicho)
             + " %, pasó en el " + Math.round(mk.modelo.real) + " %\n" + mk.modelo.n + " partidos" };
}

/** El registro en vivo de cada versión del modelo (registro.versiones, la más nueva
 *  primero): con cada cambio del modelo sus números empiezan de cero, y así se ve si el
 *  de ahora acierta más o menos que el de antes. Con una sola versión no dice nada más. */
function htmlVersionesFiab(mercado) {
  const vs = (G.registro && G.registro.versiones) || [];
  if (vs.length < 2) return "";
  return '<div class="fiab-versiones"><p class="fiab-v-cab">Por versión del modelo</p>' + vs.map(v => {
    const m = mercado === "1x2" ? v : (v.mercados || {})[mercado];
    if (!m) return "";
    const ahora = v.version === G.registro.version_actual;
    const meta = (v.desde_fecha ? "desde el " + fechaCorta(v.desde_fecha) + " · " : "")
      + v.partidos + (v.partidos === 1 ? " partido" : " partidos");
    return '<div class="fiab fiab-v"><span>Modelo ' + esc(String(v.version)) + (ahora ? ' <b>(el de ahora)</b>' : "")
      + '<span class="meta">' + esc(meta) + '</span></span>'
      + '<span class="val">' + (m.skill_score > 0 ? "+" : "") + esc(String(m.skill_score)) + '</span>'
      + '<span class="acierto">' + (m.acierto !== undefined ? Math.round(m.acierto) + " %" : "—") + '</span></div>';
  }).join("") + '</div>';
}

export function htmlFiabilidad() {
  const hayVal = validacionLista(), hayReg = registroListo();
  if (!hayVal && !hayReg) {
    return '<section class="modulo m-fiab"><h2>Fiabilidad medida</h2><p class="placeholder">'
      + 'Aún no se ha ejecutado la validación del modelo. Se lanza sola cuando el calendario está completo.</p></section>';
  }
  const enVivo = hayReg && (G.fuenteFiab === "registro" || !hayVal);
  const fuente = enVivo ? G.registro : G.validacion;
  const res = fuente.resumen || {};
  const codigos = ORDEN_LIGAS.filter(c => res[c]).concat(Object.keys(res).filter(c => ORDEN_LIGAS.indexOf(c) < 0));
  if (!codigos.length) return "";
  const segmentos = (aria, opciones) => '<div class="segmentos" role="group" aria-label="' + aria + '">'
    + opciones.map(o => '<button ' + o.attr + ' aria-pressed="' + o.activo + '">' + esc(o.texto) + '</button>').join("") + '</div>';
  const selFuente = hayVal && hayReg ? segmentos("Qué se mide", [
      { attr: 'data-fuente="validacion"', activo: !enVivo, texto: "Temporada " + (G.validacion.temporada || "") },
      { attr: 'data-fuente="registro"', activo: enVivo, texto: "En vivo" }]) : "";
  const selector = segmentos("Mercado medido", Object.keys(MERCADOS_FIAB).map(k =>
    ({ attr: 'data-mercado="' + k + '"', activo: G.mercadoFiab === k, texto: MERCADOS_FIAB[k].etiqueta })));
  const medidas = codigos.map(c => ({ c: c, m: medidaFiab(fuente, c, G.mercadoFiab) })).filter(x => x.m);
  const meta = enVivo ? G.registro.partidos + (G.registro.partidos === 1 ? " partido" : " partidos")
    : "temporada " + (G.validacion.temporada || "");
  const cab = '<section class="modulo m-fiab"><h2>Fiabilidad medida <span class="meta">' + esc(meta) + '</span></h2>'
    + selFuente + selector;
  if (!medidas.length) {
    return cab + '<p class="placeholder">Esta validación no midió ' + esc(MERCADOS_FIAB[G.mercadoFiab].nombre)
      + '. Se mide en la próxima validación.</p></section>';
  }
  const tope = Math.max(10, ...medidas.map(x => Math.abs(x.m.skill)));
  return cab
    + '<div class="fiab-cab"><span></span><span>Mejora</span><span>Skill</span><span>Acierto</span></div>'
    + medidas.map(x => {
        const m = x.m;
        const acierto = m.acierto !== undefined ? Math.round(m.acierto) + " %" : "—";
        const ancho = Math.abs(m.skill) / tope * 50;
        const barra = m.skill >= 0
          ? '<i style="left:50%;width:' + ancho + '%"></i>'
          : '<i class="neg" style="left:' + (50 - ancho) + '%;width:' + ancho + '%"></i>';
        return '<div class="fiab">' + htmlInsignia(x.c)
          + '<span class="eje" role="img" data-tip="' + esc(m.tip) + '" aria-label="' + esc(m.tip.replace(/\n/g, ". ")) + '">' + barra + '</span>'
          + '<span class="val">' + (m.skill > 0 ? "+" : "") + m.skill + '</span>'
          + '<span class="acierto">' + acierto + '</span></div>';
      }).join("")
    + (enVivo ? htmlVersionesFiab(G.mercadoFiab) : "")
    + '<p class="nota">' + (enVivo
        ? 'Lo que publicó esta web antes de cada partido, contra el resultado real'
          + (G.registro.desde_fecha ? ', desde el ' + esc(fechaLarga(G.registro.desde_fecha)) : "")
          + '. Skill frente a la base "equipo medio". Con pocos partidos por liga es sobre todo ruido: la temporada pasada mide cientos.'
          + ((G.registro.versiones || []).length > 1 ? ' Cada vez que cambia el modelo, sus números empiezan de cero.' : "")
        : G.mercadoFiab === "1x2"
        ? 'Skill score: cuánto Brier le quita el modelo a la base "equipo medio". 0 es no aportar nada.'
        : 'Skill score frente a la base "equipo medio" en este mercado. Con solo resultados, los mercados de goles'
          + ' apenas se separan de la media de la liga: un skill cercano a 0 es lo esperable.') + '</p></section>';
}

/** Los últimos partidos terminados del registro en vivo: qué le dio la web,
 *  antes de empezar, a lo que pasó, y si acertó el favorito. */
// Un partido terminado: lo que la web le dio a lo que pasó, el marcador y si acertó
// el favorito (el tablero Resultados y la página de cada equipo).
// En la porra (detalle), lo que eligió quien juega en vez del favorito de la web.
// detalleAlt: lo que va debajo del marcador en vez de "Acertó el favorito..." (una lista: una
// línea cada uno); conHora: la hora en vez de la fecha (en una lista que ya va por días).
export function htmlFilaResultado(p, detalleAlt, conHora) {
  const r = reparto(p);
  const paso = p.gl > p.gv ? "1" : p.gl === p.gv ? "X" : "2";
  const n = paso === "1" ? r.l : paso === "2" ? r.v : r.x;
  const fav = veredictoDe(p).signo;
  const acerto = fav === paso;
  const quien = fav === "1" ? cortoDe(p, "local") : fav === "2" ? cortoDe(p, "visita") : "el empate";
  const marcador = cortoDe(p, "local") + " " + p.gl + "–" + p.gv + " " + cortoDe(p, "visita");
  // el veredicto delante: si algo se corta, que sea el nombre
  const lineas = detalleAlt ? [].concat(detalleAlt) : [(acerto ? "Acertó" : "Falló") + " el favorito: " + quien];
  const cuando = conHora && p.hora ? p.hora : fechaCorta(p.fecha);
  const etiqueta = marcador + ". Le dio un " + n + " % a lo que pasó. " + lineas.join(". ") + ". " + p.liga + ", " + cuando;
  // el marcador no se corta nunca: cada nombre se encoge por su cuenta
  return { acerto, html: '<div class="res" role="listitem" aria-label="' + esc(etiqueta) + '">'
    + '<span class="casilla" style="' + estiloTramo(n) + '" aria-hidden="true">' + n + '</span>'
    + '<span class="txt" aria-hidden="true"><span class="quien marcador"><span class="eq">' + esc(cortoDe(p, "local")) + '</span>'
    + '<b>' + p.gl + '–' + p.gv + '</b><span class="eq">' + esc(cortoDe(p, "visita")) + '</span></span>'
    + lineas.map(l => '<span class="contra">' + esc(l) + '</span>').join("") + '</span>'
    + '<span class="cuando" aria-hidden="true">' + htmlInsignia(p.liga_codigo) + '<span>' + esc(cuando) + '</span></span></div>' };
}

export function htmlResultados() {
  if (!registroListo() || !(G.registro.ultimos || []).length) return "";
  const lista = G.registro.ultimos.slice(0, 8);
  let aciertos = 0;
  const filas = lista.map(p => { const f = htmlFilaResultado(p); if (f.acerto) aciertos++; return f.html; }).join("");
  return '<section class="modulo m-resultados"><h2>Resultados <span class="meta">acertó el favorito en ' + aciertos + ' de ' + lista.length + '</span></h2>'
    + '<div class="claros" role="list">' + filas + '</div>'
    + '<p class="nota">La casilla es lo que la web le dio, antes del partido, a lo que pasó. Liga a liga, en Fiabilidad medida, En vivo.</p>'
    // data-hash: en el móvil, el tablero está en Panorama y el historial en Partidos
    + '<a class="eq-ir" href="#/resultados" data-hash="#/resultados">Todos los resultados, semana a semana' + ICONO_FLECHA + '</a></section>';
}

// Los últimos 7 días del registro en vivo: en cuántos acertó el favorito, frente a
// lo que esperaban sus propias probabilidades, por tramo de confianza, y la
// mayor sorpresa. El servidor lo lleva sumado por día (registro.semana).
const TRAMOS_SEMANA = [
  { k: "claros", nombre: "Claros", rango: "60 % o más" },
  { k: "medios", nombre: "Intermedios", rango: "45–60 %" },
  { k: "renidos", nombre: "Reñidos", rango: "menos de 45 %" },
];
// En cuántos acertó el favorito frente a lo que esperaban sus probabilidades: una fila
// por grupo (un tramo de confianza, una liga), con una barra de lo que acertó y una
// marca de lo esperado. t: [partidos, aciertos, esperados].
export const porc = (a, b) => Math.round(100 * a / b);
export function htmlFilaSem(nombre, sub, t, cabeza) {
  const real = porc(t[1], t[0]), esperado = porc(t[2], t[0]);
  const etiqueta = nombre + (sub ? " (" + sub + ")" : "") + ": acertó " + t[1] + " de " + t[0] + ", el " + real
    + " %; sus probabilidades esperaban el " + esperado + " %";
  return '<div class="sem-fila" role="listitem" aria-label="' + esc(etiqueta) + '">'
    + '<span class="sem-nom" aria-hidden="true">' + (cabeza || "") + '<span class="t">' + esc(nombre) + '</span>'
    + (sub ? '<small>' + esc(sub) + '</small>' : "") + '</span>'
    + '<span class="sem-barra" aria-hidden="true"><i style="width:' + real + '%"></i>'
    + '<b style="left:' + esperado + '%"></b></span>'
    + '<span class="sem-val" aria-hidden="true">' + t[1] + '<small> de ' + t[0] + '</small></span></div>';
}
export function htmlLeyendaSem() {
  return '<p class="sem-leyenda" aria-hidden="true"><span><i class="real"></i>acertó</span><span><i class="esp"></i>esperado</span></p>';
}
// La cifra grande y los tres tramos: total y tramos, [partidos, aciertos, esperados].
export function htmlCifraTramos(total, tramos) {
  const filas = TRAMOS_SEMANA.filter(T => tramos[T.k] && tramos[T.k][0]).map(T => htmlFilaSem(T.nombre, T.rango, tramos[T.k])).join("");
  return '<p class="sem-cifra"><span class="num">' + porc(total[1], total[0]) + ' %</span><span>acertó el favorito: ' + total[1]
    + ' de ' + total[0] + '. Sus probabilidades esperaban el ' + porc(total[2], total[0]) + ' %.</span></p>'
    + '<div class="sem-tramos" role="list">' + filas + '</div>' + htmlLeyendaSem();
}

export function htmlSemana() {
  if (!registroListo() || !(G.registro.semana || []).length) return "";
  const hoy = hoyLima();
  const desde = new Date(Date.parse(hoy + "T00:00:00Z") - 6 * 86400000).toISOString().slice(0, 10);
  const dias = G.registro.semana.filter(d => d.fecha >= desde && d.fecha <= hoy);
  const s = { n: 0, ac: 0, esp: 0, tramos: {}, sorpresa: null };
  dias.forEach(d => {
    s.n += d.n; s.ac += d.ac; s.esp += d.esp;
    Object.keys(d.tramos || {}).forEach(k => {
      const t = (s.tramos[k] = s.tramos[k] || [0, 0, 0]);
      d.tramos[k].forEach((v, i) => { t[i] += v; });
    });
    if (d.sorpresa && (!s.sorpresa || favorito(d.sorpresa) > favorito(s.sorpresa))) s.sorpresa = d.sorpresa;
  });
  if (!s.n) return "";
  let sorpresa = "";
  const p = s.sorpresa;
  if (p) {
    const g = veredictoDe(p).signo, n = pctFavorito(p);
    const quien = g === "1" ? cortoDe(p, "local") : g === "2" ? cortoDe(p, "visita") : "el empate";
    sorpresa = '<div class="sem-sorpresa"><span class="casilla" style="' + estiloTramo(n) + '" aria-hidden="true">' + n + '</span>'
      + '<span class="txt"><span class="eti">La sorpresa</span><span class="quien marcador"><span class="eq">' + esc(cortoDe(p, "local"))
      + '</span><b>' + p.gl + '–' + p.gv + '</b><span class="eq">' + esc(cortoDe(p, "visita")) + '</span></span>'
      + '<span class="contra">La web daba un ' + n + ' % a ' + esc(quien) + '</span></span>'
      + '<span class="cuando" aria-hidden="true">' + htmlInsignia(p.liga_codigo) + '<span>' + esc(fechaCorta(p.fecha)) + '</span></span></div>';
  }
  return '<section class="modulo m-semana"><h2>Últimos 7 días <span class="meta">' + s.n + ' partido' + (s.n === 1 ? "" : "s") + '</span></h2>'
    + htmlCifraTramos([s.n, s.ac, s.esp], s.tramos)
    + sorpresa
    + '<p class="nota">Lo esperado es lo que decían las propias probabilidades: si están bien medidas, el favorito acierta más o menos eso, ni mucho más ni mucho menos.</p></section>';
}

export function pintarLigasPane(todos, ruta) {
  const activa = ruta.vista === "liga" ? ruta.liga : ["favoritos", "equipo", "porra"].includes(ruta.vista) ? null : "";
  const mios = todos.filter(esFavorito).length;
  const filaFav = favoritos.size
    ? '<button class="liga-fila" data-hash="#/favoritos" aria-current="' + (ruta.vista === "favoritos") + '">'
      + htmlInsigniaFav("grande") + '<span class="nom">Mis equipos</span>'
      + '<span class="stats">' + favoritos.size + (favoritos.size === 1 ? " equipo" : " equipos") + ' con estrella</span>'
      + '<span class="n">' + mios + '</span></button>'
    : "";
  const ligas = porLigas(todos);
  const filas = ligas.map(L => {
    const i = (G.infoLigas || {})[L.codigo] || {};
    const stats = (i.media_usada_local
      ? "Goles: " + f2(i.media_usada_local) + " casa, " + f2(i.media_usada_visita) + " fuera" : "")
      + (POCO_FIABLES[L.codigo] ? (i.media_usada_local ? " · " : "") + "fiabilidad baja" : "");
    const jugados = (i.media_usada_local ? "Media de goles que usa el modelo: " + f2(i.media_usada_local) + " del local y "
      + f2(i.media_usada_visita) + " del visitante"
      + (i.partidos_esta_temporada ? ", con " + i.partidos_esta_temporada + " partidos jugados esta temporada" : "") + "." : "")
      + (POCO_FIABLES[L.codigo] ? (i.media_usada_local ? " " : "") + textoPocoFiable(L.codigo, L.nombre) : "");
    return '<button class="liga-fila' + (stats ? "" : " sin-stats") + '" data-liga="' + esc(L.codigo) + '" aria-current="' + (activa === L.codigo) + '">'
      + htmlInsignia(L.codigo, "grande") + '<span class="nom">' + esc(L.nombre) + '</span>'
      + (stats ? '<span class="stats" title="' + esc(jugados) + '">' + esc(stats) + '</span>' : "")
      + '<span class="n">' + L.partidos.length + '</span></button>';
  }).join("");
  const html = '<section class="modulo m-ligas"><h2>Ligas <span class="meta">' + todos.length + ' partidos</span></h2><div class="ligas">'
    + '<button class="liga-fila" data-liga="" aria-current="' + (activa === "") + '">'
    + '<span class="insignia grande todas">' + ICONO_TODAS + '</span><span class="nom">Todas las ligas</span>'
    + '<span class="stats">' + ligas.length + (ligas.length === 1 ? " competición" : " competiciones") + ' esta semana</span>'
    + '<span class="n">' + todos.length + '</span></button>'
    + filaFav + filaPorra(ruta) + filas + '</div></section>' + htmlFiabilidad()
    + '<p class="pie-izq">Datos de football-data.org; tiros a puerta de football-data.co.uk · <a href="/privacidad">Privacidad</a></p>';
  if (paneLigas.dataset.huella === html) return;
  paneLigas.dataset.huella = html;
  paneLigas.innerHTML = html;
}
