// Comprueba la firma del registro de npm de cada paquete de package-lock.json.
// Sustituye a `npm audit signatures`, que desde la sesión no funciona (no llega a la CDN
// de Sigstore). Por cada paquete: que su integrity es la del registro y que la firma
// del registro (dist.signatures, ECDSA sobre "nombre@versión:integrity") vale con sus
// claves públicas. No mira la procedencia (Sigstore). Ver "Dependencias" en docs/seguridad.md.
// Uso: node pruebas/firmas_npm.mjs [package-lock.json]
import { readFileSync } from "node:fs";
import { createVerify } from "node:crypto";
const lock = JSON.parse(readFileSync(process.argv[2] || "package-lock.json", "utf8"));
const R = "https://registry.npmjs.org";
const claves = (await (await fetch(R + "/-/npm/v1/keys")).json()).keys;
let ok = 0, mal = [];
const ents = Object.entries(lock.packages).filter(([p]) => p);
await Promise.all(ents.map(async ([ruta, info]) => {
  const nombre = info.name || ruta.split("node_modules/").pop();
  const v = info.version;
  const d = (await (await fetch(`${R}/${nombre.replace("/", "%2f")}/${v}`)).json()).dist;
  if (d.integrity !== info.integrity) { mal.push(`${nombre}@${v}: integrity distinta del lock`); return; }
  const sigs = d.signatures || [];
  const bien = sigs.some(s => {
    const k = claves.find(k => k.keyid === s.keyid); if (!k) return false;
    const pem = `-----BEGIN PUBLIC KEY-----\n${k.key}\n-----END PUBLIC KEY-----`;
    return createVerify("SHA256").update(`${nombre}@${v}:${d.integrity}`).verify(pem, s.sig, "base64");
  });
  bien ? ok++ : mal.push(`${nombre}@${v}: sin firma válida`);
}));
console.log(`${ok} de ${ents.length} paquetes con la firma del registro de npm válida`);
for (const m of mal) console.log("MAL", m);
process.exit(mal.length ? 1 : 0);
