// @ts-check
// Todo lo que datos.py guarda en disco (cache.json, data.json, validacion.json y
// validacion_cache/) vive aquí en D1, que no se borra con cada despliegue.

// El esquema se crea solo la primera vez que una consulta no encuentra su tabla,
// así una base nueva (o la local de `wrangler dev`) no necesita ningún paso a mano.
export const ESQUEMA = [
  // Lo que se baja de football-data.org, por secciones: ligas (media de la
  // temporada en curso), priors (ancla de la temporada anterior), partidos_liga
  // (los partidos de cada liga de las tres temporadas, compactos), fuerzas (las
  // de cada equipo, ajustadas con esos partidos), calendario (cuándo se bajó el
  // de cada competición) y liga_equipo (de qué liga es cada equipo de la Champions).
  // Y de football-data.co.uk, los tiros a puerta: tiros (cuándo se bajó el CSV de cada
  // liga y temporada) y tiros_filas (sus filas, que solo se leen al ajustar las fuerzas).
  `CREATE TABLE IF NOT EXISTS cache (
     seccion TEXT NOT NULL,
     clave   TEXT NOT NULL,
     valor   TEXT NOT NULL,
     PRIMARY KEY (seccion, clave))`,
  // El calendario de la ventana, un partido por fila, con su ficha (nombres,
  // hora, escudos) ya en JSON. orden desempata los que empiezan a la vez.
  `CREATE TABLE IF NOT EXISTS partidos (
     id        INTEGER PRIMARY KEY,
     liga      TEXT NOT NULL,
     utc       TEXT NOT NULL,
     fecha     TEXT NOT NULL,
     orden     INTEGER NOT NULL,
     local_id  INTEGER NOT NULL,
     visita_id INTEGER NOT NULL,
     base      TEXT NOT NULL)`,
  `CREATE INDEX IF NOT EXISTS partidos_por_fecha ON partidos (utc)`,
  // La última predicción publicada de cada partido. No se borra cuando el
  // partido empieza: es lo que dijo la web, y el registro en vivo (registro.js)
  // la mide contra el resultado real.
  // base: los datos del partido (hora, nombres, escudos) con los que se calculó;
  // si el calendario los cambia, la ficha se rehace sin recalcular los números.
  // (Va la última y con DEFAULT porque así quedó en producción: se añadió con ALTER TABLE.)
  `CREATE TABLE IF NOT EXISTS predicciones (
     id        INTEGER PRIMARY KEY,
     utc       TEXT NOT NULL,
     liga      TEXT NOT NULL,
     calculado TEXT NOT NULL,
     ficha     TEXT NOT NULL,
     base      TEXT NOT NULL DEFAULT '')`,
  `CREATE INDEX IF NOT EXISTS predicciones_por_fecha ON predicciones (utc)`,
  // Las de un equipo, por su nombre (como los favoritos), para su página (equipos.js):
  // sin ellos, cada visita recorrería todas las predicciones. Las consultas los piden
  // con INDEXED BY: si faltan (una base de antes), SQLite lo dice y se crean.
  `CREATE INDEX IF NOT EXISTS predicciones_por_local ON predicciones (json_extract(ficha, '$.local'))`,
  `CREATE INDEX IF NOT EXISTS predicciones_por_visita ON predicciones (json_extract(ficha, '$.visita'))`,
  // El marcador a los 90 minutos de cada partido con predicción, ya sumado al
  // registro en vivo (contado = 0 si la predicción no era de antes de empezar).
  `CREATE TABLE IF NOT EXISTS resultados (
     id        INTEGER PRIMARY KEY,
     liga      TEXT NOT NULL,
     utc       TEXT NOT NULL,
     gl        INTEGER NOT NULL,
     gv        INTEGER NOT NULL,
     contado   INTEGER NOT NULL,
     liquidado INTEGER NOT NULL)`,
  // Los últimos de una liga, para su página (ligas.js), que lo pide con INDEXED BY.
  `CREATE INDEX IF NOT EXISTS resultados_por_liga ON resultados (liga, utc)`,
  // Los de una semana, para el historial de aciertos (resultados.js), con INDEXED BY.
  `CREATE INDEX IF NOT EXISTS resultados_por_fecha ON resultados (utc)`,
  // Documentos enteros: lo que lee la web (estado), su resumen, la validación,
  // el registro en vivo, los pedidos de /actualizar y /validar y las temporadas
  // terminadas.
  `CREATE TABLE IF NOT EXISTS documentos (
     clave       TEXT PRIMARY KEY,
     valor       TEXT NOT NULL,
     actualizado INTEGER NOT NULL)`,
  // Candado para que dos pasadas no se pisen, y hora de la última petición a la
  // API para respetar las 10 por minuto también de una pasada a la siguiente.
  `CREATE TABLE IF NOT EXISTS candado (
     nombre TEXT PRIMARY KEY,
     hasta  INTEGER NOT NULL,
     dueno  TEXT NOT NULL DEFAULT '')`,
  // Las visitas, sumadas por día de Lima (visitas.js): una fila por contador, sin
  // nada de quién es quién. WITHOUT ROWID: la clave primaria es la propia tabla y
  // cada suma escribe una fila, no dos (la fila y su índice).
  `CREATE TABLE IF NOT EXISTS visitas (
     dia   TEXT NOT NULL,
     tipo  TEXT NOT NULL,
     clave TEXT NOT NULL,
     n     INTEGER NOT NULL,
     PRIMARY KEY (dia, tipo, clave)) WITHOUT ROWID`,
  // Las cuentas (cuentas.js): la cuenta, su usuario y contraseña (usuarios: el SHA-256
  // con sal de lo que manda el navegador, y los fallos seguidos), su correo si lo puso
  // (correos: con la misma contraseña pasada por PBKDF2 con el correo de sal, para
  // entrar con él; aún sin verificar), otras formas de entrar (accesos: los códigos de
  // la primera versión; mañana passkey o Google), sus sesiones (el SHA-256 del token
  // de la cookie) y los equipos que sigue. Horas en ms.
  `CREATE TABLE IF NOT EXISTS cuentas (
     id     TEXT PRIMARY KEY,
     creada INTEGER NOT NULL,
     vista  INTEGER NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS accesos (
     tipo   TEXT NOT NULL,
     clave  TEXT NOT NULL,
     cuenta TEXT NOT NULL,
     creado INTEGER NOT NULL,
     PRIMARY KEY (tipo, clave)) WITHOUT ROWID`,
  `CREATE INDEX IF NOT EXISTS accesos_por_cuenta ON accesos (cuenta)`,
  `CREATE TABLE IF NOT EXISTS sesiones (
     hash   TEXT PRIMARY KEY,
     cuenta TEXT NOT NULL,
     creada INTEGER NOT NULL,
     vista  INTEGER NOT NULL) WITHOUT ROWID`,
  `CREATE INDEX IF NOT EXISTS sesiones_por_cuenta ON sesiones (cuenta)`,
  `CREATE TABLE IF NOT EXISTS usuarios (
     usuario   TEXT PRIMARY KEY,
     cuenta    TEXT NOT NULL,
     sal       TEXT NOT NULL,
     hash      TEXT NOT NULL,
     creado    INTEGER NOT NULL,
     fallos    INTEGER NOT NULL,
     bloqueado INTEGER NOT NULL) WITHOUT ROWID`,
  `CREATE UNIQUE INDEX IF NOT EXISTS usuarios_por_cuenta ON usuarios (cuenta)`,
  `CREATE TABLE IF NOT EXISTS correos (
     correo     TEXT PRIMARY KEY,
     cuenta     TEXT NOT NULL,
     sal        TEXT NOT NULL,
     hash       TEXT NOT NULL,
     verificado INTEGER NOT NULL,
     creado     INTEGER NOT NULL) WITHOUT ROWID`,
  `CREATE UNIQUE INDEX IF NOT EXISTS correos_por_cuenta ON correos (cuenta)`,
  `CREATE TABLE IF NOT EXISTS favoritos (
     cuenta TEXT NOT NULL,
     equipo TEXT NOT NULL,
     creado INTEGER NOT NULL,
     PRIMARY KEY (cuenta, equipo)) WITHOUT ROWID`,
  // La porra contra el modelo (porra.js): lo que eligió cada cuenta (1, X o 2) en cada
  // partido, y cuándo.
  `CREATE TABLE IF NOT EXISTS porra (
     cuenta  TEXT NOT NULL,
     partido INTEGER NOT NULL,
     signo   TEXT NOT NULL,
     cuando  INTEGER NOT NULL,
     PRIMARY KEY (cuenta, partido)) WITHOUT ROWID`,
  // El apodo con que sale una cuenta en la clasificación de la porra (porra.js), si quiere
  // salir: el que escribió y su clave (sin tildes, mayúsculas ni signos), que no se repite.
  `CREATE TABLE IF NOT EXISTS apodos (
     cuenta TEXT PRIMARY KEY,
     clave  TEXT NOT NULL,
     apodo  TEXT NOT NULL,
     desde  INTEGER NOT NULL) WITHOUT ROWID`,
  `CREATE UNIQUE INDEX IF NOT EXISTS apodos_por_clave ON apodos (clave)`,
  // Los avisos de Mis equipos (avisos.js): cada navegador suscrito (su dirección en el
  // servicio de avisos, sus dos claves y los equipos que sigue, en JSON), qué avisos de
  // cada partido ya se pusieron en cola (para no repetirlos) y la cola de lo que falta
  // por mandar. Horas en ms.
  `CREATE TABLE IF NOT EXISTS suscripciones (
     id       INTEGER PRIMARY KEY,
     endpoint TEXT NOT NULL UNIQUE,
     p256dh   TEXT NOT NULL,
     auth     TEXT NOT NULL,
     equipos  TEXT NOT NULL,
     creada   INTEGER NOT NULL,
     vista    INTEGER NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS avisos (
     partido INTEGER NOT NULL,
     tipo    TEXT NOT NULL,
     creado  INTEGER NOT NULL,
     PRIMARY KEY (partido, tipo)) WITHOUT ROWID`,
  `CREATE TABLE IF NOT EXISTS envios (
     suscripcion INTEGER NOT NULL,
     partido     INTEGER NOT NULL,
     tipo        TEXT NOT NULL,
     intentos    INTEGER NOT NULL,
     PRIMARY KEY (suscripcion, partido, tipo)) WITHOUT ROWID`,
  // El calendario de Mis equipos (calendario.js): cada uno, su clave al azar (la de su
  // dirección .ics) y los equipos que sigue, en JSON. visto: la última vez que un
  // calendario lo pidió (se apunta una vez al día como mucho). Horas en ms.
  `CREATE TABLE IF NOT EXISTS calendarios (
     clave   TEXT PRIMARY KEY,
     equipos TEXT NOT NULL,
     creado  INTEGER NOT NULL,
     visto   INTEGER NOT NULL) WITHOUT ROWID`,
];

const SIN_TABLA = /no such (table|index)/i;

// Tipos (JSDoc, para `npx tsc`; ver jsconfig.json). Las filas que devuelve D1 llegan como
// objetos sin tipo: estos dicen qué columnas trae cada consulta.
/**
 * Un partido del calendario, como fila de la tabla partidos (filaPartido en actualizacion.js).
 * base: la FichaBase en JSON.
 * @typedef {{ id: number, liga: string, utc: string, fecha: string, orden: number,
 *   local_id: number, visita_id: number, base: string }} FilaPartido
 */
/**
 * Lo que se sabe de un partido sin gastar peticiones (fichaBase en actualizacion.js).
 * @typedef {{ id: number, local: string, visita: string, local_id: number, visita_id: number,
 *   local_corto: string | null, visita_corto: string | null, local_sigla: string | null,
 *   visita_sigla: string | null, local_escudo: string | null, visita_escudo: string | null,
 *   liga: string, liga_codigo: string, hora: string, utcDate: string }} FichaBase
 */
/**
 * La ficha de una predicción: la base más lo calculado (probabilidades, mercados, fuerzas...),
 * que se guarda en JSON en predicciones.ficha. Aquí solo se tipa lo que se lee.
 * @typedef {FichaBase & { calculado: string, version_modelo?: number }} Ficha
 */
/** Un documento de la tabla documentos, sin leer: @typedef {{ texto: string, actualizado: number }} Documento */
/**
 * Un partido de la ventana con su última predicción (las columnas de q, null si no la hay).
 * @typedef {{ id: number, liga: string, fecha: string, local_id: number, visita_id: number,
 *   base: string, calculado: string | null, base_pred: string | null, ficha: string | null,
 *   version: number | null }} FilaVentana
 */
/** @typedef {{ id: number, liga: string, utc: string, ficha: string }} FilaPendiente */
/** @typedef {{ seccion: string, clave: string, valor: string }} FilaCache */


export class Almacen {
  /** @param {D1Database} db */
  constructor(db) {
    this.db = db;
  }

  /** @template T @param {() => Promise<T>} fn @returns {Promise<T>} */
  async consultar(fn) {
    try {
      return await fn();
    } catch (e) {
      if (!SIN_TABLA.test(String(e && /** @type {Error} */ (e).message))) throw e;
      await this.db.batch(ESQUEMA.map((s) => this.db.prepare(s)));
      return await fn();
    }
  }

  // ---------- documentos ----------
  /** @param {string[]} claves @returns {Promise<Record<string, Documento>>} */
  async leerDocs(claves) {
    const marcas = claves.map((_, i) => "?" + (i + 1)).join(",");
    const r = await this.consultar(() =>
      this.db.prepare(`SELECT clave, valor, actualizado FROM documentos WHERE clave IN (${marcas})`)
        .bind(...claves).all());
    /** @type {Record<string, Documento>} */
    const out = {};
    for (const f of /** @type {{ clave: string, valor: string, actualizado: number }[]} */ (r.results)) out[f.clave] = { texto: f.valor, actualizado: f.actualizado };
    return out;
  }

  /** @param {string} clave @returns {Promise<string | null>} */
  async leerDocTexto(clave) {
    const f = await this.consultar(() =>
      this.db.prepare("SELECT valor FROM documentos WHERE clave = ?1").bind(clave).first());
    return f ? /** @type {string} */ (f.valor) : null;
  }

  /** @param {string} clave @returns {Promise<any>} (el JSON leído, o null) */
  async leerDoc(clave) {
    const t = await this.leerDocTexto(clave);
    return t === null ? null : JSON.parse(t);
  }

  /** @param {string} clave @param {unknown} valor (texto, o lo que se pasa a JSON) @param {number} [ahora] */
  sentenciaDoc(clave, valor, ahora = Date.now()) {
    const texto = typeof valor === "string" ? valor : JSON.stringify(valor);
    return this.db.prepare("INSERT OR REPLACE INTO documentos (clave, valor, actualizado) VALUES (?1, ?2, ?3)")
      .bind(clave, texto, ahora);
  }

  // Solo si no ha cambiado desde que se leyó: un pedido nuevo no se pierde.
  /** @param {string} clave @param {number} actualizado */
  sentenciaBorrarDoc(clave, actualizado) {
    return this.db.prepare("DELETE FROM documentos WHERE clave = ?1 AND actualizado = ?2").bind(clave, actualizado);
  }

  /** @param {string} clave */
  sentenciaBorrar(clave) {
    return this.db.prepare("DELETE FROM documentos WHERE clave = ?1").bind(clave);
  }

  /** @param {string} prefijo */
  sentenciaBorrarPrefijo(prefijo) {
    return this.db.prepare("DELETE FROM documentos WHERE clave >= ?1 AND clave < ?2")
      .bind(prefijo, prefijo + "\uffff");
  }

  /** @param {D1PreparedStatement[]} sentencias */
  async escribir(sentencias) {
    if (!sentencias.length) return;
    await this.consultar(() => this.db.batch(sentencias));
  }

  // ---------- caché de la API ----------
  // secciones: solo esas; sin: todas menos esas (las grandes que casi nunca hacen falta,
  // como tiros_filas, se leen de una en una con leerCache al necesitarlas)
  /** @param {string[] | null} [secciones] @param {{ sin?: string[] }} [opciones] */
  async cargarCache(secciones = null, { sin = [] } = {}) {
    const lista = (/** @type {string[]} */ xs) => xs.map((_, i) => "?" + (i + 1)).join(",");
    const r = await this.consultar(() => (secciones
      ? this.db.prepare(`SELECT seccion, clave, valor FROM cache WHERE seccion IN (${lista(secciones)})`).bind(...secciones)
      : sin.length
        ? this.db.prepare(`SELECT seccion, clave, valor FROM cache WHERE seccion NOT IN (${lista(sin)})`).bind(...sin)
        : this.db.prepare("SELECT seccion, clave, valor FROM cache")).all());
    return new Cache(/** @type {FilaCache[]} */ (r.results));
  }

  // Una fila de la caché, sin leer (el JSON tal cual), o null si no está.
  /** @param {string} seccion @param {string} clave @returns {Promise<string | null>} */
  async leerCache(seccion, clave) {
    const r = await this.consultar(() => this.db.prepare("SELECT valor FROM cache WHERE seccion = ?1 AND clave = ?2")
      .bind(seccion, clave).first());
    return r ? /** @type {string} */ (r.valor) : null;
  }

  /** @param {Cache} cache */
  sentenciasCache(cache) {
    /** @type {D1PreparedStatement[]} */
    const out = [];
    for (const [seccion, clave, valor] of cache.sacarSucias()) {
      out.push(this.db.prepare("INSERT OR REPLACE INTO cache (seccion, clave, valor) VALUES (?1, ?2, ?3)")
        .bind(seccion, clave, JSON.stringify(valor)));
    }
    return out;
  }

  // ---------- calendario y predicciones ----------
  // Los de una liga menos los de la lista (los que faltaron en la última descarga
  // y se conservan una más).
  /** @param {string} liga @param {number[]} ids */
  sentenciaBorrarPartidosSalvo(liga, ids) {
    return this.db.prepare("DELETE FROM partidos WHERE liga = ?1 AND id NOT IN (SELECT value FROM json_each(?2))")
      .bind(liga, JSON.stringify(ids));
  }

  // Los partidos de una liga en la tabla que aún no han empezado.
  /** @param {string} liga @param {string} desdeUtc @returns {Promise<{ id: number, utc: string }[]>} */
  async partidosPorJugar(liga, desdeUtc) {
    const r = await this.consultar(() => this.db.prepare(
      "SELECT id, utc FROM partidos WHERE liga = ?1 AND utc > ?2").bind(liga, desdeUtc).all());
    return /** @type {{ id: number, utc: string }[]} */ (r.results);
  }

  /** @param {FilaPartido} f */
  sentenciaPartido(f) {
    return this.db.prepare(
      `INSERT OR REPLACE INTO partidos (id, liga, utc, fecha, orden, local_id, visita_id, base)
       VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)`)
      .bind(f.id, f.liga, f.utc, f.fecha, f.orden, f.local_id, f.visita_id, f.base);
  }

  // Los partidos que aún no han empezado, en el orden de la web, con su última
  // predicción si la hay. Los JSON vienen como texto: casi siempre se pegan tal cual.
  /** @param {string} desdeUtc @returns {Promise<FilaVentana[]>} */
  async ventana(desdeUtc) {
    const r = await this.consultar(() => this.db.prepare(
      `SELECT p.id, p.liga, p.fecha, p.local_id, p.visita_id, p.base,
              q.calculado, q.base AS base_pred, q.ficha, json_extract(q.ficha, '$.version_modelo') AS version
       FROM partidos p LEFT JOIN predicciones q ON q.id = p.id
       WHERE p.utc > ?1
       ORDER BY p.fecha, p.utc, p.orden`).bind(desdeUtc).all());
    return /** @type {FilaVentana[]} */ (r.results);
  }

  // La primera liga (en el orden de LIGAS) en cuyo calendario sale el equipo.
  /** @param {number} teamId @param {string[]} codigos @returns {Promise<string | null>} */
  async ligaDeEquipo(teamId, codigos) {
    const marcas = codigos.map((_, i) => "?" + (i + 2)).join(",");
    const f = await this.consultar(() => this.db.prepare(
      `SELECT liga FROM partidos WHERE (local_id = ?1 OR visita_id = ?1) AND liga IN (${marcas})
       ORDER BY orden LIMIT 1`).bind(teamId, ...codigos).first());
    return f ? /** @type {string} */ (f.liga) : null;
  }

  /** @param {Ficha} ficha @param {string} json (la ficha en JSON) @param {string} base */
  sentenciaPrediccion(ficha, json, base) {
    return this.db.prepare(
      "INSERT OR REPLACE INTO predicciones (id, utc, liga, calculado, base, ficha) VALUES (?1, ?2, ?3, ?4, ?5, ?6)")
      .bind(ficha.id, ficha.utcDate, ficha.liga_codigo, ficha.calculado, base, json);
  }

  // ---------- registro en vivo ----------
  // Las predicciones de esas competiciones entre dos fechas que aún no tienen resultado.
  /** @param {string[]} ligas @param {string} desdeUtc @param {string} hastaUtc @returns {Promise<FilaPendiente[]>} */
  async pendientesDeResultado(ligas, desdeUtc, hastaUtc) {
    const marcas = ligas.map((_, i) => "?" + (i + 3)).join(",");
    const r = await this.consultar(() => this.db.prepare(
      `SELECT p.id, p.liga, p.utc, p.ficha
       FROM predicciones p LEFT JOIN resultados r ON r.id = p.id
       WHERE p.utc > ?1 AND p.utc < ?2 AND r.id IS NULL AND p.liga IN (${marcas})`)
      .bind(desdeUtc, hastaUtc, ...ligas).all());
    return /** @type {FilaPendiente[]} */ (r.results);
  }

  // Las competiciones con predicciones entre dos fechas sin resultado, con la hora
  // del primero de esos partidos, de más antigua a más nueva.
  /** @param {string} desdeUtc @param {string} hastaUtc @returns {Promise<{ liga: string, primera: string }[]>} */
  async ligasConPendientes(desdeUtc, hastaUtc) {
    const r = await this.consultar(() => this.db.prepare(
      `SELECT p.liga AS liga, min(p.utc) AS primera
       FROM predicciones p LEFT JOIN resultados r ON r.id = p.id
       WHERE p.utc > ?1 AND p.utc < ?2 AND r.id IS NULL
       GROUP BY p.liga ORDER BY primera`).bind(desdeUtc, hastaUtc).all());
    return /** @type {{ liga: string, primera: string }[]} */ (r.results);
  }

  /**
   * @param {number} id @param {string} liga @param {string} utc @param {number} gl @param {number} gv
   * @param {boolean} contado @param {number} [ahora]
   */
  sentenciaResultado(id, liga, utc, gl, gv, contado, ahora = Date.now()) {
    return this.db.prepare(
      `INSERT OR IGNORE INTO resultados (id, liga, utc, gl, gv, contado, liquidado)
       VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)`).bind(id, liga, utc, gl, gv, contado ? 1 : 0, ahora);
  }

  // ---------- candado ----------
  /** @param {string} dueno @param {number} duracionMs @param {number} [ahora] */
  async tomarCandado(dueno, duracionMs, ahora = Date.now()) {
    const r = await this.consultar(() => this.db.prepare(
      `INSERT INTO candado (nombre, hasta, dueno) VALUES ('pasada', ?1, ?2)
       ON CONFLICT (nombre) DO UPDATE SET hasta = excluded.hasta, dueno = excluded.dueno
       WHERE candado.hasta < ?3`).bind(ahora + duracionMs, dueno, ahora).run());
    return r.meta.changes > 0;
  }

  /** @param {string} dueno */
  sentenciaSoltarCandado(dueno) {
    return this.db.prepare("UPDATE candado SET hasta = 0 WHERE nombre = 'pasada' AND dueno = ?1").bind(dueno);
  }

  // Antes de tomar el candado: cuándo caduca el de la pasada anterior (0 si la
  // soltó al terminar), cuántas seguidas han muerto sin soltarlo y la hora de
  // la última petición a la API.
  async leerCandados() {
    const r = await this.consultar(() =>
      this.db.prepare("SELECT nombre, hasta FROM candado WHERE nombre IN ('pasada', 'muertes', 'api')").all());
    /** @type {Record<string, number>} */
    const out = { pasada: 0, muertes: 0, api: 0 };
    for (const f of /** @type {{ nombre: string, hasta: number }[]} */ (r.results)) out[f.nombre] = f.hasta;
    return out;
  }

  /** @param {number} n */
  sentenciaMuertes(n) {
    return this.db.prepare(
      `INSERT INTO candado (nombre, hasta, dueno) VALUES ('muertes', ?1, '')
       ON CONFLICT (nombre) DO UPDATE SET hasta = excluded.hasta`).bind(n);
  }

  // Una pasada muerta más en el día (de Lima): la cuenta del día va en hasta y el día en
  // dueno, y otro día la empieza de nuevo. Para /salud y su vigilancia: las seguidas
  // (muertes) vuelven a 0 en cuanto las pasadas terminan bien, y entre una mirada y otra no
  // se sabría que hubo alguna.
  /** @param {string} dia */
  sentenciaMuerteDelDia(dia) {
    return this.db.prepare(
      `INSERT INTO candado (nombre, hasta, dueno) VALUES ('muertes_dia', 1, ?1)
       ON CONFLICT (nombre) DO UPDATE SET
         hasta = CASE WHEN candado.dueno = excluded.dueno THEN candado.hasta + 1 ELSE 1 END,
         dueno = excluded.dueno`).bind(dia);
  }

  // Las pasadas muertas, para /salud: cuántas seguidas y cuántas en ese día.
  /** @param {string} dia */
  async leerMuertes(dia) {
    const r = await this.consultar(() =>
      this.db.prepare("SELECT nombre, hasta, dueno FROM candado WHERE nombre IN ('muertes', 'muertes_dia')").all());
    const out = { seguidas: 0, hoy: 0 };
    for (const f of /** @type {{ nombre: string, hasta: number, dueno: string }[]} */ (r.results)) {
      if (f.nombre === "muertes") out.seguidas = f.hasta;
      else if (f.dueno === dia) out.hoy = f.hasta;
    }
    return out;
  }

  /** @param {number} ms */
  sentenciaUltimaPeticion(ms) {
    return this.db.prepare(
      `INSERT INTO candado (nombre, hasta, dueno) VALUES ('api', ?1, '')
       ON CONFLICT (nombre) DO UPDATE SET hasta = excluded.hasta`).bind(ms);
  }
}

// La caché de datos.py (un diccionario de secciones) con memoria de qué cambió,
// para escribir en D1 solo las filas nuevas. Cada fila se lee (JSON.parse) la
// primera vez que se usa: una pasada toca unas decenas de las cientos que hay.
export class Cache {
  /** @param {FilaCache[]} [filas] */
  constructor(filas = []) {
    /** @type {Record<string, Record<string, string>>} las filas en JSON, por sección y clave */
    this.crudas = {};
    /** @type {Record<string, Record<string, any>>} las ya leídas */
    this.datos = {};
    /** @type {Map<string, [seccion: string, clave: string]>} */
    this.sucias = new Map();
    for (const f of filas) (this.crudas[f.seccion] ??= {})[f.clave] = f.valor;
  }

  // La sección entera, leída (para /api/ligas).
  /** @param {string} nombre */
  seccion(nombre) {
    const crudas = this.crudas[nombre] || {};
    for (const clave of Object.keys(crudas)) this.get(nombre, clave);
    return (this.datos[nombre] ??= {});
  }

  /** @param {string} seccion @param {string} clave @returns {any} */
  get(seccion, clave) {
    const datos = (this.datos[seccion] ??= {});
    if (clave in datos) return datos[clave];
    const cruda = this.crudas[seccion] && this.crudas[seccion][clave];
    if (cruda === undefined) return undefined;
    return (datos[clave] = JSON.parse(cruda));
  }

  /** @param {string} seccion @param {string} clave @param {unknown} valor */
  poner(seccion, clave, valor) {
    (this.datos[seccion] ??= {})[clave] = valor;
    this.sucias.set(seccion + "\u0000" + clave, [seccion, clave]);
  }

  // Una fila leída aparte (Almacen.leerCache), sin leer aún y sin marcarla como cambiada.
  /** @param {string} seccion @param {string} clave @param {string} cruda */
  cargarUna(seccion, clave, cruda) {
    (this.crudas[seccion] ??= {})[clave] = cruda;
  }

  /** @returns {[seccion: string, clave: string, valor: unknown][]} */
  sacarSucias() {
    /** @type {[string, string, unknown][]} */
    const out = [];
    for (const [seccion, clave] of this.sucias.values()) out.push([seccion, clave, this.datos[seccion][clave]]);
    this.sucias.clear();
    return out;
  }
}
