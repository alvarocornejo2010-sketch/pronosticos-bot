// Los elementos fijos de la página (index.html) y $, el atajo para buscarlos. Sin
// imports: lo usan otros módulos mientras se cargan, así que tiene que cargarse antes
// que ninguno.
export const $ = (id) => document.getElementById(id);
export const app = document.querySelector(".app");
export const vista = $("vista");
export const fechasEl = $("fechas");
export const bandaEl = $("banda");
export const tiraLigasEl = $("tira-ligas");
export const ordenEl = $("orden");
export const tituloEl = $("titulo-vista");
export const centroEl = document.querySelector(".centro");
// En escritorio sobra sitio para toda la ventana de golpe; en el móvil se abre en el primer día.
export const mqEscritorio = window.matchMedia("(min-width: 880px)");
export const limpiarHueco = $("limpiar-hueco");
export const paneLigas = $("pane-ligas");
export const panePan = $("pane-panorama");
export const proximosEl = $("proximos");
export const estadoBarra = $("estado-barra");
export const estadoCorto = $("estado-corto");
export const inputBuscar = $("buscador");
export const tip = $("tip");
