import { esFavorito, estiloTramo, htmlInsignia, tramo } from "./base.js";
import { panePan, proximosEl } from "./dom.js";
import { ICONO_ESTRELLA_LLENA } from "./iconos.js";
import { cortoDe, diaCorto, esc, htmlEscudo } from "./utilidades.js";
import { favorito, pctFavorito, siglaFavorito, veredictoDe } from "./probabilidades.js";
import { htmlTableroPorra } from "./porra.js";
import { htmlResultados, htmlSemana } from "./ligas.js";

// ==========================================
// TABLERO PANORAMA
// ==========================================
/** Los ocho favoritos más claros de la ventana, de más a menos. */
function htmlClaros(todos) {
  const con = todos.filter(p => !p.pendiente).sort((a, b) => favorito(b) - favorito(a)).slice(0, 8);
  if (!con.length) return "";
  return '<section class="modulo m-claros"><h2>Los más claros <span class="meta">de la semana</span></h2><div class="claros">'
    + con.map(p => {
        const g = veredictoDe(p).signo;
        const n = pctFavorito(p);
        const quien = g === "1" ? cortoDe(p, "local") : g === "2" ? cortoDe(p, "visita") : "Empate";
        const contra = g === "1" ? "en casa contra " + cortoDe(p, "visita")
          : g === "2" ? "fuera, contra " + cortoDe(p, "local")
          : cortoDe(p, "local") + " – " + cortoDe(p, "visita");
        const cuando = (p.dia === "Hoy" || p.dia === "Mañana" ? p.dia : p.dia.slice(0, 3)) + " " + p.hora;
        return '<button class="claro" data-fecha="' + esc(p.fecha) + '" data-id="' + esc(p.id) + '"'
          + ' aria-label="' + esc(quien + " " + n + " %, " + contra + ". " + p.liga + ", " + cuando) + '">'
          + '<span class="casilla" style="' + estiloTramo(n) + '">' + n + '</span>'
          + '<span class="txt"><span class="quien">' + esc(quien) + '</span><span class="contra">' + esc(contra) + '</span></span>'
          + '<span class="cuando">' + htmlInsignia(p.liga_codigo) + '<span>' + esc(cuando) + '</span></span></button>';
      }).join("")
    + '</div></section>';
}

function htmlHistograma(todos) {
  const vals = todos.filter(p => !p.pendiente).map(p => favorito(p));
  if (vals.length < 3) return "";
  // tramos iguales de 5 puntos; el último, abierto
  const bordes = [30, 35, 40, 45, 50, 55, 60, 65, 70, 75, 80];
  const cuenta = bordes.map(() => 0);
  vals.forEach(v => {
    let i = bordes.length - 1;
    while (i > 0 && v < bordes[i]) i--;
    cuenta[i]++;
  });
  const max = Math.max(...cuenta);
  const iMax = cuenta.indexOf(max);
  const ord = [...vals].sort((a, b) => a - b);
  const mediana = ord.length % 2 ? ord[(ord.length - 1) / 2] : (ord[ord.length / 2 - 1] + ord[ord.length / 2]) / 2;
  const barras = cuenta.map((c, i) => {
    const rango = i === bordes.length - 1 ? bordes[i] + " % o más" : bordes[i] + "–" + bordes[i + 1] + " %";
    const txt = rango + "\n" + c + " partido" + (c === 1 ? "" : "s");
    return '<button class="' + (i === iMax ? "max" : "") + '" data-tip="' + esc(txt) + '" aria-label="' + esc(txt.replace("\n", ": ")) + '">'
      + (i === iMax ? '<span class="etq">' + c + '</span>' : "")
      + '<i style="--bg:' + tramo(bordes[i]).bg + ';height:' + (max ? c / max * 96 : 0) + 'px"></i></button>';
  }).join("");
  const eje = bordes.map((b, i) => '<span>' + (i % 2 === 0 ? (i === bordes.length - 1 ? "80+" : b) : "") + '</span>').join("");
  return '<section class="modulo m-confianza"><h2>Confianza del favorito <span class="meta">mediana ' + Math.round(mediana) + ' %</span></h2>'
    + '<div class="histo">' + barras + '</div><div class="histo-eje" aria-hidden="true">' + eje + '</div>'
    + '<p class="nota">Cuántos partidos tienen un favorito de cada fuerza. A la izquierda, los que son casi una moneda al aire.</p></section>';
}

export function pintarPanorama(todos, ruta) {
  const html = htmlClaros(todos) + htmlTableroPorra() + htmlHistograma(todos) + htmlSemana() + htmlResultados();
  if (panePan.dataset.huella === html) return;
  panePan.dataset.huella = html;
  panePan.innerHTML = html;
}

// ==========================================
// MARCADOR DE PRÓXIMOS
// ==========================================
function cuentaAtras(p) {
  const min = Math.round((Date.parse(p.utcDate) - Date.now()) / 60000);
  if (min < 1) return "ahora";
  if (min < 60) return "en " + min + " min";
  if (min < 24 * 60) return "en " + Math.round(min / 60) + " h, " + p.hora;
  return diaCorto(p.dia) + " " + p.hora;
}

export function pintarProximos(todos) {
  const ahora = Date.now();
  // los de tus equipos primero; luego, por hora
  const prox = todos.filter(p => Date.parse(p.utcDate) > ahora)
    .sort((a, b) => (esFavorito(b) - esFavorito(a)) || a.utcDate.localeCompare(b.utcDate)).slice(0, 10);
  const html = prox.length ? '<span class="rotulo-cinta">Próximos</span>' + prox.map(p => {
    const n = p.pendiente ? null : pctFavorito(p);
    const fav = p.pendiente
      ? '<span class="p-fav nada" aria-hidden="true">—</span>'
      : '<span class="p-fav" style="' + estiloTramo(n) + '"><span class="s">' + esc(siglaFavorito(p)) + '</span>'
        + '<span class="v num">' + n + '</span></span>';
    const etiqueta = cortoDe(p, "local") + " contra " + cortoDe(p, "visita") + ", " + p.liga + ", " + cuentaAtras(p)
      + (p.pendiente ? ". Sin calcular todavía" : ". Favorito " + (siglaFavorito(p) === "X" ? "el empate" : siglaFavorito(p)) + ", " + n + " %");
    return '<button class="prox" data-fecha="' + esc(p.fecha) + '" data-id="' + esc(p.id) + '" aria-label="' + esc(etiqueta) + '">'
      + '<span class="p-cab">' + htmlInsignia(p.liga_codigo) + '<span>' + esc(cuentaAtras(p)) + '</span>'
      + (esFavorito(p) ? '<span class="sigo">' + ICONO_ESTRELLA_LLENA + '</span>' : "") + '</span>'
      + '<span class="p-eq">' + htmlEscudo(p.local_escudo, cortoDe(p, "local")) + '<span class="nom">' + esc(cortoDe(p, "local")) + '</span></span>'
      + '<span class="p-eq">' + htmlEscudo(p.visita_escudo, cortoDe(p, "visita")) + '<span class="nom">' + esc(cortoDe(p, "visita")) + '</span></span>'
      + fav + '</button>';
  }).join("") : "";
  if (proximosEl.dataset.huella === html) return;
  proximosEl.dataset.huella = html;
  proximosEl.innerHTML = html;
}
