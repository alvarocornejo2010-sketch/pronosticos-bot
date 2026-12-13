import { porDias } from "./utilidades.js";
import { render } from "./render.js";

// ==========================================
// RUTAS
//   #/                    el primer día con partidos
//   #/dia/2026-09-12      un día, todas las ligas
//   #/semana              toda la ventana
//   #/liga/PD             una liga entera
//   #/liga/PD/2026-09-12  una liga, un día
//   #/favoritos           los partidos de los equipos que sigues
//   #/equipo/86           la página de un equipo (sección EQUIPO)
//   #/resultados[/2026-10-26]  lo que dijo la web de cada partido de una semana (sección RESULTADOS)
//   #/porra               lo que eligió quien tiene cuenta, contra la web (sección PORRA)
// ==========================================
// Un enlace mal escrito (#/liga/%E0) no tiene que tumbar la página.
function decodificar(s) { try { return decodeURIComponent(s); } catch (e) { return s; } }
export function leerRuta() {
  const t = (location.hash || "#/").replace(/^#\/?/, "").split("/").filter(Boolean);
  if (t[0] === "liga" && t[1] && t[2] === "tabla") return { vista: "liga", liga: decodificar(t[1]), fecha: null, tabla: true };
  if (t[0] === "liga" && t[1]) return { vista: "liga", liga: decodificar(t[1]), fecha: t[2] || null };
  if (t[0] === "dia" && t[1]) return { vista: "dia", fecha: t[1] };
  if (t[0] === "semana") return { vista: "semana" };
  if (t[0] === "favoritos") return { vista: "favoritos" };
  if (t[0] === "equipo" && /^\d{1,9}$/.test(t[1] || "")) return { vista: "equipo", id: Number(t[1]) };
  if (t[0] === "porra") return { vista: "porra" };
  if (t[0] === "resultados") return { vista: "resultados", semana: /^\d{4}-\d{2}-\d{2}$/.test(t[1] || "") ? t[1] : null };
  return { vista: "inicio" };
}
// Se pinta en el acto: así quien navega (los más claros, los próximos) encuentra la
// fila ya en el DOM. El hashchange que llega después ve la misma ruta y no reconstruye nada.
export function irA(hash) {
  if (location.hash !== hash) location.hash = hash;
  render();
}

export function primerDia(todos) { const d = porDias(todos); return d.length ? d[0].fecha : ""; }
