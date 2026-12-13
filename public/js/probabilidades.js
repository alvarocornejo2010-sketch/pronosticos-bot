import { G } from "./base.js";
import { siglaDe } from "./utilidades.js";

// ==========================================
// PROBABILIDADES
// ==========================================
export function favorito(p) { return Math.max(p.prob_local, p.prob_empate, p.prob_visita); }

/** Los enteros que se enseñan, sumando 100 exacto. Redondear cada uno por su
 *  cuenta da un 54+24+23 = 101 que canta a la vista. Reparto por resto mayor. */
export function enterosQueSuman(bruto) {
  const enteros = bruto.map(Math.floor);
  let faltan = 100 - enteros.reduce((a, b) => a + b, 0);
  const porResto = bruto.map((v, i) => ({ i: i, resto: v - Math.floor(v) })).sort((a, b) => b.resto - a.resto);
  for (let k = 0; k < porResto.length && faltan > 0; k++, faltan--) enteros[porResto[k].i]++;
  return enteros;
}
export function reparto(p) {
  const e = enterosQueSuman([p.prob_local, p.prob_empate, p.prob_visita]);
  return { l: e[0], x: e[1], v: e[2] };
}
/** Los mercados de goles llegaron después: una predicción guardada antes no los trae. */
export function conGoles(p) { return p.prob_mas_25 !== undefined && p.prob_ambos !== undefined; }

export function veredictoDe(p) {
  const o = [{ signo: "1", valor: p.prob_local }, { signo: "X", valor: p.prob_empate }, { signo: "2", valor: p.prob_visita }];
  return o.reduce((a, b) => (b.valor > a.valor ? b : a));
}

/** El % del favorito tal como sale en la tabla (del reparto que suma 100), para
 *  que la casilla de los próximos y la de los más claros digan lo mismo. */
export function pctFavorito(p) {
  const r = reparto(p), g = veredictoDe(p).signo;
  return g === "1" ? r.l : g === "2" ? r.v : r.x;
}

/** Quién es el favorito, en tres letras: la sigla del equipo o "X" si es el empate. */
export function siglaFavorito(p) {
  const g = veredictoDe(p).signo;
  return g === "1" ? siglaDe(p, "local") : g === "2" ? siglaDe(p, "visita") : "X";
}

export const ORDENES = {
  hora:    { etiqueta: "Hora",    fn: (a, b) => a.utcDate.localeCompare(b.utcDate) },
  claros:  { etiqueta: "Claros",  fn: (a, b) => favorito(b) - favorito(a) },
  renidos: { etiqueta: "Reñidos", fn: (a, b) => favorito(a) - favorito(b) },
};

export function ordenar(lista) {
  if (G.orden === "hora") return [...lista].sort(ORDENES.hora.fn);
  const con = lista.filter(p => !p.pendiente).sort(ORDENES[G.orden].fn);
  const sin = lista.filter(p => p.pendiente).sort(ORDENES.hora.fn);
  return [...con, ...sin];
}
