# Cloudflare: cómo funciona (oct 2026)

Parte del contexto de `pronosticos-bot`; el índice está en `CLAUDE.md`.

`worker/` es `modelo.py` + `datos.py` + `validacion.py` (antes todo en `app.py`) pasados a JavaScript función a función,
con las mismas cachés, validez, orden y redondeos. **Mismos números:**
`test_paridad.py` corre el modelo de los dos lados con miles de casos (goles
esperados, 1X2, mercados, Champions, validación entera, redondeo, ascendidos y
descendidos) y da 0 diferencias en unos 187.000 valores. Y de punta a punta,
contra una API falsa determinista (`/api/estado` con 149 partidos y 16 de
Champions, `/api/ligas`, `/api/validacion` de las 9 ligas, con equipos que
suben a la Premier y bajan a la Championship): 0 diferencias entre Flask y el
Worker, también con 1 de cada 5 peticiones respondida con 429. Esa prueba está en
`pruebas/` (ver "Pruebas automáticas" en `docs/pruebas.md`).

Ficheros: `config.js` (constantes, las mismas de `modelo.py` y `datos.py`), `modelo.js` (el
modelo y un `redondear` que imita a `round()` de Python, empates al par
incluidos), `actualizacion.js` (la pasada), `validacion.js`, `metricas.js`
(Brier, LogLoss, acierto y calibración, los de `validacion.py`), `registro.js`
(el registro en vivo), `planificador.js` (el cron), `almacen.js` (D1), `api.js`
(football-data con su presupuesto), `tiempo.js` (hora de Lima), `visitas.js`
(el contador de visitas), `compartir.js` (la tarjeta de `/partido/123`),
`buscadores.js` (`robots.txt` y `sitemap.xml`), `cuentas.js` (las cuentas),
`tablas.js` (la tabla de cada liga y lo que le falta), `avisos.js` (los avisos de Mis
equipos), `push.js` (su cifrado y su firma, Web Push), `equipos.js` (la página de cada
equipo), `calendario.js` (el calendario `.ics` de Mis equipos), `limpieza.js` (la limpieza
del día: sesiones y calendarios caducados), `ligas.js` (la página de cada liga), `indexnow.js`
(el aviso a los buscadores de las páginas nuevas), `resultados.js` (el historial de aciertos),
`porra.js` (la porra contra el modelo), `previa.js` (el cara a cara y la forma de cada partido) e
`index.js` (rutas).

**El ritmo lo marca la CPU.** El plan gratis da 10 ms por ejecución y leer el
JSON de la API cuesta ~7 ms por MB, así que en vez de una pasada de 40
peticiones cada 5 min hay una cada minuto con: como mucho 6 peticiones
(`PRESUPUESTO_REQUESTS`), separadas 6.5 s también entre pasadas (la hora de la
última va en D1), 350 KB de JSON (`MAX_BYTES_PASADA`), 40 partidos calculados
(`MAX_CALCULOS_PASADA`) y **una sola tarea pesada**: o una respuesta grande (una
temporada entera, ~400 KB), o un CSV de tiros a puerta (`obtenerTirosLiga`: el de verdad
trae ~100 columnas, casi todas de cuotas, ~180 KB; leer solo las que hacen falta,
`filasTiros`, cuesta ~1 ms ya compilado y unos 4 en frío), o un ajuste de fuerzas de una
liga (casar los tiros, `casarTiros`, y el filtro de Kalman, `ajustarFuerzas`: ~2 y ~2 ms
en un isolate recién creado, que aún no ha compilado nada, y ~0.5 y ~0.3 ya compilado),
nunca dos (`api.pesada`). Lo que no cabe queda pendiente y el
estado sigue en `actualizando` (no hay `parcial`: el siguiente minuto continúa).
Medido con el perfilador de V8 del isolate del Worker en `wrangler dev`
(`pruebas/cpu_isolate.mjs`, lo que cuenta Cloudflare: sin el SQLite de la D1 local):
6-13 ms por pasada con la web al día (media ~8) y hasta ~37 en las de llenarla
desde cero; las tablas, hasta 20. Con el modelo 6 (nov 2026), en la prueba de punta a
punta, media 10.5 y máximo 25 llenándola desde cero (la primera versión, que leía en cada
pasada las filas de tiros de todas las ligas y las leía y casaba sin cuidar la CPU, daba
media 15.7 y picos de 52). Con el modelo 7 (tres temporadas en el filtro), lo mismo: llenarla
y validar, media 10.0 y p99 17.9 frente a 10.1 y 17.8 del modelo 6, en la misma máquina y con
el mismo guion. La primera versión rehacía el filtro de la validación cada día por las tres
temporadas y daba media 12.0 y p99 21.1; ahora la validación del Worker lo alimenta día a día
(`FiltroFuerzas` en `modelo.js`: las mismas operaciones en el mismo orden, el mismo double que
rehacerlo, como hace `validacion.py`; si los goles por tiro salen de la temporada en curso, se
rehace). Es una cota alta: el perfilador pesa y la máquina
no es la de Cloudflare. En producción no ha muerto ni una pasada desde el 18 oct
(`muertes` en los Logs y en D1), así que caben, con poco margen: Cloudflare tolera
que un isolate se pase del límite de vez en cuando, no siempre. **Ojo:** hasta el 25
oct las pruebas medían otro proceso (el intermediario de `wrangler dev`, ~3 ms haga
lo que haga el Worker) y de ahí salían los "3.5 ms de media" que decía este archivo:
no medían nada. Para ver la CPU de verdad en producción: Workers & Pages →
`pronosticos-bot` → Metrics (CPU time). Llenar la semana entera desde vacío: ~64
pasadas (por liga, una para cada una de sus tres temporadas, una para cada CSV de tiros y otra
para el ajuste).

**Para que quepa, casi no se lee JSON.** El calendario va en la tabla
`partidos`, cada partido con su ficha (nombres, hora, escudos) ya en JSON; las
predicciones, en `predicciones`, también en JSON. Lo que lee la web sale de un
solo JOIN y se monta pegando textos. La caché de la API (`cache`, por
secciones como `cache.json`) se lee fila a fila solo cuando se usa; la sección
`tiros_filas` (las filas de cada CSV de tiros, ~15 KB cada una) ni siquiera se carga en
cada pasada: se pide a D1 al ajustar las fuerzas de esa liga (`filasDeTiros`).

**El esquema de D1, versionado** (dic 2026): las migraciones de `migrations/`
(`0001_inicial.sql`, el esquema que había en producción, con `IF NOT EXISTS`) las aplica el
despliegue, antes de subir el código (`npx wrangler d1 migrations apply pronosticos-bot
--remote && npx wrangler deploy`, ver "Cloudflare: cómo se despliega" en `docs/despliegue.md`);
D1 apunta las aplicadas en su tabla `d1_migrations`. wrangler no hace ninguna copia antes
(comprobado en dic 2026 con la 4.153.0 y la 4.171.0): para volver atrás está Time Travel, los
últimos 7 días.
`ESQUEMA` de `almacen.js` se queda como red de seguridad: el Worker lo ejecuta si una
consulta no encuentra su tabla o su índice (una base nueva, una migración que no se
aplicó), pero no arregla una columna que falte. `python pruebas/esquema.py` exige que las
migraciones y `ESQUEMA` den el mismo esquema (tablas, columnas e índices), y `e2e.sh` crea
la D1 local con las migraciones, como producción.

**Para añadir una tabla, una columna o un índice:**
1. `npx wrangler d1 migrations create pronosticos-bot <qué>` crea
   `migrations/000N_<qué>.sql`: ahí el `CREATE TABLE IF NOT EXISTS`, el
   `ALTER TABLE ... ADD COLUMN` (con `DEFAULT` si es `NOT NULL`: las filas que ya hay lo
   necesitan) o el `CREATE INDEX IF NOT EXISTS`.
2. Lo mismo en `ESQUEMA`: la tabla nueva entera, o la columna dentro del `CREATE TABLE` de su
   tabla (que es como queda una base nueva).
3. `python pruebas/esquema.py` (tienen que coincidir) y `bash pruebas/e2e.sh`.
4. Nada en el panel: al fusionar, el despliegue aplica la migración y luego sube el código.

**Solo añadir.** Durante el despliegue la base nueva convive un momento con el código de
antes, y si la migración funciona pero el despliegue falla, se queda así hasta el siguiente:
nada de borrar ni renombrar tablas o columnas en la misma migración que el código que deja de
usarlas. Para quitar algo, primero el código que ya no lo usa y, en otra PR, la migración que
lo borra. Una migración ya aplicada no se edita: se añade otra.

**Tablas de D1** (se crean con las migraciones; si faltan, también con `ESQUEMA` en `almacen.js`):
`cache` (secciones `ligas`, `priors`, `partidos_liga` con los partidos de cada
liga de las tres temporadas, compactos (la de antes de la anterior, `PD:previa2`, desde el
modelo 7), `fuerzas`, `calendario`,
`liga_equipo`, `tablas`, la clasificación y lo que falta de cada liga, y los tiros a
puerta: `tiros`, cuándo se bajó el CSV de cada liga y temporada y si falló, y
`tiros_filas`, sus filas), `partidos`, `predicciones` (la última publicada de cada partido; no se
borra al empezar el partido: es lo que dijo la web. Con un índice por el nombre de cada
equipo, `predicciones_por_local` y `predicciones_por_visita`, para su página: las
consultas los piden con `INDEXED BY`, y si faltan, el "no such index" vuelve a pasar el
`ESQUEMA`, como una tabla que falta), `resultados` (el marcador
a los 90 minutos de cada partido con predicción, ya sumado al registro en
vivo; con un índice por liga, `resultados_por_liga`, para la página de cada liga, y otro por
fecha, `resultados_por_fecha`, para el historial de aciertos), `documentos` (`estado` que sirve `/api/estado`, `resumen`, `validacion`,
`registro` y `registro_publico`, pedidos, temporadas terminadas compactas,
`temporada:liga:{código}:{año}`, y sus tiros a puerta, `tiros:liga:{código}:{año}`, `tabla:{código}` que sirve `/api/tabla/...` y
`tablas_resumen`, cuándo se bajó cada cosa, los de los avisos: `vapid`, su par
de claves, y `avisos_resumen`, cuándo volver a mirar, `limpieza`, cuándo se hizo la
del día y qué borró, e `indexnow`, cuándo se avisó a los buscadores y qué) y
`candado` (que dos pasadas no se pisen, hora de la última petición, pasadas
muertas seguidas y las del día), `visitas` (los contadores de visitas por día, ver "Visitas" en `docs/visitas.md`), las de
las cuentas: `cuentas`, `usuarios`, `correos`, `accesos`, `sesiones`, `favoritos`, `porra` y `apodos` (ver
"Cuentas" en `docs/cuentas.md` y "Porra contra el modelo" en `docs/porra.md`), y las de los avisos: `suscripciones`, `avisos` y `envios` (ver "Avisos de
Mis equipos" en `docs/avisos.md`), y `calendarios` (ver "Calendario de Mis equipos" en `docs/calendario.md`).

**Si una pasada muere** (lo más probable, por CPU) deja el candado puesto; la
siguiente lo nota y hace la mitad (presupuesto, bytes y cálculos), hasta un
octavo, y recupera el ritmo de uno en uno cuando vuelven a terminar bien. El
candado caduca a los 5 min.

**La validación va por pasos de un minuto**, solo con la web `listo`: bajar
la temporada evaluada, la anterior y la de antes (modelo 7; si la API no la da, el filtro
empieza en la anterior, como en producción), bajar el CSV de tiros de cada una
(`tirosTemporada`; si falla, la validación sigue sin ellos) y recorrer la liga de 15 en 15
partidos (`PARTIDOS_POR_PASO`) guardando por dónde iba. Cada día con partidos es un recorrido
del filtro por las tres temporadas (~0.45 ms ya compilado): un paso, unos pocos ms. Unas 4 horas la primera vez; las temporadas
quedan en D1. Como D1 no se borra, se repite sola cuando termina una temporada
nueva y cuando cambia el modelo: cada validación guarda su `version_modelo`, y
una de otra versión (o de antes de que existiera, que cuenta como la 1) se
repite con la web al día; una a medias de otra versión se empieza de cero.

**El registro en vivo** (`registro.js`, oct 2026): lo que publicó la web contra
lo que pasó, liga a liga, con las mismas métricas que la validación (Brier,
LogLoss, acierto y mercados de goles, frente a la base "equipo medio"). No
cuesta peticiones: cuando la pasada baja lo jugado de una competición
(`obtenerPromedioLiga`, cada 12 h, para la media y las fuerzas) cruza sus
marcadores con las predicciones de esa competición que no tienen resultado
(`liquidar`). Solo cuenta lo publicado antes de empezar. La base usa la media de
liga con la que se calculó la ficha (`media_local`/`media_visita`, también en
`datos.py` para que `/api/estado` sea igual en los dos). Para la última jornada
de una temporada o la de antes de un parón ya no se pide esa liga, así que una
pasada que acaba con la ventana al día (o sin partidos) mira qué competiciones
tienen partidos terminados (2 h 30 después de empezar) sin resultado y con lo
jugado bajado antes de que acabaran, y vuelve a bajar lo de una
(`refrescarParaRegistro`): unas pocas peticiones a la semana. Las cuentas van
sumadas en el documento `registro` (no se releen las fichas) y lo que sirve
`/api/registro` va montado aparte (`registro_publico`): pedirlo es leer una
fila. Probado contra la API falsa: 149 partidos liquidados en 10 pasadas, una
por competición, sin contar ninguno dos veces. En la web: Fiabilidad medida →
En vivo, y los tableros Últimos 7 días y Resultados. En Render no existe (disco
efímero): `/api/registro` responde `no_disponible` y la web no lo enseña.

El registro lleva además un **resumen por día** (`dias`, 21 días; la web recibe
los 14 últimos en `semana` y suma los suyos): cuántos terminaron, en cuántos
acertó el favorito (el de la web, `veredictoDe`: el mayor, y si empatan, el
primero), cuántos aciertos esperaban sus propias probabilidades, lo mismo por
tramo de confianza (claros, 60 % o más; intermedios, 45-60; reñidos, menos de 45,
con el entero que enseña la web: un favorito que sale con 60 es claro) y el fallo
del favorito más claro. Un registro de antes (sin `dias`) se rehace
una vez con `resultados` y la ficha publicada (`rehacerDias`, con `json_extract`
para no leer las fichas enteras). Lo prueba `pruebas/semana.mjs`.

Y las cuentas de **cada versión del modelo** (`versiones`, oct 2026): cada ficha lleva
su `version_modelo`, y cada partido suma también a la suya (una de antes de guardarla
cuenta como la 1). Cuando cambia `VERSION_MODELO`, la nueva empieza de cero y se ve si
acierta más o menos que la de antes. `/api/registro` las da en `versiones` (la más nueva
primero, con desde cuándo, partidos, skill, acierto y los mercados) y `version_actual`;
la web, en Fiabilidad medida → En vivo, las pone debajo de las ligas ("Por versión del
modelo", con la columna de skill y la de acierto del mercado elegido), solo si hay más de
una. Un registro de antes (sin `versiones`) las rehace con `resultados` y las fichas, **por
partes** (`rehacerVersiones`, `PARTE_VERSIONES` = 10 por pasada que liquida, menos si las
pasadas mueren): la base "equipo medio" de cada partido cuesta ~0,1 ms y los 145 del 27 oct
de una vez eran ~10 ms. Van en el orden en que se liquidaron (`resultados.liquidado`), así
que lo que se liquida mientras tanto lo lee una parte siguiente, sin contarse dos veces; y
hasta que termina, `versiones` sale vacío. El total y las ligas no se tocan.

**Cambios respecto a la pasada de Python (`datos.py`)** (ninguno toca el modelo):
- un 429 de la API no se calcula a ciegas: el partido espera al minuto
  siguiente (`datos.py` lo publica solo con la media de liga, 24 h);
- una petición que falla no se repite partido tras partido en la misma pasada;
- si el calendario cambia la hora o el nombre de un partido ya calculado, la
  ficha se corrige sin recalcular (`datos.py` enseña la hora vieja hasta 24 h);
- un partido por jugar que deja de venir en el calendario se conserva hasta que
  falta en dos descargas seguidas (`VECES_AUSENTE`; la cuenta va en `ausentes`
  de la sección `calendario`). Y si una descarga falla, los partidos que ya había
  se quedan (`datos.py` borra la liga entera y la rehace con lo que llegue).
  football-data responde a veces 200 con la lista incompleta: el 21 oct 2026, a
  las 09:14 de Lima, dio 5 de los 11 partidos de LaLiga de la semana, y los otros
  6 seguían programados. La web los perdió dos horas;
- una predicción caducada (24 h) se sigue enseñando hasta que la nueva está
  calculada; solo sale sin números un partido que nunca tuvo predicción
  (`datos.py` la quita al caducar). Como las predicciones se calculan casi
  todas a la vez, caducan casi a la vez: sin esto, cada noche media semana
  salía "sin calcular" durante los ~20 minutos del recálculo (oct 2026). El
  resumen lleva `recalculando` (las que se están rehaciendo), que
  `/api/estado` no enseña;
- los intentos de la validación se arrastran (en `validacion.py` se perdían y
  el tope de 3 no frenaba nada);
- `/actualizar?forzar=1` y `/validar` dejan un pedido en D1 que el cron recoge
  en menos de un minuto: una petición web no puede durar lo que una pasada;
- el registro en vivo (`/api/registro`), las visitas (`/visitas`), la tabla con
  su proyección (`/api/tabla/PD`), los avisos de Mis equipos (`/api/avisos`), la
  página de cada equipo (`/api/equipo/86`), la previa de cada partido (`/api/previa/123`), el calendario de Mis equipos
  (`/calendario/<clave>.ics`), el historial de aciertos (`/api/resultados`), el texto ya
  escrito de `/partido/123`, `/equipo/86`, `/liga/PD` y `/resultados` y el aviso a los
  buscadores (IndexNow) solo existen aquí.

**En local:** `npm install`, copiar `.dev.vars.example` a `.dev.vars`, `npm run
dev` y lanzar el cron a mano con
`curl "http://localhost:8787/cdn-cgi/local/scheduled?cron=*+*+*+*+*"`. Con
`API_BASE` en `.dev.vars` se apunta a una API falsa y con
`PAUSA_ENTRE_REQUESTS=0` no espera entre peticiones.
