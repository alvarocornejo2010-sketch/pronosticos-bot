// exigirSecreto (worker/secreto.js) sin Worker: de dónde sale el secreto, el freno antes de
// comparar, el mínimo de 32 caracteres y el aviso de ?token=. La prueba de punta a punta,
// contra wrangler dev, es pruebas/secreto.py.
// Uso: node pruebas/secreto.mjs
import assert from "node:assert/strict";
import { timingSafeEqual } from "node:crypto";
import { AVISO_URL, MIN_SECRETO, exigirSecreto, secretoDe, secretoValido } from "../worker/secreto.js";

// crypto.subtle.timingSafeEqual es de Workers; en Node, la de node:crypto (la misma comparación)
crypto.subtle.timingSafeEqual ??= (a, b) => timingSafeEqual(new Uint8Array(a), new Uint8Array(b));

const BUENO = "s".repeat(MIN_SECRETO);
const json = (obj, status = 200) => new Response(JSON.stringify(obj), { status });
const peticion = (ruta, cab = {}) => {
  const url = new URL("https://ejemplo.test" + ruta);
  return [new Request(url, { headers: { "CF-Connecting-IP": "203.0.113.9", ...cab } }), url];
};
// un FRENO de mentira: apunta cada clave y deja pasar las `deja` primeras
const freno = (deja = Infinity) => {
  const claves = [];
  return { claves, limit: async ({ key }) => { claves.push(key); return { success: claves.length <= deja }; } };
};
const comprobar = async (ruta, cab, env) => {
  const [req, url] = peticion(ruta, cab);
  const { no, aviso } = await exigirSecreto(req, url, env, json);
  return { status: no ? no.status : 200, aviso, no };
};

// de dónde sale: la cabecera manda sobre ?token=; otro esquema no vale
assert.deepEqual(secretoDe(...peticion("/x?token=abc", { Authorization: "Bearer def" })), { secreto: "def", enUrl: false });
assert.deepEqual(secretoDe(...peticion("/x?token=abc", { Authorization: "Basic def" })), { secreto: "abc", enUrl: true });
assert.deepEqual(secretoDe(...peticion("/x", { Authorization: "bearer   def  " })), { secreto: "def", enUrl: false });
assert.deepEqual(secretoDe(...peticion("/x", { Authorization: "Bearer a b" })), { secreto: null, enUrl: false });
assert.deepEqual(secretoDe(...peticion("/x")), { secreto: null, enUrl: false });

// comparar: igual, distinto, y uno de menos de 32 cuenta como no puesto
assert.equal(await secretoValido(BUENO, BUENO), true);
assert.equal(await secretoValido(BUENO + "x", BUENO), false);
assert.equal(await secretoValido(null, BUENO), false);
assert.equal(await secretoValido("corto", "corto"), null);
assert.equal(await secretoValido("s".repeat(31), "s".repeat(31)), null);
assert.equal(await secretoValido(BUENO, undefined), null);

let env = { UPDATE_SECRET: BUENO, FRENO: freno() };
assert.deepEqual((await comprobar("/x", { Authorization: "Bearer " + BUENO }, env)).aviso, null);
assert.equal((await comprobar("/x", { Authorization: "Bearer " + BUENO }, env)).status, 200);
assert.equal((await comprobar("/x?token=" + BUENO, {}, env)).aviso, AVISO_URL);
assert.equal((await comprobar("/x", { Authorization: "Bearer otro" }, env)).status, 403);
const sin = await comprobar("/x", {}, env);
assert.equal(sin.status, 401);
assert.match(sin.no.headers.get("WWW-Authenticate"), /^Bearer /);
assert.ok(env.FRENO.claves.every((k) => k === "secreto:203.0.113.9"), env.FRENO.claves);
assert.equal(env.FRENO.claves.length, 4, "la petición sin secreto no pasa por el freno");

// el freno va antes de comparar: frenado, 429 aunque el secreto sea el bueno
env = { UPDATE_SECRET: BUENO, FRENO: freno(5) };
for (let i = 0; i < 5; i++) assert.equal((await comprobar("/x", { Authorization: "Bearer " + BUENO }, env)).status, 200);
const frenada = await comprobar("/x", { Authorization: "Bearer " + BUENO }, env);
assert.equal(frenada.status, 429);
assert.equal(frenada.no.headers.get("Retry-After"), "60");
// y si el secreto no está puesto, también frena antes (el 503 no dice nada a quien prueba)
assert.equal((await comprobar("/x", { Authorization: "Bearer " + BUENO }, { UPDATE_SECRET: "corto", FRENO: freno(0) })).status, 429);

// un secreto de menos de 32 caracteres: 503, con cómo cambiarlo
const corto = await comprobar("/x", { Authorization: "Bearer corto" }, { UPDATE_SECRET: "corto" });
assert.equal(corto.status, 503);
assert.match(JSON.parse(await corto.no.text()).error, /32 caracteres o más/);

// sin el binding (o sin IP) no frena: el secreto sigue comprobándose
assert.equal((await comprobar("/x", { Authorization: "Bearer " + BUENO }, { UPDATE_SECRET: BUENO })).status, 200);
assert.equal((await comprobar("/x", { Authorization: "Bearer mal" }, { UPDATE_SECRET: BUENO })).status, 403);

console.log("secreto: de la cabecera antes que de ?token=, el freno antes de comparar, 32 caracteres o más y el aviso de ?token=");
