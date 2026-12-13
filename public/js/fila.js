import { G, POCO_FIABLES, abiertos, escudosRotos, estiloTramo, favoritos, htmlInsignia, htmlMarcaPocoFiable, textoPocoFiable, tramo } from "./base.js";
import { ICONO_AVISO, ICONO_COMPARTIR, ICONO_ESTRELLA, ICONO_ESTRELLA_LLENA, ICONO_IMAGEN } from "./iconos.js";
import { cortoDe, diaConFecha, esc, f2, fechaCorta, htmlEscudo } from "./utilidades.js";
import { conGoles, enterosQueSuman, pctFavorito, reparto, veredictoDe } from "./probabilidades.js";
import { htmlEnlaceEquipo } from "./equipo.js";
import { htmlPrevia, huellaPrevia } from "./previa.js";
import { htmlPorra } from "./porra.js";
import { haceCuanto } from "./barra.js";
import { cuenta } from "./cuenta.js";
import { htmlInvitacionAvisos, versionAvisos } from "./avisos.js";

// ==========================================
// FILA DE PARTIDO
// ==========================================
export const FAV = "\u2605";   // el "código de liga" del grupo Mis equipos
export function htmlInsigniaFav(clase) {
  return '<span class="insignia fav' + (clase ? " " + clase : "") + '">' + ICONO_ESTRELLA_LLENA + '</span>';
}

function muestraDe(p) {
  const ml = p.muestra_local === undefined ? 99 : p.muestra_local;
  const mv = p.muestra_visita === undefined ? 99 : p.muestra_visita;
  return { l: ml, v: mv, min: Math.min(ml, mv) };
}

function htmlFila(p, ctx, abierto) {
  const hora = '<span class="c-hora"><span class="hh">' + esc(p.hora) + '</span>'
    + (ctx.conDia ? '<span class="dd">' + esc(diaConFecha(p)) + '</span>' : "")
    + '</span>';
  const liga = '<span class="c-liga">' + htmlInsignia(p.liga_codigo) + '</span>';

  let g = null, r = null;
  if (!p.pendiente) { g = veredictoDe(p).signo; r = reparto(p); }
  const equipo = (lado, signo) => '<span class="c-eq c-' + lado + (g === signo ? " gana" : "") + '">'
    + htmlEscudo(p[lado + "_escudo"], cortoDe(p, lado))
    + '<span class="nom">' + esc(cortoDe(p, lado)) + '</span>'
    + (favoritos.has(p[lado]) ? '<span class="sigo">' + ICONO_ESTRELLA_LLENA + '</span>' : "") + '</span>';

  let celdas, etiqueta;
  // lo que eligió en la porra, con un recuadro blanco (el blanco marca lo elegido)
  const mio = !p.pendiente && cuenta ? G.porra.elegidos[p.id] || null : null;
  const marca = (signo) => (g === signo ? " gana" : "") + (mio === signo ? " mia" : "");
  if (p.pendiente) {
    celdas = '<span class="c-p c-1 nada">—</span><span class="c-p c-x nada">—</span><span class="c-p c-2 nada">—</span>';
    etiqueta = p.liga + ". " + cortoDe(p, "local") + " contra " + cortoDe(p, "visita") + ", " + p.hora + ". Sin calcular todavía.";
  } else {
    const m = muestraDe(p);
    const ancho = (v) => '<i style="flex:' + v + ';background:' + tramo(v).bg + '"></i>';
    celdas = '<span class="c-p c-1' + marca("1") + '" style="' + estiloTramo(r.l) + '">' + r.l + '</span>'
      + '<span class="c-p c-x' + marca("X") + '" style="' + estiloTramo(r.x) + '">' + r.x + '</span>'
      + '<span class="c-p c-2' + marca("2") + '" style="' + estiloTramo(r.v) + '">' + r.v + '</span>'
      + '<span class="c-d">' + (r.l + r.x) + '</span><span class="c-d">' + (r.x + r.v) + '</span><span class="c-d">' + (r.l + r.v) + '</span>'
      + '<span class="c-xg">' + f2(p.xg_local) + "–" + f2(p.xg_visita) + '</span>'
      + '<span class="c-g">' + (conGoles(p) ? Math.round(p.prob_mas_25) : "—") + '</span>'
      + '<span class="c-g">' + (conGoles(p) ? Math.round(p.prob_ambos) : "—") + '</span>'
      + '<span class="c-m' + (m.min < 4 ? " poca" : "") + '">' + (m.min < 4 ? ICONO_AVISO : "") + (m.min >= 99 ? "—" : m.min) + '</span>'
      + '<span class="c-rep" aria-hidden="true">' + ancho(r.l) + ancho(r.x) + ancho(r.v) + '</span>';
    etiqueta = p.liga + ". " + cortoDe(p, "local") + " contra " + cortoDe(p, "visita") + ", " + p.hora + ". Local " + r.l
      + " %, empate " + r.x + " %, visitante " + r.v + " %."
      + (conGoles(p) ? " Más de 2.5 goles " + Math.round(p.prob_mas_25) + " %, ambos marcan " + Math.round(p.prob_ambos) + " %." : "")
      + (mio ? " En tu porra elegiste " + mio + "." : "");
  }

  return '<button class="fila" data-id="' + esc(p.id) + '" aria-expanded="' + (abierto ? "true" : "false")
    + '" aria-label="' + esc(etiqueta) + '">'
    + hora + liga + equipo("local", "1") + equipo("visita", "2") + celdas + '</button>'
    + (abierto && !p.pendiente ? htmlDetalle(p) : "");
}

// El detalle de un partido, de un vistazo: arriba los dos equipos; luego el
// resultado (1X2 repartido, doble oportunidad, goles esperados, porterías a cero y
// cómo gana)
// y los goles (cuántos, más/menos, ambos marcan, marcadores), con los mismos
// enteros que la tabla y la escala oro de la probabilidad; abajo, apagado, cómo se
// calculó. En un panel ancho, resultado y goles van en dos columnas.
function htmlDetalle(p) {
  const m = muestraDe(p);
  const ch = p.champions;
  const vieja = p.calculado && Date.now() - Date.parse(p.calculado) > 26 * 3600000;
  const avisos = (ch ? htmlAvisoChampions(p, m) : htmlAvisoMuestra(m))
    + (POCO_FIABLES[p.liga_codigo] ? '<p class="aviso">' + ICONO_AVISO + '<span>'
      + esc(textoPocoFiable(p.liga_codigo, p.liga)) + '</span></p>' : "")
    + (vieja ? '<p class="aviso">' + ICONO_AVISO + '<span>Calculado ' + esc(haceCuanto(p.calculado))
      + ': la API no responde y estos son los números de entonces.</span></p>' : "");
  const resultado = htmlBloque("Quién gana", htmlQuienGana(p))
    + htmlBloque("Doble oportunidad", htmlDobleOportunidad(p))
    + htmlBloque("Goles esperados", htmlGolesEsperados(p))
    + (conGoles(p) ? htmlBloque("Portería a cero", htmlPorteriaCero(p)) : "")
    + (typeof p.prob_gana2_local === "number" ? htmlBloque("Cómo gana", htmlComoGana(p)) : "");
  const goles = conGoles(p)
    ? htmlBloque("Goles en el partido", htmlGraficoGoles(p), f2(p.goles_total) + " esperados")
      + htmlBloque("Más / menos", htmlMasMenos(p))
      + htmlBloque("Ambos marcan", htmlAmbosMarcan(p))
      + ((p.marcadores || []).length ? htmlBloque("Marcadores más probables", htmlMarcadores(p)) : "")
    : "";
  return '<div class="detalle">' + htmlCabeceraDetalle(p) + htmlVeredicto(p) + avisos + htmlPorra(p) + htmlInvitacionAvisos(p)
    + '<div class="det-rejilla' + (goles ? "" : " una") + '"><div class="det-col">' + resultado + '</div>'
    + (goles ? '<div class="det-col">' + goles + '</div>' : "") + '</div>'
    + htmlPrevia(p) + htmlComoSeCalculo(p, m) + '</div>';
}

// El pronóstico en una frase, arriba del detalle, en "de cada 10" (se entiende
// mejor que un %). Los tramos son los del registro, con el mismo entero que la
// tabla: claro con 60 o más, intermedio de 45 a 59 y parejo por debajo.
export function veredictoTexto(p) {
  const n = pctFavorito(p), g = veredictoDe(p).signo;
  const quien = g === "1" ? cortoDe(p, "local") : g === "2" ? cortoDe(p, "visita") : null;
  const de10 = Math.round(n / 10);
  const gana = de10 >= 10 ? "De cada 10 partidos así, los gana casi todos." : "De cada 10 partidos así, gana unos " + de10 + ".";
  if (!quien) return { titulo: "Partido parejo", frase: "Lo más probable es el empate, con " + n + " %." };
  if (n >= 60) return { titulo: "Favorito claro: " + quien, frase: gana };
  if (n >= 45) return { titulo: "Favorito: " + quien, frase: "Sin ser claro. " + gana };
  return { titulo: "Partido parejo", frase: "Nadie llega al 45 %. Lo más probable es que gane " + quien + ", con " + n + " %." };
}
function htmlVeredicto(p) {
  const v = veredictoTexto(p);
  return '<p class="det-veredicto"><b>' + esc(v.titulo) + '.</b> ' + esc(v.frase) + '</p>';
}

// La cuota justa de un %: 100 dividido por él, la que pagaría una apuesta si la
// casa no se quedara margen (las casas pagan menos). Sale del entero que se enseña,
// para que la cuenta cuadre a la vista: 56 % es 1.79.
function cuotaJusta(v) { return v >= 1 ? (100 / v).toFixed(2) : "—"; }
export function htmlCuota(v) {
  return '<small class="cuota" title="Cuota justa: 100 / ' + v + '">cuota ' + cuotaJusta(v) + '</small>';
}

export function htmlBloque(titulo, cuerpo, meta) {
  // h2, como las cabeceras de grupo: en la búsqueda y en otras listas sin grupos,
  // un h3 seguiría directamente al h1 de la vista (axe: heading-order)
  return '<section class="det-bloque"><h2>' + esc(titulo) + (meta ? ' <small>' + esc(meta) + '</small>' : "") + '</h2>'
    + cuerpo + '</section>';
}

// Los dos equipos frente a frente, cada uno con su estrella para seguirlo, y en
// medio la liga, la hora y Compartir.
function htmlCabeceraDetalle(p) {
  const eq = (lado) => {
    const si = favoritos.has(p[lado]);
    return '<div class="det-eq ' + lado + '">' + htmlEscudo(p[lado + "_escudo"], cortoDe(p, lado))
      + htmlEnlaceEquipo(p[lado + "_id"], esc(p[lado]), "n") + '<span class="rol">' + (lado === "local" ? "Local" : "Visitante") + '</span>'
      + '<button class="accion" data-seguir="' + esc(p[lado]) + '" aria-pressed="' + si + '"'
      + ' aria-label="' + esc((si ? "Dejar de seguir a " : "Seguir a ") + cortoDe(p, lado)) + '">'
      + (si ? ICONO_ESTRELLA_LLENA : ICONO_ESTRELLA) + '<span>' + (si ? "Siguiendo" : "Seguir") + '</span></button></div>';
  };
  return '<div class="det-cab">' + eq("local")
    + '<div class="det-cuando">' + htmlInsignia(p.liga_codigo) + '<span class="hora">' + esc(p.hora) + '</span>'
    + '<span class="dia">' + esc(p.dia) + " " + esc(fechaCorta(p.fecha)) + '</span>'
    + '<button class="accion" data-compartir="' + esc(p.id) + '">' + ICONO_COMPARTIR + '<span>Compartir</span></button>'
    + '<button class="accion" data-imagen="' + esc(p.id) + '" aria-label="Imagen para historias">' + ICONO_IMAGEN
    + '<span>Imagen</span></button></div>'
    + eq("visita") + '</div>';
}

// Una barra repartida en tramos (1X2, más/menos, ambos marcan): cada uno con el
// tono de la escala de su probabilidad y su número dentro si cabe; 2px de aire
// entre tramos. partes: [{ v: entero, nombre }].
function htmlReparto(partes, clase) {
  const etiqueta = partes.map(x => x.nombre + " " + x.v + " %").join(", ");
  return '<div class="reparto' + (clase ? " " + clase : "") + '" role="img" aria-label="' + esc(etiqueta) + '">'
    + partes.map(x => '<i style="flex:' + Math.max(x.v, 1) + ";" + estiloTramo(x.v) + '">'
      + (x.v >= 13 ? '<b>' + x.v + '</b>' : "") + '</i>').join("") + '</div>';
}

function htmlQuienGana(p) {
  const r = reparto(p), g = veredictoDe(p).signo;
  const partes = [
    { v: r.l, nombre: cortoDe(p, "local"), s: "1" },
    { v: r.x, nombre: "Empate", s: "X" },
    { v: r.v, nombre: cortoDe(p, "visita"), s: "2" },
  ];
  return htmlReparto(partes, "grande")
    + '<div class="rep-ley" aria-hidden="true">' + partes.map(x => '<span class="' + (x.s === g ? "fav" : "") + '">'
      + '<span class="nom"><i style="' + estiloTramo(x.v) + '"></i><span class="k">' + esc(x.nombre) + '</span></span>'
      + '<b>' + x.v + ' %</b>' + htmlCuota(x.v) + '</span>').join("") + '</div>';
}

// La doble oportunidad, sumada de los mismos enteros que la tabla.
function htmlDobleOportunidad(p) {
  const r = reparto(p);
  return '<div class="casillas">' + [
    ["1X", r.l + r.x, "Local o empate"],
    ["X2", r.x + r.v, "Empate o visitante"],
    ["12", r.l + r.v, "Sin empate"],
  ].map(c => '<span class="cas" role="group" style="' + estiloTramo(c[1]) + '" aria-label="'
    + esc(c[2] + ": " + c[1] + " %, cuota justa " + cuotaJusta(c[1])) + '">'
    + '<small aria-hidden="true">' + c[0] + '</small><b aria-hidden="true">' + c[1] + '</b>'
    + '<span class="que" aria-hidden="true">' + esc(c[2]) + '</span>'
    + '<span aria-hidden="true">' + htmlCuota(c[1]) + '</span></span>').join("") + '</div>';
}

// Los goles esperados de cada uno, enfrentados desde el centro (no es una
// probabilidad: barras en la tinta del texto, no en oro).
function htmlGolesEsperados(p) {
  const tope = Math.max(3, p.xg_local, p.xg_visita);
  const ancho = (v) => (Math.min(v, tope) / tope * 100).toFixed(1) + "%";
  return '<div class="xg" role="img" aria-label="' + esc("Goles esperados: " + cortoDe(p, "local") + " " + f2(p.xg_local)
      + ", " + cortoDe(p, "visita") + " " + f2(p.xg_visita)) + '">'
    + '<b class="num">' + f2(p.xg_local) + '</b><span class="xg-b izq"><i style="width:' + ancho(p.xg_local) + '"></i></span>'
    + '<span class="xg-b der"><i style="width:' + ancho(p.xg_visita) + '"></i></span><b class="num">' + f2(p.xg_visita) + '</b></div>'
    + '<div class="xg-ley" aria-hidden="true"><span>' + esc(cortoDe(p, "local")) + '</span><span>' + esc(cortoDe(p, "visita")) + '</span></div>';
}

function htmlPorteriaCero(p) {
  return ["local", "visita"].filter(lado => typeof p["prob_cero_" + lado] === "number").map(lado => {
    const v = Math.round(p["prob_cero_" + lado]);
    return '<div class="cero"><span class="k">' + esc(cortoDe(p, lado)) + ' no encaja</span>'
      + '<span class="mini" aria-hidden="true"><i style="width:' + v + '%;' + estiloTramo(v) + '"></i></span>'
      + '<span class="cero-v"><b>' + v + ' %</b>' + htmlCuota(v) + '</span></div>';
  }).join("");
}

// Gana por 2 o más y gana sin recibir gol, de cada equipo: cuatro casillas, las dos
// de arriba por 2 o más. Salen de la rejilla de los goles, no de la del 1X2: nunca
// pasan del entero con que gana en la tabla (en 35.000 partidos de prueba no pasaba
// ni una vez, pero así no se contradicen a la vista).
function htmlComoGana(p) {
  const r = reparto(p);
  const tope = { local: r.l, visita: r.v };
  const cas = (lado, clave, que) => {
    const v = Math.min(Math.round(p[clave + lado]), tope[lado]);
    return '<span class="cas" role="group" style="' + estiloTramo(v) + '" aria-label="'
      + esc(cortoDe(p, lado) + " " + que.toLowerCase() + ": " + v + " %, cuota justa " + cuotaJusta(v)) + '">'
      + '<small aria-hidden="true">' + esc(cortoDe(p, lado)) + '</small><b aria-hidden="true">' + v + '</b>'
      + '<span class="que" aria-hidden="true">' + que + '</span>'
      + '<span aria-hidden="true">' + htmlCuota(v) + '</span></span>';
  };
  return '<div class="casillas dos">'
    + cas("local", "prob_gana2_", "Gana por 2 o más") + cas("visita", "prob_gana2_", "Gana por 2 o más")
    + cas("local", "prob_gana_cero_", "Gana sin recibir gol") + cas("visita", "prob_gana_cero_", "Gana sin recibir gol")
    + '</div>';
}

// "Menos de" es el complemento de "más de", del entero ya redondeado: cada barra suma 100.
function htmlMasMenos(p) {
  return '<div class="lineas"><div class="lin-cab" aria-hidden="true"><span></span><span>más</span><span>menos</span></div>'
    + [["1.5", p.prob_mas_15], ["2.5", p.prob_mas_25], ["3.5", p.prob_mas_35]].filter(l => typeof l[1] === "number").map(l => {
      const mas = Math.round(l[1]);
      return '<div class="lin"><span class="k">' + l[0] + '</span><div>'
        + htmlReparto([{ v: mas, nombre: "Más de " + l[0] }, { v: 100 - mas, nombre: "Menos de " + l[0] }])
        + '<div class="lin-cuotas">' + htmlCuota(mas) + htmlCuota(100 - mas) + '</div></div></div>';
    }).join("") + '</div>';
}

function htmlAmbosMarcan(p) {
  const si = Math.round(p.prob_ambos);
  return htmlReparto([{ v: si, nombre: "Sí" }, { v: 100 - si, nombre: "No" }])
    + '<div class="rep-ley dos" aria-hidden="true"><span><span class="nom"><span class="k">Sí</span></span><b>' + si + ' %</b>'
    + htmlCuota(si) + '</span>'
    + '<span><span class="nom"><span class="k">No</span></span><b>' + (100 - si) + ' %</b>' + htmlCuota(100 - si) + '</span></div>';
}

function htmlMarcadores(p) {
  return '<div class="marcs">' + p.marcadores.map((mk, i) => '<span class="marc' + (i === 0 ? " primero" : "") + '">'
    + '<b>' + mk[0] + "–" + mk[1] + '</b><small>' + Math.round(mk[2]) + ' %</small>' + htmlCuota(Math.round(mk[2]))
    + '</span>').join("") + '</div>';
}

function htmlAvisoMuestra(m) {
  return m.min < 4
    ? '<p class="aviso">' + ICONO_AVISO + '<span>Solo ' + m.min + ' partido' + (m.min === 1 ? "" : "s")
      + ' de liga en la muestra: la estimación tira hacia un equipo medio (o, si acaba de subir, hacia lo'
      + ' habitual de un ascendido).</span></p>'
    : "";
}

/** Lo que no es el pronóstico sino de dónde sale: apagado, al final. */
function htmlComoSeCalculo(p, m) {
  const ch = p.champions;
  const dato = (t, v) => '<div><dt>' + t + '</dt><dd>' + v + '</dd></div>';
  const muestraTxt = (ch ? "En su liga: " : "") + m.l + " partidos del local y " + m.v
    + " del visitante, de esta temporada y las dos anteriores";
  return '<section class="det-datos"><h2>Cómo se calculó</h2><dl>'
    + dato("Muestra", muestraTxt)
    + (p.calculado ? dato("Calculado", esc(haceCuanto(p.calculado))) : "")
    + dato("Cuota justa", "100 dividido por el %: lo que pagaría una apuesta si la casa no se quedara margen."
      + " Las casas pagan menos. Apostar es solo para mayores de 18 años.")
    + (ch ? dato("Nivel de liga", htmlNivelChampions(p)) : "")
    + (ch && ch.local && ch.local.partidos_cl !== undefined ? dato("En la Champions, frente a lo esperado", htmlHistorialChampions(p)) : "")
    + '</dl>' + (ch ? htmlNotaChampions() : "") + (conGoles(p) ? htmlNotaGoles(p) : "") + '</section>';
}

/** De qué liga sale cada equipo de la Champions y con qué nivel. */
function htmlNivelChampions(p) {
  const uno = (lado) => {
    const c = p.champions[lado] || {};
    return '<span class="nw">' + esc(cortoDe(p, lado)) + ": " + (c.liga ? esc(c.nombre_liga) : "otra liga")
      + " ×" + Number(c.factor).toFixed(2) + '</span>';
  };
  return uno("local") + ", " + uno("visita");
}

// Un multiplicador como porcentaje frente a lo esperado: 1.18 -> "+18 %", 0.85 -> "−15 %".
function frenteAEsperado(x) {
  const v = Math.round((Number(x) - 1) * 100);
  return (v > 0 ? "+" : v < 0 ? "−" : "±") + Math.abs(v) + " %";
}

/** El historial de cada equipo en la Champions (esta temporada y la anterior), uno por línea. */
function htmlHistorialChampions(p) {
  const uno = (lado) => {
    const c = p.champions[lado] || {};
    const n = c.partidos_cl || 0;
    return esc(cortoDe(p, lado)) + ": "
      + (n ? n + " partido" + (n === 1 ? "" : "s") + ', marca <span class="nw">' + frenteAEsperado(c.ataque_cl)
        + '</span> y encaja <span class="nw">' + frenteAEsperado(c.defensa_cl) + '</span>' : "sin partidos");
  };
  return uno("local") + "<br>" + uno("visita");
}

function htmlAvisoChampions(p, m) {
  const sinLiga = ["local", "visita"].filter(l => !(p.champions[l] || {}).liga);
  if (sinLiga.length) {
    const nombres = sinLiga.map(l => cortoDe(p, l)).join(" y ");
    const factor = Number(p.champions[sinLiga[0]].factor).toFixed(2);
    return '<p class="aviso">' + ICONO_AVISO + '<span>' + esc(nombres) + (sinLiga.length > 1 ? " juegan" : " juega")
      + ' en una liga que no está en el plan: sin datos de su liga, cuenta como un equipo medio de nivel ×' + factor
      + ', corregido con lo que haya jugado en la Champions.</span></p>';
  }
  return m.min < 4
    ? '<p class="aviso">' + ICONO_AVISO + '<span>Solo ' + m.min + ' partido' + (m.min === 1 ? "" : "s")
      + ' previo' + (m.min === 1 ? "" : "s") + ' en su liga: la estimación tira hacia la media de esa liga.</span></p>'
    : "";
}

function htmlNotaChampions() {
  return '<p class="nota-goles">En la Champions cada equipo se mide en su liga nacional (su fuerza de liga, '
    + 'atenuada), se ajusta por el nivel de esa liga y se corrige con sus partidos de Champions de esta temporada y '
    + 'la anterior: lo que marcó y encajó frente a lo esperado de un equipo de su liga contra esos mismos rivales. '
    + 'Medido con cuatro Champions (2022/23 a 2025/26, 628 partidos): acierta un 13 % mejor que no saber nada, y el '
    + 'historial suma algo más de medio punto a lo que daba la liga sola.' + htmlMedidaChampions() + '</p>';
}

/** La Champions medida aquí (la validación, con los datos de football-data), si ya está. */
function htmlMedidaChampions() {
  const det = G.validacion && G.validacion.estado === "listo" ? (G.validacion.ligas || {}).CL : null;
  if (!det || det.skill_score === undefined) return "";
  // la 2025/26 fue una de las cuatro con que se eligieron los parámetros (afinar_champions.py)
  const vista = det.temporada_evaluada <= 2025 ? ", una de esas cuatro" : "";
  return ' Medido aquí con la temporada ' + esc(String(det.temporada_evaluada)) + ' (' + det.partidos + ' partidos' + vista
    + '): ' + (det.skill_score > 0 ? '+' : '') + det.skill_score + ' % frente a no saber nada en el 1X2.';
}

/** Goles totales del partido, 0 a 5+: un histograma de seis barras con su valor
 *  encima. Son seis números y el valor ES el dato, así que van todos rotulados. */
function htmlGraficoGoles(p) {
  const rep = p.goles_reparto || [];
  if (rep.length !== 6) return "";
  const e = enterosQueSuman(rep);
  const max = Math.max(...rep);
  const etiquetas = ["0", "1", "2", "3", "4", "5+"];
  const alto = 56;
  const texto = etiquetas.map((k, i) => k + (k === "1" ? " gol " : " goles ") + e[i] + " %").join(", ");
  return '<div class="goles-graf" role="img" aria-label="' + esc("Goles en el partido: " + texto) + '">'
    + rep.map((v, i) => '<div class="gb' + (v === max ? " max" : "") + '"><span class="v">' + e[i] + '</span>'
      + '<i style="height:' + Math.max(2, Math.round(v / max * alto)) + 'px"></i>'
      + '<span class="k">' + etiquetas[i] + '</span></div>').join("")
    + '</div>';
}

/** Lo que hay que saber de estos números, con la medida de su liga si ya existe. */
function htmlNotaGoles(p) {
  let medida = "";
  const det = G.validacion && G.validacion.estado === "listo" ? (G.validacion.ligas || {})[p.liga_codigo] : null;
  const mk = det && det.mercados;
  if (mk && mk.mas_25 && mk.ambos) {
    const sk = v => (v > 0 ? "+" : "") + v;
    medida = " Medido en " + esc(p.liga) + " (temporada " + esc(det.temporada_evaluada) + "): skill "
      + sk(mk.mas_25.skill_score) + " en más de 2.5 y " + sk(mk.ambos.skill_score)
      + " en ambos marcan, frente a " + sk(det.skill_score) + " en el 1X2.";
  }
  return '<p class="nota-goles">Más/menos, ambos marcan, porterías a cero, cómo gana y marcadores salen de una misma'
    + ' rejilla de marcadores, con el total de goles esperados acercado a la media de la liga y el reparto entre los dos'
    + ' equipos del 1X2: el modelo exagera cuántos goles habrá, pero no quién los marca. Cuántos'
    + ' goles habrá (más/menos, ambos marcan) apenas se predice mejor que con la media de la liga: tómalo como'
    + ' orientación. Quién gana por 2 o más, o sin recibir gol, se predice casi tan bien como el 1X2.'
    + medida + '</p>';
}

/**
 * Pinta bloques tocando el DOM lo mínimo: cada bloque lleva id y huella, y si la
 * huella no cambió no se toca. Así no parpadea ni se pierde el scroll cuando entra
 * una tanda nueva de resultados.
 */
export function pintarBloques(cont, items) {
  const vistos = new Set();
  items.forEach((it, i) => {
    vistos.add(it.id);
    let el = document.getElementById(it.id);
    if (!el) { el = document.createElement("div"); el.id = it.id; }
    if (el.dataset.huella !== it.huella) {
      el.dataset.huella = it.huella;
      el.className = it.clase;
      el.innerHTML = it.html;
    }
    if (cont.children[i] !== el) cont.insertBefore(el, cont.children[i] || null);
  });
  [...cont.children].forEach(el => { if (!vistos.has(el.id)) el.remove(); });
}

export function bloquesDePartidos(partidos, ctx) {
  return partidos.map(p => {
    const abierto = abiertos.has(String(p.id));
    return {
      id: "p-" + p.id,
      huella: JSON.stringify(p) + "|" + JSON.stringify(ctx) + "|" + abierto + "|" + escudosRotos.size + "|" + G.versionFav
        + "|" + versionAvisos + "|" + (abierto ? G.versionPorra : 0) + "|" + (G.porra.elegidos[p.id] || "")
        + "|" + (abierto ? huellaPrevia(p.id) : ""),
      clase: "partido" + (p.pendiente ? " pendiente" : ""),
      conDia: !!ctx.conDia,
      html: htmlFila(p, ctx, abierto),
    };
  });
}

export function bloqueGrupo(clave, texto, cuenta, codLiga, clase) {
  return {
    id: "g-" + clave,
    huella: texto + "|" + cuenta + "|" + (codLiga || ""),
    clase: "grupo" + (clase ? " " + clase : ""),
    html: '<span class="g-nom" role="heading" aria-level="2">' + (codLiga === FAV ? htmlInsigniaFav() : codLiga ? htmlInsignia(codLiga) : "")
      + '<span class="txt">' + esc(texto) + '</span>'
      + '<span class="cuenta">' + cuenta + " partido" + (cuenta === 1 ? "" : "s") + '</span>'
      + (codLiga && codLiga !== FAV ? htmlMarcaPocoFiable(codLiga, texto) : "") + '</span>'
      + '<span class="g-col">1</span><span class="g-col">X</span><span class="g-col">2</span>',
  };
}
