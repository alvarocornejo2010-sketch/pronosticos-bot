import { G } from "./base.js";
import { bandaEl, estadoBarra, estadoCorto } from "./dom.js";
import { ICONO_AVISO, ICONO_PAUSA } from "./iconos.js";
import { esc } from "./utilidades.js";

// ==========================================
// ESTADO
// ==========================================
export function haceCuanto(iso) {
  if (!iso) return "—";
  const min = Math.round((Date.now() - Date.parse(iso)) / 60000);
  if (min < 1) return "hace un momento";
  if (min < 60) return "hace " + min + " min";
  const h = Math.floor(min / 60);
  return "hace " + h + " h";
}

export function pintarEstado() {
  const e = G.datos.estado;
  const total = G.datos.total || 0, pend = G.datos.pendientes || 0, hechos = total - pend;
  const modo = e === "actualizando" || e === "sin_datos" ? "trabajando"
    : e === "parcial" ? "pausa" : e === "error" ? "error" : "reposo";
  // actualizando sin ninguno sin números: rehace predicciones caducadas, y mientras
  // tanto se ven las de antes (no hay nada "por calcular")
  const recalculo = e === "actualizando" && total > 0 && !pend;
  const texto = recalculo ? "Actualizando números"
    : { actualizando: "Calculando", parcial: "En pausa", listo: "Al día", error: "Error",
        sin_datos: "Esperando la primera actualización", sin_partidos: "Sin partidos en la ventana" }[e] || e;

  // móvil: un punto y lo esencial
  estadoCorto.dataset.modo = modo;
  estadoCorto.querySelector(".txt").textContent = total && pend ? hechos + "/" + total : recalculo ? "Actualizando" : texto;

  // escritorio: barra de estado a lo editor de código
  let seg = '<span title="' + esc(e === "parcial"
      ? "Se agotó el presupuesto de peticiones de esta pasada; la siguiente sigue por donde se quedó." : texto) + '">'
    + '<span class="punto"></span>' + esc(texto) + (e === "parcial" ? ", faltan " + pend : "") + '</span>';
  if (e === "error") {
    seg += '<span class="err">' + ICONO_AVISO + esc("La última actualización falló: " + (G.datos.error || "sin detalle")
      + (total ? ". Se ven los números de la pasada anterior." : ".")) + '</span>';
  }
  if (total) {
    seg += '<span><b>' + hechos + '</b> de <b>' + total + '</b> calculados'
      + (pend ? '<span class="medidor"><i style="width:' + (100 * hechos / total) + '%"></i></span>' : "") + '</span>';
  }
  if (typeof G.datos.requests_gastadas === "number") {
    seg += '<span><b>' + G.datos.requests_gastadas + '</b> peticiones en la última pasada</span>';
  }
  if (G.datos.ultima_actualizacion) seg += '<span>Actualizado ' + esc(haceCuanto(G.datos.ultima_actualizacion)) + '</span>';
  seg += '<span class="der">Datos de football-data.org</span><span><a href="/privacidad">Privacidad</a></span>'
    + '<span><kbd>/</kbd> buscar</span>';
  estadoBarra.dataset.modo = modo;
  if (estadoBarra.dataset.huella !== seg) { estadoBarra.dataset.huella = seg; estadoBarra.innerHTML = seg; }

  // móvil: la pausa y el error necesitan su línea, que no hay barra de estado
  let banda = "";
  if (e === "parcial") {
    banda = ICONO_PAUSA + '<span><b>Faltan ' + pend + ' por calcular.</b> Entran en la próxima pasada.</span>';
  } else if (e === "error" && total) {   // sin ningún partido, el error ya ocupa el centro
    banda = ICONO_AVISO + '<span><b>La última actualización falló.</b> ' + esc(G.datos.error || "sin detalle") + '. Se ven los números de la pasada anterior.</span>';
  }
  bandaEl.hidden = !banda;
  bandaEl.className = "banda" + (e === "error" ? " error" : "");
  if (bandaEl.dataset.huella !== banda) { bandaEl.dataset.huella = banda; bandaEl.innerHTML = banda; }
}
