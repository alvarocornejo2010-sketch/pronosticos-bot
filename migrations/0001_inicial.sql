-- Migración 0001: el esquema de D1 tal como estaba en producción en dic 2026
-- (SELECT sql FROM sqlite_master de la base remota), con IF NOT EXISTS: en producción
-- no cambia nada y solo queda apuntada como aplicada; en una base vacía crea todo.
-- No se edita: los cambios van en migraciones nuevas (ver docs/cloudflare.md).

CREATE TABLE IF NOT EXISTS accesos (
     tipo   TEXT NOT NULL,
     clave  TEXT NOT NULL,
     cuenta TEXT NOT NULL,
     creado INTEGER NOT NULL,
     PRIMARY KEY (tipo, clave)) WITHOUT ROWID;

CREATE INDEX IF NOT EXISTS accesos_por_cuenta ON accesos (cuenta);

CREATE TABLE IF NOT EXISTS apodos (
     cuenta TEXT PRIMARY KEY,
     clave  TEXT NOT NULL,
     apodo  TEXT NOT NULL,
     desde  INTEGER NOT NULL) WITHOUT ROWID;

CREATE UNIQUE INDEX IF NOT EXISTS apodos_por_clave ON apodos (clave);

CREATE TABLE IF NOT EXISTS avisos (
     partido INTEGER NOT NULL,
     tipo    TEXT NOT NULL,
     creado  INTEGER NOT NULL,
     PRIMARY KEY (partido, tipo)) WITHOUT ROWID;

CREATE TABLE IF NOT EXISTS cache (
     seccion TEXT NOT NULL,
     clave   TEXT NOT NULL,
     valor   TEXT NOT NULL,
     PRIMARY KEY (seccion, clave));

CREATE TABLE IF NOT EXISTS calendarios (
     clave   TEXT PRIMARY KEY,
     equipos TEXT NOT NULL,
     creado  INTEGER NOT NULL,
     visto   INTEGER NOT NULL) WITHOUT ROWID;

CREATE TABLE IF NOT EXISTS candado (
     nombre TEXT PRIMARY KEY,
     hasta  INTEGER NOT NULL,
     dueno  TEXT NOT NULL DEFAULT '');

CREATE TABLE IF NOT EXISTS correos (
     correo     TEXT PRIMARY KEY,
     cuenta     TEXT NOT NULL,
     sal        TEXT NOT NULL,
     hash       TEXT NOT NULL,
     verificado INTEGER NOT NULL,
     creado     INTEGER NOT NULL) WITHOUT ROWID;

CREATE UNIQUE INDEX IF NOT EXISTS correos_por_cuenta ON correos (cuenta);

CREATE TABLE IF NOT EXISTS cuentas (
     id     TEXT PRIMARY KEY,
     creada INTEGER NOT NULL,
     vista  INTEGER NOT NULL);

CREATE TABLE IF NOT EXISTS documentos (
     clave       TEXT PRIMARY KEY,
     valor       TEXT NOT NULL,
     actualizado INTEGER NOT NULL);

CREATE TABLE IF NOT EXISTS envios (
     suscripcion INTEGER NOT NULL,
     partido     INTEGER NOT NULL,
     tipo        TEXT NOT NULL,
     intentos    INTEGER NOT NULL,
     PRIMARY KEY (suscripcion, partido, tipo)) WITHOUT ROWID;

CREATE TABLE IF NOT EXISTS favoritos (
     cuenta TEXT NOT NULL,
     equipo TEXT NOT NULL,
     creado INTEGER NOT NULL,
     PRIMARY KEY (cuenta, equipo)) WITHOUT ROWID;

CREATE TABLE IF NOT EXISTS partidos (
     id        INTEGER PRIMARY KEY,
     liga      TEXT NOT NULL,
     utc       TEXT NOT NULL,
     fecha     TEXT NOT NULL,
     orden     INTEGER NOT NULL,
     local_id  INTEGER NOT NULL,
     visita_id INTEGER NOT NULL,
     base      TEXT NOT NULL);

CREATE INDEX IF NOT EXISTS partidos_por_fecha ON partidos (utc);

CREATE TABLE IF NOT EXISTS porra (
     cuenta  TEXT NOT NULL,
     partido INTEGER NOT NULL,
     signo   TEXT NOT NULL,
     cuando  INTEGER NOT NULL,
     PRIMARY KEY (cuenta, partido)) WITHOUT ROWID;

CREATE TABLE IF NOT EXISTS predicciones (
     id        INTEGER PRIMARY KEY,
     utc       TEXT NOT NULL,
     liga      TEXT NOT NULL,
     calculado TEXT NOT NULL,
     ficha     TEXT NOT NULL, base TEXT NOT NULL DEFAULT '');

CREATE INDEX IF NOT EXISTS predicciones_por_fecha ON predicciones (utc);

CREATE INDEX IF NOT EXISTS predicciones_por_local ON predicciones (json_extract(ficha, '$.local'));

CREATE INDEX IF NOT EXISTS predicciones_por_visita ON predicciones (json_extract(ficha, '$.visita'));

CREATE TABLE IF NOT EXISTS resultados (
     id        INTEGER PRIMARY KEY,
     liga      TEXT NOT NULL,
     utc       TEXT NOT NULL,
     gl        INTEGER NOT NULL,
     gv        INTEGER NOT NULL,
     contado   INTEGER NOT NULL,
     liquidado INTEGER NOT NULL);

CREATE INDEX IF NOT EXISTS resultados_por_fecha ON resultados (utc);

CREATE INDEX IF NOT EXISTS resultados_por_liga ON resultados (liga, utc);

CREATE TABLE IF NOT EXISTS sesiones (
     hash   TEXT PRIMARY KEY,
     cuenta TEXT NOT NULL,
     creada INTEGER NOT NULL,
     vista  INTEGER NOT NULL) WITHOUT ROWID;

CREATE INDEX IF NOT EXISTS sesiones_por_cuenta ON sesiones (cuenta);

CREATE TABLE IF NOT EXISTS suscripciones (
     id       INTEGER PRIMARY KEY,
     endpoint TEXT NOT NULL UNIQUE,
     p256dh   TEXT NOT NULL,
     auth     TEXT NOT NULL,
     equipos  TEXT NOT NULL,
     creada   INTEGER NOT NULL,
     vista    INTEGER NOT NULL);

CREATE TABLE IF NOT EXISTS usuarios (
     usuario   TEXT PRIMARY KEY,
     cuenta    TEXT NOT NULL,
     sal       TEXT NOT NULL,
     hash      TEXT NOT NULL,
     creado    INTEGER NOT NULL,
     fallos    INTEGER NOT NULL,
     bloqueado INTEGER NOT NULL) WITHOUT ROWID;

CREATE UNIQUE INDEX IF NOT EXISTS usuarios_por_cuenta ON usuarios (cuenta);

CREATE TABLE IF NOT EXISTS visitas (
     dia   TEXT NOT NULL,
     tipo  TEXT NOT NULL,
     clave TEXT NOT NULL,
     n     INTEGER NOT NULL,
     PRIMARY KEY (dia, tipo, clave)) WITHOUT ROWID;
