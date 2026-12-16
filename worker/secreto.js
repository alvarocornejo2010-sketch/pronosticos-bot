// @ts-check
// UPDATE_SECRET: el secreto de las rutas del dueño (/actualizar, /validar, /visitas y
// /api/visitas). Va en la cabecera Authorization: Bearer <secreto>; en la URL
// (?token=...) quedaba en el historial del navegador y en los Logs de Cloudflare, que
// apuntan la URL entera de cada petición. ?token= aún vale, con un aviso, hasta que se
// quite en otra PR.
//
// - El freno por IP (frenado en cuentas.js, el binding FRENO: 5 por minuto desde una
//   misma IP, con su propia clave) va ANTES de comparar: probar secretos en bucle da 429
//   sin llegar a compararlos. Cuenta toda petición que trae un secreto, bueno o malo.
// - Se compara en tiempo constante, como hmac.compare_digest: los dos SHA-256 miden
//   siempre lo mismo.
// - El secreto tiene que medir 32 caracteres o más (MIN_SECRETO): uno más corto se
//   trata como si no estuviera puesto (503, con cómo cambiarlo).
// - Nada de aquí escribe el secreto, la URL ni las cabeceras en los logs (console.*).
//   Los Logs de Cloudflare tapan Authorization por su cuenta; ?token= no lo tapan.

import { frenado } from "./cuentas.js";

export const MIN_SECRETO = 32;
export const AVISO_URL = "El secreto en la URL (?token=) deja de valer pronto: queda en el historial "
  + "del navegador y en los Logs. Mándalo en la cabecera Authorization: Bearer <secreto> "
  + "(curl -H \"Authorization: Bearer $UPDATE_SECRET\" ...).";
const SIN_SECRETO = `falta el secreto UPDATE_SECRET (${MIN_SECRETO} caracteres o más) en Cloudflare: `
  + "Workers & Pages → pronosticos-bot → Settings → Variables and Secrets";

/**
 * true si coinciden; null si el secreto no está puesto o es demasiado corto.
 * @param {string | null} recibido @param {string | undefined} secreto
 */
export async function secretoValido(recibido, secreto) {
  if (!secreto || secreto.length < MIN_SECRETO) return null;
  const cod = new TextEncoder();
  const [a, b] = await Promise.all([
    crypto.subtle.digest("SHA-256", cod.encode(recibido || "")),
    crypto.subtle.digest("SHA-256", cod.encode(secreto)),
  ]);
  return crypto.subtle.timingSafeEqual(a, b);
}

/**
 * El secreto que trae la petición y de dónde: la cabecera manda sobre ?token=.
 * @param {Request} request @param {URL} url
 * @returns {{ secreto: string | null, enUrl: boolean }}
 */
export function secretoDe(request, url) {
  const m = /^Bearer[ \t]+(\S+)[ \t]*$/i.exec(request.headers.get("Authorization") || "");
  if (m) return { secreto: m[1], enUrl: false };
  const t = url.searchParams.get("token");
  return t ? { secreto: t, enUrl: true } : { secreto: null, enUrl: false };
}

/**
 * Comprueba el secreto. Si no vale, `no` es el error (401, 403, 429 o 503) en JSON;
 * si vale y llegó en la URL, `aviso` lleva el texto que hay que enseñar.
 * @param {Request} request @param {URL} url @param {Partial<Env> & {UPDATE_SECRET?: string}} env
 * @param {(obj: unknown, status?: number) => Response} json
 * @returns {Promise<{ no: Response | null, aviso: string | null }>}
 */
export async function exigirSecreto(request, url, env, json) {
  const { secreto, enUrl } = secretoDe(request, url);
  if (secreto === null) {
    const r = json({ error: "falta el secreto: cabecera Authorization: Bearer <UPDATE_SECRET>" }, 401);
    r.headers.set("WWW-Authenticate", 'Bearer realm="pronosticos-bot"');
    return { no: r, aviso: null };
  }
  if (await frenado(env, request, "secreto")) {
    const r = json({ error: "demasiados intentos desde esta conexión: espera un minuto" }, 429);
    r.headers.set("Retry-After", "60");
    return { no: r, aviso: null };
  }
  const ok = await secretoValido(secreto, env.UPDATE_SECRET);
  if (ok === null) return { no: json({ error: SIN_SECRETO }, 503), aviso: null };
  if (!ok) return { no: json({ error: "secreto inválido" }, 403), aviso: null };
  return { no: null, aviso: enUrl ? AVISO_URL : null };
}

