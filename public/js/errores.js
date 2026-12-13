// Los errores de la propia web van al panel de visitas (sección VISITAS, visitas.js): solo
// el tipo, el archivo (app.js o uno de js/) y la línea, nada del mensaje, que puede llevar
// datos de la página. Es el primer módulo que carga app.js, por si algo falla al arrancar;
// como mucho 3 por visita.
export const erroresWeb = [];
let erroresApuntados = 0;
function apuntarError(tipo, linea, archivo) {
  if (erroresApuntados++ < 3) erroresWeb.push(archivo ? { t: "error", k: tipo, a: archivo, l: linea } : { t: "error", k: tipo, l: linea });
}
window.addEventListener("error", (e) => {
  // app.js o uno de js/ (el servidor solo acepta los de su lista); no los de una extensión del navegador
  const archivo = ((e.filename || "").match(/^[^?#]*\/(app|js\/[a-z]+)\.js(\?|#|$)/) || [])[1];
  if (!archivo) return;
  const n = e.error && e.error.name;
  apuntarError(/^(TypeError|ReferenceError|RangeError|SyntaxError|URIError|EvalError|AggregateError)$/.test(n) ? n : "Error",
    e.lineno || 0, archivo.replace("js/", ""));
});
window.addEventListener("unhandledrejection", () => apuntarError("Promesa", 0));
