// El panel de visitas (/visitas): pide el panel con el secreto en la cabecera
// Authorization y lo pinta en esta misma página. El secreto no se guarda en ningún
// sitio (ni localStorage ni cookie): vive en el campo hasta que se manda y luego se
// borra de él. Ver worker/secreto.js y "Visitas" en docs/visitas.md.
"use strict";

const MENSAJES = {
  401: "Falta el secreto.",
  403: "Ese no es el secreto.",
  429: "Demasiados intentos desde esta conexión: espera un minuto.",
  503: "El secreto no está puesto en Cloudflare, o tiene menos de 32 caracteres.",
};

async function ver(evento) {
  evento.preventDefault();
  const campo = document.getElementById("secreto");
  const boton = document.querySelector("#entrada button");
  const error = document.getElementById("error");
  const secreto = campo.value.trim();
  if (!secreto) return;
  boton.disabled = true;
  error.textContent = "";
  try {
    const r = await fetch("/visitas", {
      headers: { Authorization: "Bearer " + secreto, Accept: "text/html" },
      cache: "no-store", credentials: "omit", redirect: "error",
    });
    if (!r.ok) {
      error.textContent = MENSAJES[r.status] || `No se pudo abrir el panel (HTTP ${r.status}).`;
      return;
    }
    campo.value = "";
    // El panel lo escribe el Worker con todo lo de fuera ya escapado; DOMParser no
    // ejecuta nada, y la CSP de esta página no deja guiones en línea.
    const doc = new DOMParser().parseFromString(await r.text(), "text/html");
    const estilo = doc.querySelector("style");
    if (estilo) document.querySelector("style").textContent = estilo.textContent;
    document.title = doc.title;
    document.body.replaceWith(document.adoptNode(doc.body));
  } catch {
    error.textContent = "No se pudo abrir el panel: comprueba la conexión.";
  } finally {
    boton.disabled = false;
  }
}

document.addEventListener("DOMContentLoaded", () => {
  document.getElementById("entrada").addEventListener("submit", ver);
  document.getElementById("secreto").focus();
});
