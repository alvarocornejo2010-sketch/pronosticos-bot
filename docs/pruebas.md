# Pruebas automáticas (GitHub Actions, oct 2026)

Parte del contexto de `pronosticos-bot`; el índice está en `CLAUDE.md`.

- `.github/workflows/pruebas.yml`, en cada PR y cada push a `main`, dos checks:
  - **Paridad Python / Worker**: `python pruebas/esquema.py` (el esquema de D1 de las
    migraciones es el de `ESQUEMA` de `almacen.js`: tablas, columnas e índices), `node --check` de `worker/*.js`, `public/app.js`, sus módulos de `public/js/`, `public/sw.js` y `public/imagen.js`,
    `python test_paridad.py` ("todo igual": el filtro de las fuerzas con tiros y sin ellos, con la
    temporada de antes de la anterior y sin ella,
    `exp_exacto` y `log_exacto`, CSV de tiros inventados leídos y casados, la validación con
    tiros (y con la de antes de la anterior, también con la anterior sin tiros, donde el filtro de
    la validación del Worker se rehace en vez de alimentarse), también la de la Champions, de una
    vez y por tramos), `node pruebas/semana.mjs` (el resumen
    de la semana del registro, sus cuentas por versión del modelo, también rehechas por
    partes, y los textos de la tarjeta para compartir), `node pruebas/paginas.mjs` (que los archivos de JavaScript de la web son los que acepta el panel de
    visitas y que `index.html` carga `app.js` como módulo, sin `<style>`; el texto
    ya escrito de un partido, un equipo y una liga, con los enteros de la web, escapado y con sus
    enlaces; lo sumado de una semana de resultados y su texto; las marcas de `index.html`, una de
    cada; y qué se manda a IndexNow, todo la primera vez y luego solo lo nuevo, sin perder nada
    si falla, y cada vez más tarde, y a quién: los destinos en orden hasta que uno acepta, y la vez
    siguiente primero el que aceptó; y el texto de `/porra`, con los apodos escapados), `node
    pruebas/sw.mjs` (el service worker: "Sin conexión" sin red, la web con red, y los
    avisos: su texto, adónde llevan y la pestaña que abren) y `node pruebas/push.mjs`
    (el cifrado de los avisos contra el ejemplo de RFC 8291, la firma VAPID, la hora
    de cada aviso y qué servicios se aceptan) y `node pruebas/salud.mjs` (desde cuándo falla
    un CSV de tiros, para la vigilancia) y `node pruebas/secreto.mjs` (el `UPDATE_SECRET`:
    de la cabecera antes que de `?token=`, el freno antes de comparar, 32 caracteres o más y
    el aviso de `?token=`). `paginas.mjs` mira también los datos estructurados
    de un partido: sus equipos, su liga y su camino, y que un nombre no puede cerrar la
    etiqueta.
  - **Flask contra el Worker**: antes de nada, los tipos (ver "Tipos" abajo): `npx wrangler
    types --check` y `npx tsc --noEmit -p jsconfig.json`. Luego `bash pruebas/e2e.sh`. Levanta la API falsa
    (`pruebas/api_falsa.py`, determinista, que sirve además los CSV de tiros a puerta de
    football-data.co.uk de sus mismos partidos: otros nombres, uno escrito de dos formas,
    fechas de dos y cuatro cifras, alguno con el día de al lado, tiros en blanco y los 4 más
    recientes aún sin publicar; el Brasileirão no tiene), corre la pasada de Python (`datos.py` + `validacion.py`, servida por Flask, `app.py`) contra
    ella (`correr_flask.py`), arranca `wrangler dev --test-scheduled` con una D1
    local (creada con las migraciones de `migrations/`, como producción) y lanza el cron hasta que la web y la validación están listas
    (`correr_cron.py`, que mide la CPU del Worker en cada pasada con el perfilador de
    su isolate, por el inspector de `wrangler dev`: `medir_cpu.py` y `cpu_isolate.mjs`;
    tope `MAX_MS`, 60 en local, ver "El ritmo lo marca la CPU" en `docs/cloudflare.md`). Exige 0 diferencias
    en `/api/estado`, `/api/ligas` y `/api/validacion` (`comparar.py`) y ninguna
    pasada muerta, que las 8 ligas con tiros se ajustaron con ellos (y el Brasileirão sin) y con
    la temporada de antes de la anterior (el Brasileirão, sin la anterior, ni la pide), y
    que en Flask un CSV que falla se apunta, no se pide en cada pasada y el modelo sigue. Después caduca todas las predicciones a la vez y comprueba que
    la web sigue enseñando números mientras se recalculan (`caducidad.py`), y que
    un calendario que llega incompleto no quita partidos a la primera
    (`calendario.py`, con `/__omitir` de la API falsa). Que `/partido/123` lleva la
    tarjeta de ese partido, con su descripción y su `canonical`, la CSP de la web y su texto
    ya escrito con los enteros de la web y los enlaces a sus equipos y a su liga
    (`compartir.py`). Que la web es instalable (manifiesto, iconos, service worker,
    CSP), que `robots.txt` y `sitemap.xml` (con las ligas) traen lo que deben y que la portada
    enlaza con la página de cada liga sin JavaScript, sin `<style>` en línea y con `estilos.css` y
    cada módulo de `app.js` servidos (`descubrir.py`). Y
    que las visitas se cuentan bien, que lo inventado no entra y que el tope corta
    (`visitas.py`, con `MAX_VISITAS_DIA=60`; también los errores con su archivo, de una lista cerrada). Que el cron baja en sus minutos libres
    la tabla de cada liga y lo que le falta, sin pasarse de CPU, que los goles
    esperados de lo que falta son los de los partidos de la semana entre esos
    equipos, que una tabla que falla no se pide cada minuto y que Flask responde
    `no_disponible` (`tablas.py`, con `/standings` y lo que falta en la API falsa;
    la primera tabla del Brasileirão da 500). Que `/api/estado`, `/api/registro` y
    `/api/validacion` dan 304 sin cuerpo con su ETag, también con el `W/` que pone
    Cloudflare al comprimir, en el Worker y en Flask (`sondeo.py`). Y las cuentas, de crear a borrar,
    con el bloqueo por intentos (también 30 a la vez), la cuenta de la primera
    versión que se pasa a usuario, el correo (crear, entrar, cambiar y quitar),
    Turnstile y los tres topes (`cuentas.py`, con `MAX_CUENTAS_DIA=4`,
    `MAX_INTENTOS_DIA=120`, `MAX_ESCRITURAS_CUENTAS_DIA=600` y el Turnstile de mentira
    de `api_falsa.py`, `/turnstile/v0/siteverify`, por `TURNSTILE_VERIFICAR`). Que la porra
    guarda, cambia y quita lo elegido, no deja elegir en un partido empezado o sin pronóstico, ni
    sin sesión o desde otra web, suma bien con un resultado (también la web), no cuenta lo
    publicado tarde, va en la descarga de datos y se borra con la cuenta; el apodo (lo que no vale, el propio
    usuario, repetido entre cuentas) y la clasificación con dos cuentas, en orden, con ETag y cada partido en su
    semana, y que quitarse el apodo saca de ella al momento, y `/porra` con su tarjeta, su texto con la clasificación y en el
    sitemap (`porra.py`, con `MINUTOS_CLASIFICACION=0`). Que los
    avisos de Mis equipos llegan (`avisos.mjs`, con el servicio de avisos de mentira
    de `api_falsa.py`, `/push/<id>`, y `AVISO_ANTES_MIN` de dos semanas para que toquen
    todos los de la semana): cuatro navegadores de mentira se suscriben, cada aviso se
    descifra con la clave de su navegador y lleva su firma VAPID, sus cabeceras y los
    enteros de la web; ninguno se repite ni falta; una estrella nueva trae solo sus
    partidos; el resultado llega una vez; un 410 borra la suscripción; las altas raras
    no entran; la baja pide `auth`; el panel lo cuenta; y la CPU de cada pasada de
    avisos. Que la previa de cada partido (`/api/previa/123`) trae el cara a cara y la forma en casa y
    fuera que salen de las listas de D1, con ETag, 404 y lo de la Champions (`previa.py`). Que la
    página de cada equipo trae su fila de la tabla, su ataque y su defensa
    (los del modelo, con su puesto), su forma (la de la caché) y lo que dijo la web de un
    partido suyo con resultado, con ETag, 404 para uno que no existe, su tarjeta y su texto en
    `/equipo/86`, el marcador en `/partido/123` de un partido terminado, la página de su liga
    (`/liga/PD`: sus partidos con los enteros de la web, la tabla en orden y lo que dijo la web) y
    todos los equipos en el sitemap (`equipos.py`). Que el historial de aciertos trae cada semana
    con sus partidos (solo lo publicado antes de empezar), lo sumado en total, por tramo y por liga
    como lo calcula la prueba, sus vecinas, ETag y 304, 404 para una semana sin resultados, el
    índice que se crea solo, la tarjeta y el texto de `/resultados` y cada semana en el sitemap, y que sin
    semana sale la anterior si la última acaba de empezar (`resultados.py`). Que `/privacidad` se sirve
  con la CSP de la web y sin JavaScript, en el Worker y en Flask (`descubrir.py`), y el
  freno por IP: a la sexta en un minuto desde la misma IP, 429, también al crear, sin
  gastar intentos (`cuentas.py`). Que el calendario de
    Mis equipos es un iCalendar bien formado (CRLF, líneas de 75 octetos, texto escapado)
    con un evento por partido de sus equipos, su hora y su pronóstico, y el resultado al
    terminar; que cambiar los equipos con la misma clave cambia los eventos, que una clave
    borrada vuelve, que quitarlo lo borra en el acto, que lo raro no entra y que el tope de nuevos corta (`ics.py`, con
    `MAX_CALENDARIOS_DIA=5`; va después de la interfaz, que también crea uno). Que la
    limpieza del día borra en un minuto libre del cron las sesiones de más de 180 días y
    los calendarios de más de 120, deja los demás y no se repite antes de un día
    (`limpieza.py`). Que el cron avisa a IndexNow (los dos de mentira de `api_falsa.py`: el
    primero responde siempre 429, como Bing desde Cloudflare, y el segundo acepta) con la clave
    del archivo que sirve la web: la primera vez la portada, las ligas, los partidos y los
    equipos, a los dos y en orden, luego solo lo que cambió (con `/resultados` y la semana del
    partido que terminó) y directo al que aceptó, nada antes de 3 horas, y si no acepta ninguno,
    otra vez pasadas 6, empezando por el que aceptó la última vez (`indexnow.py`). Que la
    vigilancia pasa con la web sana y falla cuando debe (`salud.py`, la última: fuerza una
    actualización; ver `vigilancia.yml` más abajo). Que las rutas del dueño (`/actualizar`,
    `/validar`, `/visitas`, `/api/visitas`) piden el secreto en `Authorization: Bearer`,
    dan 401, 403 o 429 cuando toca (la sexta en un minuto desde una IP, aunque traiga el
    bueno), que `?token=` vale con su `aviso`, que la página del campo trae su CSP y su
    script, y que el secreto no sale en el log de `wrangler dev` fuera de las URL con
    `?token=` (`secreto.py`; el e2e usa un secreto de 32 caracteres). Y la
    interfaz en un navegador de verdad (`interfaz.mjs`,
    Playwright): 14 vistas (semana, día, liga, por claros y por reñidos, búsqueda,
    Mis equipos, el detalle abierto, el de un partido de Mis equipos, la tabla con su
    proyección, la página de un equipo y el historial de resultados, con una semana de mentira)
    en 7 anchos de 360 a 1920 px, sin texto que se salga de su caja, sin
    piezas de una fila que se pisen, sin errores de JavaScript, con la tarjeta y la
    invitación de los avisos (y activarlos y quitarlos contra el Worker, con el
    servicio de avisos del navegador de mentira), crear el calendario y sus enlaces (y quitarlo), la página de
    privacidad en los 7 anchos (con axe en 390 y 1440), Fiabilidad medida → En vivo con tres
    versiones del modelo (con un registro de mentira; axe en 390 y 1440), la porra con una cuenta de
    mentira (elegir en el detalle y Tu porra, con axe en 390 y 1440; el recuadro de lo elegido, la cabecera
    de "Ya jugados", lo de cada uno en su línea, sin la cabecera de la tabla, y la clasificación con la fila
    propia marcada y los apodos enteros; el apodo, que se cambia, y uno repetido, que da error y se queda en el
    campo; y que los botones de la porra no cortan los nombres; sin cuenta, "La porra" en Ligas, en la tira del móvil y su
    tablero en Panorama, y con ella, Compartir en Tu porra), una casilla de cada tramo
    de la rampa (el contraste, con axe en 390 y 1440), los nombres del detalle enlazando con
    la página de su equipo, el texto sin JavaScript de la portada, un partido, un equipo y una
    liga en los 7 anchos (con axe en 390 y 1440) y que la web lo cambia por lo suyo, el panel
    de visitas en 390 y 1440 (el campo, con axe; un secreto malo da error; con el bueno sale
    el panel, que se pidió con la cabecera, sin tocar la URL, `localStorage` ni cookies), y axe-core sin nada en la semana,
    Mis equipos, los dos detalles, la tabla, la página de un equipo y el historial, en el móvil y en escritorio. Es lo que en oct
    2026 encontró la fecha bajo el escudo y "Seguir" cortado en el móvil. El job
    instala Chromium (`npx playwright install --with-deps chromium`) y corre en
    `ubuntu-24.04`, fijado (`runs-on`): Playwright 1.56.1 no sabe instalar las
    dependencias del navegador en Ubuntu 26.04, y el 10 nov 2026 `ubuntu-latest` empezó a
    ir ahí (la PR #48 falló en ese paso, antes de correr ninguna prueba). Al subir
    Playwright a una versión que lo admita, subir también la imagen. Sin red para
    las fuentes de Google, `FUENTES=carpeta` (con `fuentes.css`, `mapa.txt` y los
    woff2) las sirve en local. En GitHub, 3-4 minutos; en local, unos 12.
  - Las variables del Worker van con `--var`, que manda sobre `.dev.vars`: el token
    de verdad, si está ahí, no se usa ni sale a ningún sitio.
  - En local, lo mismo: `npm ci`, `pip install -r requirements.txt` y
    `bash pruebas/e2e.sh`.
- `.github/workflows/vigilancia.yml`: cada 3 horas pide `/salud` a la web de
  Cloudflare. Falla si hay error, si no responde o si la última actualización tiene
  más de 90 minutos, y GitHub manda un email. Desde nov 2026 (tanda 22) falla también
  con dos cosas que antes no se notaban, porque la web seguía actualizándose:
  - **el cron se queda sin tiempo de CPU:** 2 pasadas muertas seguidas (`muertes` en
    `/salud`) o 3 en el día de Lima (`muertes_hoy`). Una suelta se tolera: la siguiente
    hace la mitad y sigue. Las seguidas vuelven a 0 en cuanto las pasadas terminan bien,
    así que entre una mirada y otra no dirían nada: por eso la cuenta del día
    (`muertes_dia` en `candado`, con el día en `dueno`; `sentenciaMuerteDelDia`);
  - **los tiros a puerta no se bajan:** algún CSV de football-data.co.uk lleva más de 24
    horas fallando (`tiros` en `/salud`: cuántos fallan y desde cuándo el que más). Un
    fallo suelto se reintenta a las 6 h. Cada entrada de la sección `tiros` que falla
    lleva `fallando_desde`, la fecha del primer fallo, que los reintentos no mueven y una
    descarga buena quita (`obtenerTirosLiga`; solo en el Worker: Flask no se vigila).
  Los umbrales están en el guion del workflow. Lo prueban `node pruebas/salud.mjs` (la
  fecha del primer fallo) y `pruebas/salud.py`, en `e2e.sh`, que corre ese mismo guion
  contra el Worker local sano, con una pasada muerta de verdad, con varias y con un CSV
  que falla. Se prueba a mano en Actions →
  vigilancia → Run workflow, con una URL que no exista. En un repo público, GitHub
  desactiva las tareas programadas tras 60 días sin actividad (avisa antes por
  email; se reactivan en la pestaña Actions).

## Tipos (dic 2026)

El JavaScript del Worker se comprueba con TypeScript sin pasar a TypeScript ni añadir un
paso de build: `npm run tipos` (`npx tsc --noEmit -p jsconfig.json`). Lo hace la CI
(**Flask contra el Worker**, antes de `e2e.sh`). TypeScript va solo en devDependencies, fijado
(7.0.2, el compilador nativo: revisa los cuatro archivos en ~0,2 s), y no llega a lo que se
despliega.

- **Qué se revisa:** solo los archivos de `worker/` que empiezan por `// @ts-check`: hoy
  `modelo.js`, `config.js`, `almacen.js` y `cuentas.js`. `jsconfig.json` lleva
  `checkJs: false` a propósito: con `true` entraría todo `worker/` por las importaciones (unos
  1.400 errores, casi todos parámetros sin tipo). Con `strict` completo.
- **Los tipos van en JSDoc**: `@param`, `@returns`, `@typedef` (las fichas y las filas de D1 en
  `almacen.js`, las fuerzas y los partidos compactos en `modelo.js`, la sesión en `cuentas.js`)
  y, donde tsc no puede saber algo que el código sí garantiza, un `/** @type {...} */ (expr)`
  con un comentario del porqué. Solo comentarios: el código que corre no cambia.
- **Los del runtime** (`D1Database`, `Request`, `crypto.subtle`, `Env` con sus bindings): en
  `worker-configuration.d.ts`, generado con `npx wrangler types` desde la propia wrangler (sin
  `@cloudflare/workers-types`). Si cambia `wrangler.jsonc` (un binding, una variable, la fecha
  de compatibilidad) o se sube wrangler, se vuelve a generar y se sube con el cambio: la CI lo
  comprueba con `npx wrangler types --check`.
- **Para sumar otro archivo:** `// @ts-check` en su primera línea, `npm run tipos` y los
  JSDoc que pida, sin tocar el código. Si tsc encuentra un fallo de verdad, se arregla en otra
  PR, aparte.

