// La previa de un partido, para su detalle en la web: el cara a cara (los últimos
// enfrentamientos de liga entre los dos, en cualquier campo) y la forma del local
// jugando en casa y de la visita jugando fuera.
//
// /api/previa/123 se monta en cada petición con lo que ya hay en D1, sin pedir nada a
// la API: el partido (tabla partidos), las listas compactas de su liga de las tres
// temporadas que usa el modelo (partidos_liga "PD:previa2", "PD:previa" y "PD:actual":
// [día, local, visita, goles local, goles visita]) y la tabla de esa liga (documento
// tabla:PD) para los nombres de los rivales. Unos 30 KB de JSON: menos de 1 ms de CPU.
// La web lo pide solo al abrir el detalle. No va en /api/estado, que ya pesa ~100 KB.
//
// En la Champions la liga de cada equipo sale de las tablas (como en equipos.js): la
// forma de cada uno es la de su liga, y el cara a cara solo si los dos son de la misma.
// Un equipo que no está en ninguna tabla se queda sin forma. Un rival que ya no está en
// la tabla de hoy (un descendido) sale sin nombre. Solo en Cloudflare: en Render,
// /api/previa/... responde no_disponible.

import { CODIGOS_TORNEO, FORMATO_LISTAS } from "./config.js";

export const CARA_A_CARA = 6;   // los últimos enfrentamientos que enseña
export const FORMA_LADO = 5;    // y los últimos en casa del local y fuera de la visita
const TEMPORADAS = ["previa2", "previa", "actual"];   // de la más vieja a la más nueva

// La liga de cada equipo: la de la tabla que lo contiene (null si no está en ninguna).
const SQL_LIGA = `SELECT substr(d.clave, 7) AS liga FROM documentos d
  WHERE d.clave >= 'tabla:' AND d.clave < 'tabla;'
    AND EXISTS (SELECT 1 FROM json_each(d.valor, '$.equipos') e WHERE json_extract(e.value, '$.id') = ?1)
  LIMIT 1`;

// Día de las listas (días desde el 1/1/1970) a "2026-10-26".
export const fechaDeDia = (dia) => new Date(dia * 86400000).toISOString().slice(0, 10);

// Los partidos de liga de las tres temporadas, del más viejo al más nuevo. Las de otro
// formato (de antes de quitar los playoffs) no se leen, como en el modelo.
async function partidosDe(almacen, liga) {
  const db = almacen.db;
  const filas = await almacen.consultar(() => db.batch([
    ...TEMPORADAS.map((t) => db.prepare("SELECT valor FROM cache WHERE seccion = 'partidos_liga' AND clave = ?1")
      .bind(liga + ":" + t)),
    db.prepare("SELECT valor FROM documentos WHERE clave = ?1").bind("tabla:" + liga),
  ]));
  const out = [];
  for (const r of filas.slice(0, TEMPORADAS.length)) {
    const l = r.results[0] ? JSON.parse(r.results[0].valor) : null;
    if (l && l.formato === FORMATO_LISTAS && Array.isArray(l.partidos)) out.push(...l.partidos);
  }
  const tabla = filas[TEMPORADAS.length].results[0] ? JSON.parse(filas[TEMPORADAS.length].results[0].valor) : null;
  const nombres = new Map(((tabla && tabla.equipos) || []).map((e) => [e.id, e]));
  // las listas ya van por fecha; si una temporada se colara desordenada, el orden lo arregla
  out.sort((a, b) => a[0] - b[0]);
  return { partidos: out, nombres };
}

// Los últimos FORMA_LADO de un equipo en casa (enCasa) o fuera, con el formato de la forma
// de /api/equipo (htmlFormaEquipo en app.js).
export function formaLado(partidos, nombres, id, enCasa) {
  return partidos.filter((x) => x[enCasa ? 1 : 2] === id).slice(-FORMA_LADO).map(([dia, loc, vis, gl, gv]) => {
    const rival = nombres.get(enCasa ? vis : loc) || {};
    return { fecha: fechaDeDia(dia), local: enCasa, rival: rival.nombre ?? null, rival_corto: rival.corto ?? null,
      rival_escudo: rival.escudo ?? null, gf: enCasa ? gl : gv, gc: enCasa ? gv : gl };
  });
}

// Los últimos CARA_A_CARA entre los dos, del más nuevo al más viejo, y lo que sumó el
// local de hoy (G-E-P desde su punto de vista).
export function caraACara(partidos, local, visita) {
  const lista = partidos.filter((x) => (x[1] === local && x[2] === visita) || (x[1] === visita && x[2] === local))
    .slice(-CARA_A_CARA).reverse().map(([dia, loc, , gl, gv]) => ({ fecha: fechaDeDia(dia), en_casa: loc === local, gl, gv }));
  const resumen = { g: 0, e: 0, p: 0 };
  for (const x of lista) {
    const suyos = x.en_casa ? x.gl : x.gv, otros = x.en_casa ? x.gv : x.gl;
    resumen[suyos > otros ? "g" : suyos === otros ? "e" : "p"] += 1;
  }
  return { partidos: lista, resumen };
}

export async function apiPrevia(almacen, id) {
  const db = almacen.db;
  const p = await almacen.consultar(() => db.prepare("SELECT liga, local_id, visita_id FROM partidos WHERE id = ?1")
    .bind(id).first());
  if (!p) return { estado: "no_encontrado", id, nota: "Ese partido no está en los partidos de la semana." };
  const { local_id: local, visita_id: visita } = p;

  // la liga de la que sale cada lado: la del partido, o en la Champions la de su tabla
  let ligaLocal = p.liga, ligaVisita = p.liga;
  if (CODIGOS_TORNEO.has(p.liga)) {
    const [a, b] = await almacen.consultar(() => db.batch([
      db.prepare(SQL_LIGA).bind(local), db.prepare(SQL_LIGA).bind(visita)]));
    ligaLocal = a.results[0] ? a.results[0].liga : null;
    ligaVisita = b.results[0] ? b.results[0].liga : null;
  }
  const datos = new Map();
  for (const liga of new Set([ligaLocal, ligaVisita])) if (liga) datos.set(liga, await partidosDe(almacen, liga));
  const vacio = { partidos: [], nombres: new Map() };
  const dl = datos.get(ligaLocal) || vacio, dv = datos.get(ligaVisita) || vacio;

  const comun = ligaLocal && ligaLocal === ligaVisita ? caraACara(dl.partidos, local, visita) : { partidos: [], resumen: null };
  return {
    estado: "listo", id, liga: p.liga, local_id: local, visita_id: visita,
    liga_local: ligaLocal, liga_visita: ligaVisita,
    cara_a_cara: comun.partidos, resumen: comun.partidos.length ? comun.resumen : null,
    forma_local: formaLado(dl.partidos, dl.nombres, local, true),
    forma_visita: formaLado(dv.partidos, dv.nombres, visita, false),
  };
}
