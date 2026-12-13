# pronosticos-bot — contexto de proyecto

Resume el estado, las decisiones ya tomadas y por qué, para no repetir
investigación ya hecha. Claude Code lee este archivo automáticamente al abrir el
proyecto.

## Qué es

Web que predice resultados de fútbol (1/X/2, doble oportunidad y mercados de
goles: más/menos, ambos marcan, porterías a cero, por cuánto gana y marcadores) con un modelo
Poisson de la fuerza en ataque y en defensa de cada equipo, que un filtro de Kalman sigue partido a
partido con sus goles y sus tiros a puerta desde la temporada de antes de la anterior (modelo 7, nov
2026; ver "El modelo").
Corre en dos sitios con la misma lógica:

- **Cloudflare Workers** (`worker/`, oct 2026): la web pública desde el 18 oct
  2026. JavaScript, base D1 y un cron por minuto. Ver "Cloudflare: cómo funciona".
- **Render** (`app.py`, Flask): la versión de siempre, **suspendida desde el 18
  oct 2026**. Sigue siendo la referencia del modelo: la usan `afinar_liga.py`,
  `afinar_champions.py`, `validacion.py` y `test_paridad.py`, en local.

- Repo: `pronosticos-bot`
- Carpeta local: `C:\Users\Alvaro\Desktop\webapp`
- URL en Render: https://pronosticos-bot.onrender.com (suspendido: no responde;
  ver "Render: cómo se despliega").
- URL en Cloudflare: https://pronosticos-bot.alvarocornejo2010.workers.dev
  (funcionando desde el 18 oct 2026). En Settings → Domains sale también
  `*-pronosticos-bot.alvarocornejo2010.workers.dev`: es el patrón de las URLs de
  Preview, no la web (ver "Cloudflare: cómo se despliega").
- Ficheros clave: `app.py`, `public/index.html`, `public/app.js`,
  `validacion.py`, `worker/`, `wrangler.jsonc`, `test_paridad.py`, `pruebas/`,
  `.github/workflows/`, `afinar_liga.py`, `afinar_champions.py`, `diagnostico.py`
- **El repo es público**: todo lo que se sube (y su historial) lo ve cualquiera.
  Ver "Seguridad".

## Stack

- Python 3.12.7 en Render (el default de Render es 3.14 y rompe scipy — fijar
  versión explícitamente, `runtime.txt`). En local: 3.14.
- Flask + gunicorn (`gunicorn app:app`), scipy para el modelo Poisson.
- Datos: football-data.org, plan free (10 peticiones/minuto, sin acceso a
  temporadas 2021/2022 — devuelven HTTP 403). Y los tiros a puerta de cada partido,
  de football-data.co.uk (gratis, sin cuenta: un CSV por liga y temporada; ver "El
  modelo"), para 8 de las 9 ligas (el Brasileirão no los trae).
- Ligas activas: PD, PL, FL1, BL1, SA, DED, PPL, ELC, BSA: todas las ligas del
  plan free. Torneo: la Champions (CL, en `TORNEOS`), que se predice con un
  modelo propio (ver "Champions: cómo se predice"). Mundial y Eurocopa no se
  ponen: son de selecciones y no hay con qué medirlas. Europa League y
  Conference League no están en el plan free.
- El Brasileirão (BSA) va de enero a diciembre: su temporada es el año natural
  (`LIGAS_ANO_NATURAL`). `temporada_actual(codigo)` lo tiene en cuenta para el
  prior; sin eso, entre enero y junio se anclaría en la temporada de hace dos
  años.
- Cloudflare, plan gratis: Worker en JavaScript (módulos ES, sin build ni
  dependencias), D1 (base `pronosticos-bot`, id
  `ab0a2af0-6f18-4e8d-92f4-32326e651bff`, región ENAM), un Cron Trigger cada
  minuto y la web como archivo estático (`public/`). Límites que mandan en el
  diseño: **10 ms de CPU por ejecución** (también en el cron), 50 peticiones
  externas por ejecución, 100.000 peticiones al día, 5 crons por cuenta; D1, 5
  millones de filas leídas y 100.000 escritas al día (desde sept 2026 se
  cortan al pasarse). `wrangler` va fijado en `package.json`.

## Arquitectura

Lo que sigue describe `app.py`. El Worker hace lo mismo con otro ritmo y otro
almacén: ver "Cloudflare: cómo funciona".

**Actualización reanudable por presupuesto.** Cada pasada gasta como mucho
`PRESUPUESTO_REQUESTS` (40). Al agotarse, el estado queda en `parcial` y la
siguiente pasada continúa por los partidos más cercanos. Las predicciones se
conservan 24h. `MIN_MINUTOS_ACTUALIZACION` no aplica cuando el estado es
`parcial`: continuar no es rehacer trabajo.

**Planificador interno** (sustituyó a cron-job.org). Hilos que arrancan al
importar el módulo:

- keep-alive cada 9 min: pide `/salud` a sí mismo vía `RENDER_EXTERNAL_URL`.
  Render free duerme el servicio tras 15 min sin peticiones entrantes, y un hilo
  de fondo no cuenta como tráfico.
- actualizador cada 5 min: decide si toca actualizar y ejecuta. También lanza la
  validación la primera vez, pero solo cuando el calendario ya está `listo`:
  llenar la web es más urgente que medir el modelo y las dos cosas compiten por
  las mismas 10 peticiones/minuto.

En local viene desactivado por defecto (solo se activa si detecta
`RENDER_EXTERNAL_URL`), para que `afinar_liga.py`/`afinar_champions.py` puedan importar
`app.py` sin gastar cuota de la API.

**Coste:** el plan free da ~750h de instancia/mes por workspace (el mes tiene
~730h). Con el keep-alive el servicio va 24/7 y las consume casi todas. Cabe si
`pronosticos-bot` es el único servicio del workspace — un segundo servicio free
suspendería a ambos.

**La interfaz no usa Jinja2.** `public/index.html` (antes `templates/`) no tiene
ni una etiqueta `{{ }}`: Flask la sirve como plantilla (`template_folder=
"public"`) y Cloudflare como archivo estático, con sus cabeceras en
`public/_headers`. Es un shell estático con el CSS en línea y el JS en
`public/app.js` (Flask lo sirve en `/app.js`; la imagen para historias va aparte,
en `public/imagen.js`, que se carga con `import()` solo al pulsar "Imagen"), que se pinta entero en
el cliente sondeando `/api/estado` (cada 15 s mientras hay cálculo en curso, cada
minuto el resto del tiempo y nada con la pestaña oculta: al volver a ella pide en
el acto). El sondeo lleva el ETag de la vez anterior y, si nada cambió, el servidor
contesta 304 sin cuerpo (`condicional` en `worker/index.js`, `_condicional` en
`app.py`; también `/api/registro` y `/api/validacion`): antes viajaban ~100 KB (15
comprimidos) cada 30 s, ~1,8 MB por hora de datos móviles. Con 304 la web repinta
igual, por lo que depende de la hora (la cuenta atrás, los que ya empezaron, Hoy y
Mañana): cuesta 11-26 ms en un móvil lento. No hay `static/`, ni build, ni
dependencias de JS; de
fuera solo llegan las fuentes Saira y Figtree (Google Fonts, con fallback del
sistema), los escudos (URLs de football-data.org) y, al crear una cuenta,
Cloudflare Turnstile (ver "Cuentas"). Al tocar la web se trabaja
sobre las funciones `pintar*` y `html*` de `app.js`, no sobre bucles de
plantilla. **Nada de JavaScript en `index.html`** (ni `<script>` en línea ni
`onclick=`): la CSP (`script-src 'self'`) lo bloquearía y la web se quedaría en
blanco. Para cargar algo de otro dominio hay que añadirlo a la CSP en los dos
sitios (ver "Seguridad"). Ojo al probar en local: fuera del modo debug, Flask guarda la
plantilla compilada y no ve los cambios de `index.html` hasta reiniciar. Cada
zona guarda una "huella" de lo último que pintó y solo toca el DOM si cambió
(`pintarBloques` lo hace bloque a bloque en la lista central): sin eso la tabla
parpadearía y perdería el scroll en cada sondeo. Los nombres de equipo vienen de
football-data.org, así que todo lo que entra pasa por `esc()`.

**Interfaz: marcador de estadio de noche (oct 2026).** Grande y legible, sin
márgenes vacíos. La banda de arriba es el marcador; debajo, tableros redondeados:

- Escritorio (≥1180px): banda del marcador arriba (marca, buscador —`/` lo
  enfoca, Esc lo limpia— y los 10 próximos partidos como tarjetas con escudos,
  cuenta atrás y la casilla dorada del favorito). Debajo, tres tableros de alto
  fijo. Izquierda: Ligas (insignia con la sigla, media de goles que usa el
  modelo y recuento) y Fiabilidad medida (`/api/validacion`, con selector
  1X2 / +2.5 / Ambos y, en Cloudflare, Temporada / En vivo: el registro en
  vivo de `/api/registro`). Centro: tira de días + tabla. Derecha: Los más
  claros (los 8 favoritos más fuertes de la semana; un clic abre el partido),
  Confianza del favorito (histograma), Últimos 7 días (en cuántos acertó el
  favorito frente a lo que esperaban sus probabilidades, por tramo, y la mayor
  sorpresa) y Resultados (los últimos 8 partidos terminados del registro: lo que
  la web le dio a lo que pasó y si acertó el favorito, con un enlace al historial de
  todas las semanas, `#/resultados`); los dos últimos, solo en Cloudflare. Abajo, barra de estado. Entre 880 y
  1179px los laterales se apilan en una sola columna. En móvil, una columna con
  pestañas fijas abajo: Partidos / Panorama / Ligas; la cabecera no es pegajosa
  (se va al bajar y las cabeceras de grupo se anclan arriba del todo).
- Un solo calendario: la tira de días. Primera tarjeta "Semana" (o "Todas" en
  una liga) y luego un día por tarjeta, con su recuento y una barrita por
  partido coloreada por la fuerza del favorito. Antes había además un
  calendario mensual a la izquierda y un "mapa de la ventana" por días a la
  derecha: se quitaron por repetir lo mismo. "Cómo leer la tabla" también se
  quitó: cada cabecera de columna lo explica en un tooltip.
- La tabla responde al ancho del panel central (container query `centro`), no
  al de la ventana. Las columnas entran por prioridad: <640px compacta (equipos
  apilados + 1 X 2), ≥640px tabla con 1 X 2, ≥780px más de 2.5 y ambos marcan,
  ≥940px 1X/X2/12, ≥1080px goles esperados y muestra, ≥1280px la barra de
  reparto. La columna Liga solo aparece en las vistas que mezclan ligas. En las
  que mezclan días en una sola lista (Claros o Reñidos, una liga entera fuera del
  orden por hora, la búsqueda) cada fila lleva su día ("Sáb 31 oct", o solo "Hoy" /
  "Mañana") debajo de la hora, y la columna de la hora se ensancha (`con-dia` en
  `.centro`, `--col-hora` y `--col-hora-c`): antes iba al lado, no cabía en la
  columna y se metía bajo el escudo del local (oct 2026).
- **El detalle de un partido** (al abrirlo, oct 2026; antes era una lista de
  etiquetas con frases). Arriba, los dos equipos frente a frente (escudo,
  nombre entero y "Seguir"; con el panel central de menos de 420px, solo la
  estrella, que el texto no cabía), y en medio la liga, la hora y Compartir. Debajo,
  el pronóstico en una frase (`htmlVeredicto`: "Favorito claro: X. De cada 10
  partidos así, gana unos 7"; claro con 60 o más, intermedio de 45 a 59 y parejo
  por debajo, los tramos del registro, con el entero que enseña la tabla). Luego,
  bloques con título pequeño: Quién gana (una barra repartida 1/X/2, cada tramo
  en el tono de la rampa de su probabilidad, con leyenda), Doble oportunidad
  (tres casillas), Goles esperados (dos barras enfrentadas desde el centro, en
  la tinta del texto: no son probabilidades), Portería a cero, Cómo gana
  (cuatro casillas: gana por 2 o más y gana sin recibir gol, de cada uno; ver
  "Mercados de goles"), Goles en el partido (el histograma 0 a 5+), Más / menos (1.5, 2.5 y 3.5, una barra
  repartida cada una), Ambos marcan y Marcadores más probables (tres
  casillas). Al final, apagado, "Cómo se calculó": muestra, cuándo, lo de la
  Champions y las notas. Los avisos (pocos partidos, liga fuera del plan,
  números viejos) van justo debajo de los equipos. Con el panel central de
  760px o más (container query `centro`), resultado y goles en dos columnas.
  Todos los % son enteros, los mismos que la tabla (`reparto`); "menos de" y
  "ambos marcan: no" son 100 menos el entero de "más de" y "sí". Cada % de los
  mercados (1X2, doble oportunidad, porterías a cero, cómo gana, más/menos, ambos
  marcan y marcadores) lleva debajo su **cuota justa** (`cuotaJusta`: 100 / el entero que
  se enseña, para que cuadre a la vista: 56 % es 1.79), siempre visible, como
  pidió el dueño del proyecto (oct 2026); "Cómo se calculó" explica qué es (lo que
  pagaría una apuesta sin el margen de la casa; las casas pagan menos) y que
  apostar es solo para mayores de 18. El histograma de goles no la lleva.
- Los % de 1/X/2 se redondean por resto mayor para que sumen 100, y la doble
  oportunidad se suma de esos mismos enteros: lo que se lee, cuadra. Igual el
  histograma de goles; "menos de" y "ambos marcan: no" se restan del número ya
  redondeado. La casilla de los próximos y la de los más claros usan el mismo
  entero que la tabla (`pctFavorito`).
- Rutas por hash: `#/`, `#/semana`, `#/dia/2026-10-10`, `#/liga/PD`,
  `#/liga/PD/2026-10-10`, `#/liga/PD/tabla` (ver "Tabla y proyección"), `#/favoritos`,
  `#/equipo/86` (ver "Página de cada equipo"), `#/resultados` y `#/resultados/2026-10-26`
  (ver "Historial de aciertos"), `#/porra` (ver "Porra contra el modelo"). `#/` es toda la semana en escritorio y
  el primer día en móvil. Y cinco sin hash, para compartir y para los buscadores:
  `/partido/123` (ver "Compartir y favoritos"), `/equipo/86`, que pasa en el acto a
  `/#/equipo/86`, `/liga/PD`, que pasa a `/#/liga/PD` (ver "Buscadores"), `/resultados`
  (o `/resultados/2026-10-26`), que pasa a `/#/resultados`, y `/porra`, que pasa a `/#/porra`.
- Tipografía: Saira (marca, títulos y todos los números) y Figtree (nombres y
  textos), de Google Fonts. Las dos tienen cifras tabulares, comprobadas en el
  navegador: las columnas de números no bailan.
- Redondeo con jerarquía: tableros 20px, tarjetas 14, controles 10, celdas 8 y
  píldoras redondas. Sin sombras ni degradados de adorno.
- Color: el oro es la probabilidad y nada más lo usa. La rampa es de un solo
  tono ámbar, 8 tramos (`RAMPA`), validada con el modo `--ordinal` del script
  de dataviz: luminosidad monótona, saltos ≥ 0.06, el tramo más bajo ≥ 2:1
  sobre el tablero y sobre el hover, tono que varía 11°. Tinta blanca en los
  tres primeros tramos y oscura en el resto, todas ≥ 4.8:1. La rampa anterior
  (arena oliva) no pasaba ese validador: dos tramos casi iguales, el más bajo a
  1.15:1 del fondo y 53° de tono. El blanco marca lo seleccionado (día, liga,
  orden). En las casillas, la etiqueta, qué es y la cuota justa van más apagadas
  (`opacity` 0.8 y 0.85), salvo en los tramos de 30 y 40 (`op: 1` en `RAMPA`, `--op`):
  ahí bajaban a 3.75-4.3:1, por debajo del 4.5 del texto pequeño. Lo encontró axe el 27
  oct con una doble oportunidad de 40 y pico: dependía de los datos del día, así que
  `interfaz.mjs` pasa ahora una casilla de cada tramo. **Si se toca la rampa o esas
  opacidades, volver a mirarlo.**
- Ligas: la Champions va primera, con una insignia de contorno (UCL): es un
  torneo y no gasta un tono. Las ligas llevan insignia con la sigla dentro (ESP,
  ENG, FRA, ALE, ITA, NED, POR, EN2, BRA) y el tono de la liga de fondo; tinta oscura o blanca según el tono, todas
  ≥ 4.8:1. Como la sigla va siempre dentro, las insignias pueden ir mezcladas
  (tabla, próximos, más claros). Los tonos son los 8 de la paleta oscura de
  referencia del skill dataviz, validados por pares vecinos en el orden fijo
  PD, PL, FL1, BL1, SA, DED, PPL, ELC (`ORDEN_LIGAS`): cada vecino se separa al
  menos ΔE 19 en visión normal y 8.7 con daltonismo. La novena, BSA, va en gris
  rayado (`--liga-BSA`): la paleta validada tiene 8 tonos y un noveno inventado
  no pasaría la prueba. Pares que no son vecinos se parecen mucho (LaLiga rojo y
  Bundesliga naranja, ΔE ≈ 7; Bundesliga y Eredivisie ámbar, ΔE ≈ 11): si cambia
  el orden o se añade una liga, hay que volver a validar la paleta. Ningún texto
  va en color de liga.
- Escudos y nombres cortos: `_ficha_base` añade `local_corto`, `local_sigla` y
  `local_escudo` (y los de visita) sacados de la misma respuesta del calendario:
  cero peticiones extra. `_escudo` solo deja pasar URLs https; si una imagen no
  carga, la web pinta un monograma, y sin esos campos abrevia el nombre largo.
- Logo "Casilla": tres casillas 1 X 2 con el favorito encendido, en tres tramos
  de la rampa (#ffd24c, #a18047, #594d39). El mismo SVG va en la cabecera y
  como favicon (data URI del `<link rel="icon">`).

**Endpoints:** `/` (web), `/api/estado`, `/api/ligas` (qué ancla y qué media usa
cada liga, con cuántos partidos de hasta tres temporadas se ajustaron sus fuerzas
(`partidos_fuerzas`) y, en las 8 con tiros a puerta, con cuántos de ellos con tiros, el
exponente de sus fuerzas y si falló la última descarga del CSV), `/salud` (en Cloudflare, también las
pasadas muertas y los CSV de tiros que fallan: ver "Pruebas automáticas", `vigilancia.yml`), `/actualizar?token=...&forzar=1`,
`/validar?token=...[&temporada=N]` (lanza el backtest), `/api/validacion` (su
resultado), `/api/registro` (el registro en vivo; en Render responde
`no_disponible`) y `/api/contar` (POST: los avisos de visita de la web; en Render
no hace nada). Solo en Cloudflare: `/visitas?token=...`, el panel de visitas, y
`/api/visitas?token=...`, lo mismo en JSON (ver "Visitas"). Y `/partido/123`, la
web con la tarjeta de ese partido para compartir (en Render, la web sin tarjeta;
ver "Compartir y favoritos"), y `/robots.txt` y `/sitemap.xml` para los buscadores
(ver "Instalable y buscadores"). Y las cuentas: `/api/cuenta` (la de la sesión;
en Render, `disponible: false`) y, solo en Cloudflare, `/api/cuenta/crear`,
`/entrar`, `/equipo`, `/contrasena`, `/correo`, `/usuario`, `/salir`, `/borrar` (POST),
`/datos` (ver "Cuentas"), `/porra` (GET y POST) y `/apodo` (POST), y `/api/porra/clasificacion` y `/porra`, la web con la tarjeta de la porra y su texto (en Render, la web sin ellos; ver "Porra contra el modelo"). Y `/api/tabla/PD`, la tabla de una liga y lo que le falta
de temporada (en Render, `no_disponible`; ver "Tabla y proyección"). Y los avisos de
Mis equipos: `/api/avisos` (la clave pública VAPID; en Render, `disponible: false`) y,
solo en Cloudflare, `/api/avisos/alta` y `/api/avisos/baja` (POST; ver "Avisos de Mis
equipos"). Y `/api/previa/123`, el cara a cara y la forma en casa / fuera de un partido (en Render,
`no_disponible`; ver "Cara a cara y forma"). Y `/api/equipo/86`, la página de un equipo (en Render, `no_disponible`), y
`/equipo/86`, la web con su tarjeta (en Render, la web sin tarjeta; ver "Página de cada
equipo"). Y el calendario de Mis equipos, solo en Cloudflare: `/api/calendario` (POST) y
`/calendario/<clave>.ics` (ver "Calendario de Mis equipos"). Y `/privacidad`, la política
de privacidad (ver "Privacidad"). Y `/liga/PD`, la web con la tarjeta y el texto de una liga
(en Render, la web sin ellos; ver "Buscadores"), y `/0929ae0a00d11dc89eade75a541f841f.txt`, la
clave de IndexNow (un archivo de `public/`). Y el historial de aciertos: `/api/resultados[?semana=
2026-10-26]` (en Render, `no_disponible`) y `/resultados[/2026-10-26]`, la web con su tarjeta y su
texto (en Render, la web sin ellos; ver "Historial de aciertos").

**Efecto secundario de cada deploy:** el disco de Render free es efímero, cada
deploy borra `cache.json` y `data.json`. La web dice "Todavía no hay datos"
hasta la primera actualización, que el planificador lanza sola unos 20 s
después de arrancar y que paga el coste completo de API porque la caché está
vacía. Desde nov 2026 (modelo 7) eso son unas 55 peticiones: por liga, su calendario,
la temporada anterior, la de antes y lo jugado de esta (de ahí salen las fuerzas de
todos sus equipos), y para la Champions lo mismo (sin la de antes) más la liga de los
equipos que no salen en ningún calendario. Dos pasadas de 40: la web se llena en unos
10 minutos (antes eran ~220 peticiones, dos por equipo, y ~55 minutos). Más los 24 CSV de
los tiros a puerta (tres por liga, de football-data.co.uk), que no gastan peticiones de la API.
`/actualizar?token=...&forzar=1` no acelera
esto: sirve para rehacer una pasada antes de `MIN_MINUTOS_ACTUALIZACION`
(25 min) y para volver a bajar el calendario ignorando la caché.

En Cloudflare no pasa: D1 sobrevive a los despliegues y la web solo arranca
vacía la primera vez (unos 40 min hasta llenarse). La web sabe en cuál de los
dos está (`plataforma: "cloudflare"` en `/api/estado`) y explica cada caso.

## Cloudflare: cómo funciona (oct 2026)

`worker/` es `app.py` + `validacion.py` pasados a JavaScript función a función,
con las mismas cachés, validez, orden y redondeos. **Mismos números:**
`test_paridad.py` corre el modelo de los dos lados con miles de casos (goles
esperados, 1X2, mercados, Champions, validación entera, redondeo, ascendidos y
descendidos) y da 0 diferencias en unos 187.000 valores. Y de punta a punta,
contra una API falsa determinista (`/api/estado` con 149 partidos y 16 de
Champions, `/api/ligas`, `/api/validacion` de las 9 ligas, con equipos que
suben a la Premier y bajan a la Championship): 0 diferencias entre Flask y el
Worker, también con 1 de cada 5 peticiones respondida con 429. Esa prueba está en
`pruebas/` (ver "Pruebas automáticas").

Ficheros: `config.js` (constantes, las mismas de `app.py`), `modelo.js` (el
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

**Tablas de D1** (se crean solas si faltan, `ESQUEMA` en `almacen.js`):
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
muertas seguidas y las del día), `visitas` (los contadores de visitas por día, ver "Visitas"), las de
las cuentas: `cuentas`, `usuarios`, `correos`, `accesos`, `sesiones`, `favoritos`, `porra` y `apodos` (ver
"Cuentas" y "Porra contra el modelo"), y las de los avisos: `suscripciones`, `avisos` y `envios` (ver "Avisos de
Mis equipos"), y `calendarios` (ver "Calendario de Mis equipos").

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
`app.py` para que `/api/estado` sea igual en los dos). Para la última jornada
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

**Cambios respecto a `app.py`** (ninguno toca el modelo):
- un 429 de la API no se calcula a ciegas: el partido espera al minuto
  siguiente (`app.py` lo publicaba solo con la media de liga, 24 h);
- una petición que falla no se repite partido tras partido en la misma pasada;
- si el calendario cambia la hora o el nombre de un partido ya calculado, la
  ficha se corrige sin recalcular (`app.py` enseñaba la hora vieja hasta 24 h);
- un partido por jugar que deja de venir en el calendario se conserva hasta que
  falta en dos descargas seguidas (`VECES_AUSENTE`; la cuenta va en `ausentes`
  de la sección `calendario`). Y si una descarga falla, los partidos que ya había
  se quedan (`app.py` borraba la liga entera y la rehacía con lo que llegara).
  football-data responde a veces 200 con la lista incompleta: el 21 oct 2026, a
  las 09:14 de Lima, dio 5 de los 11 partidos de LaLiga de la semana, y los otros
  6 seguían programados. La web los perdió dos horas;
- una predicción caducada (24 h) se sigue enseñando hasta que la nueva está
  calculada; solo sale sin números un partido que nunca tuvo predicción
  (`app.py` la quitaba al caducar). Como las predicciones se calculan casi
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

## Visitas (oct 2026)

Para saber cuánta gente entra, si vuelve y qué mira, sin cookies, sin guardar IPs
y sin servicios de fuera (la CSP sigue igual). Lo cuenta `worker/visitas.js`; se
ve en `/visitas?token=...` (el mismo `UPDATE_SECRET`), una página ya pintada por
el Worker, sin JavaScript, con su propia CSP y `noindex`.

- **La web avisa** (`app.js`, sección VISITAS) con una petición al entrar
  (`entrada`: nuevo, vuelve o repite, días desde la última visita, ancho de
  pantalla y dominio de la página de la que llegó) y otra al irse, con lo demás
  junto (`sendBeacon` al ocultar la pestaña): partidos abiertos, ligas, búsquedas
  y pestañas del móvil. Para saber si vuelve, el navegador guarda en
  `localStorage` solo el día de su última visita
  (`pronosticos.ultima_visita`). Un visitante es un navegador en un día.
- **Se guarda sumado** en la tabla `visitas` (día de Lima, tipo, clave, n), sin
  nada de quién es quién: unas 200 filas al día, casi todas de partidos.
  `WITHOUT ROWID`, para que cada suma sea una escritura y no dos.
- **Nada inventado entra:** cada clave se coteja con una lista fija (ligas,
  pantallas, pestañas, orígenes por dominio) y un partido solo cuenta si tiene
  predicción. No cuenta lo que llega de otra web (`Origin`), de un bot que ejecuta
  JavaScript (`bot/`, `headless`, `lighthouse`...) ni lo de más de 4 KB.
- **Tope diario** (`MAX_VISITAS_DIA`, 20.000 escrituras): D1 da 100.000 al día y
  la actualización necesita las suyas. Si alguien machaca
  `/api/contar`, se pierden las cuentas de ese día, no las predicciones; el
  panel avisa de los días en que se llegó al tope. Con ~6 escrituras por
  visitante nuevo, da para unos 2.000-3.000 visitantes al día; si se llega, subir
  el tope o juntar más los avisos.
- **Lo que no se sabe:** WhatsApp y las demás apps casi nunca mandan de dónde
  viene la gente (sale como "Directo o desde una app"); quien entra desde dos
  aparatos cuenta dos veces.
- **El sondeo, con la pestaña oculta, para** (`bucle` en `app.js`): antes una
  pestaña olvidada pedía `/api/estado` cada 30 s todo el día, hasta 2.880
  peticiones de las 100.000 diarias del plan gratis. El registro en vivo (cada
  15 min) tampoco se pide con la pestaña oculta. Con la pestaña a la vista, una
  petición por minuto (ver "Arquitectura").
- **Errores del navegador** (`error`, clave `tipo:línea`): `app.js` apunta desde
  su primera línea los errores de JavaScript de sí misma (no los de una extensión)
  y las promesas rechazadas sin atrapar (`Promesa:0`), solo el tipo (de una lista
  cerrada; lo demás cuenta como `Error`) y la línea, nada del mensaje, que puede
  llevar datos de la página. Como mucho 3 por visita y 3 por aviso. En el panel,
  "Errores del navegador": si una línea sube, la web falla en algún aparato.
- **Compartir y favoritos** también se cuentan: veces que se pulsó Compartir
  (`compartir`, por partido), imágenes para historias (`imagen`, por partido), visitas que llegaron por un enlace `/partido/123`,
  `/equipo/86` o `/liga/PD`, compartido o desde un buscador (`enlace`, por tipo), estrellas puestas (`favorito`) y visitantes que siguen a algún
  equipo (`con_favoritos`). Y la app: instalaciones (`instalada`) y visitantes
  que entraron desde la app instalada (`en_app`, `display-mode: standalone`). En
  el panel, el tablero "Compartir, favoritos y app". Los avisos los cuenta el Worker,
  no la web (ver "Avisos de Mis equipos").
- **El historial de aciertos:** las veces que se abre `#/resultados` (`resultados`; en el tablero
  "Compartir, favoritos y app"); las llegadas por un enlace `/resultados` van con las demás
  (`enlace`).
- **La página de cada equipo:** las veces que se abre (`equipo`, por equipo: solo cuenta
  si está en la tabla de una liga o juega en la semana) y que se pulsa su Compartir
  (`compartir_equipo`); las llegadas por un enlace `/equipo/86` van con las de
  `/partido/123` y `/liga/PD` (`enlace`). En el panel, "Equipos que más se abren".

## Tabla y proyección (oct 2026)

En cada liga, una tarjeta "Tabla" en la tira de días (justo después de "Todas")
lleva a `#/liga/PD/tabla`: la clasificación de football-data y, por equipo, sus
puntos al final de la temporada (de media) y en cuántas de las temporadas
simuladas acaba campeón, entre los cuatro primeros (en la Championship, en el
ascenso directo, los dos primeros) y en el descenso directo. Para la Champions no
hay (es un torneo).

- **El servidor** (`worker/tablas.js`) baja, por liga, la tabla
  (`/competitions/PD/standings`, unos KB) cada 12 h y lo que falta de la temporada
  (`/matches?status=SCHEDULED,TIMED,POSTPONED`, una respuesta grande) cada 24 h,
  y monta el documento `tabla:PD`: la tabla y cada partido que falta con sus goles
  esperados, de `calcularXgPartido` con las mismas fuerzas y la misma media de liga
  que los partidos de la semana (`tablas.py` comprueba que coinciden). Entra lo que
  falta y no había empezado 2 h 30 antes de bajar la tabla (lo que estaba en juego
  no está en ella), y los aplazados; los playoffs no (`soloLiga`). Es lo menos
  urgente: va en un paso propio del cron, `tablas`, solo en los minutos en que no
  toca ni actualizar ni validar y con la web al día, una liga y una petición por
  minuto (`tocaTablas`, `pasoTablas`; lo lee del documento `tablas_resumen`, uno
  más en los que el planificador lee cada minuto). Una tabla que falla no se vuelve
  a pedir hasta pasada una hora. Unas 27 peticiones al día. Desde cero, unos 18
  minutos libres para las 9 ligas.
- **La web** la simula (`simularPorTandas`, sección TABLA de `app.js`): 4.000
  temporadas, cada partido con dos Poisson de sus goles esperados, de 500 en 500
  para que la página responda (en un móvil, menos de medio segundo con 300
  partidos). Semilla fija (mulberry32 con la liga y las fechas de la tabla): los
  mismos datos dan los mismos números en cada visita. En empate a puntos cuenta la
  diferencia de goles y luego los goles a favor; algunas ligas desempatan antes por
  los enfrentamientos directos (lo dice la nota). Las zonas, en `ZONAS`
  (`worker/config.js`, reglas de 2025/26): bajan 3 en LaLiga, la Premier, la Serie A
  y la Championship, 2 directos en la Bundesliga, la Ligue 1, la Eredivisie y la
  Primeira (el 16 juega la promoción, no cuenta) y 4 en el Brasileirão. **Si cambia
  el reglamento de una liga, cambiarlas ahí.**
- Los % van en la escala de probabilidad de la web (oro), "<1" por debajo de 1 y
  "—" si no pasa nunca. Con el panel central estrecho, sin PJ ni DG y con las
  cabeceras abreviadas. Es una `<table>` de verdad, con `caption` y títulos de
  columna con su explicación (`abbr`).
- **Lo que no sabe:** cada equipo juega lo que le queda como dicen sus fuerzas de
  hoy, sin que cambien por el camino, y los desempates por enfrentamientos directos y
  las sanciones de puntos no entran.
- **Medida** (`python afinar_liga.py tabla`, oct 2026; con el modelo 7, nov 2026): 87
  temporadas completas de openfootball cortadas al 25, 50 y 75 % jugado, simuladas desde ahí
  como la web (las fuerzas y la media de liga del día del corte, 4.000 veces) y comparadas con
  cómo acabaron. Las zonas que enseña la web cuadran: de lo que daba entre un 10 y un 30 %
  pasó el 18.2 % (daba 18.5 de media), de 30 a 50, el 39.4 (39.3), de 50 a 70, el 58.9
  (59.9), de 70 a 90, el 78.1 (80.4) y de 90 a 99, el 95.8 (95.3). Lo más flojo: un descenso
  que daba entre 70 y 90 % pasó el 76.3 % (198 casos; con el modelo 6, el 71.9). Los puntos
  finales se desvían de la columna Proy. 6.4 de media con un cuarto de temporada jugado, 4.7 a
  la mitad y 3.2 con tres cuartos, sin sesgo; caen en el 10-90 % de las simulaciones el 74, 79
  y 81 % de las veces (con el modelo 6, 71, 77 y 80): con la temporada de más en el filtro, el
  principio ya casi no sale seguro de más. Se probó a mover la fuerza de cada equipo al azar
  en cada temporada simulada (lognormal, sigma de 0.03 a 0.15): con el modelo 6 ayudaba algo en
  el ajuste (0.08: -2.3 se en la log loss de las zonas) y nada en la prueba; con el 7, nada en
  ninguna (de -1.6 a +1.5 se). No se pone: la proyección se queda como estaba.
  La nota de la tabla en la web lo dice.
- Se cuenta en las visitas (`tabla`, por liga): "Tablas que más se abren".

## Compartir y favoritos (oct 2026)

- **Imagen para historias** (oct 2026): bajo Compartir, el botón "Imagen" hace un
  PNG de 1080×1920 con el pronóstico (`public/imagen.js`, en un canvas, en el
  navegador: cero peticiones y cero CPU del Worker). Lleva la liga, la fecha con la
  hora de Lima, los dos equipos, la frase del veredicto, la barra 1X2 con los mismos
  enteros y tonos que la web, más de 2.5, ambos marcan y el marcador más probable,
  y la dirección de la web, todo por encima de los ~200 px de abajo, que en una
  historia de Instagram tapa la barra de responder. Se comparte con el menú del
  sistema si deja compartir archivos (`navigator.canShare({files})`: Android,
  iPhone) y si no, se descarga. Los escudos se piden con CORS; si football-data no
  lo permite, va el monograma (un escudo sin CORS no se puede exportar del canvas).
  Los tonos de liga salen de las variables CSS; el Brasileirão, rayado en la web, va
  en gris. `interfaz.mjs` comprueba que sale un PNG de 1080×1920.
- **Compartir:** cada partido abierto tiene un botón Compartir (en la cabecera del
  detalle, bajo la hora). En el móvil abre
  el menú del sistema (WhatsApp, Telegram...); si no lo hay, copia el enlace
  `/partido/123`. El texto lleva la fecha escrita y la hora de Lima, como la
  tarjeta: se lee otro día y quizá en otro país, así que nada de "Mañana 14:00". Esa ruta la sirve el Worker (`compartir.js`): pide `index.html`
  a los archivos estáticos (con sus cabeceras de `public/_headers`, CSP incluida)
  y cambia el bloque entre `<!-- og -->` y `<!-- /og -->` por las etiquetas Open
  Graph del partido: título con los equipos y descripción con la liga, la hora de
  Lima y el 1X2 con los mismos enteros que la tabla (`enterosQueSuman`). Cuesta
  una fila de D1. La imagen es `public/og.png` (1200×630, la misma para todos: un
  PNG por partido no cabe en 10 ms de CPU), hecha con Playwright desde un HTML con
  Saira y Figtree. Un partido que no existe da la tarjeta de siempre (la de
  `index.html`, que lleva la dirección de workers.dev escrita: si la web cambia
  de dominio, cambiarla ahí), con `X-Robots-Tag: noindex`. La web, al ver
  `/partido/123`, abre ese partido en cuanto tiene partidos (con la web vacía o un
  error, espera a la siguiente vez) y deja la dirección en `/#/dia/...`
  (`abrirEnlazado`); si ya empezó, lo dice y va a `#/`. En Render, `/partido/123` sirve la web sin tarjeta.
- **Favoritos:** en el detalle, "Seguir" con una estrella bajo cada equipo. Se
  guardan en el navegador (`pronosticos.favoritos`, los nombres completos, hasta
  60), sin cuenta. Sus partidos salen en `#/favoritos` ("Mis equipos", en el
  tablero de Ligas y en la tira de ligas del móvil), en la vista de un día en un
  grupo "Mis equipos" al principio (sin repetirse en su liga), en "Toda la
  semana" los primeros de su día, primero en Próximos y con una estrella junto al
  nombre. La estrella va en blanco: el oro es la probabilidad. Sin cuenta viven solo
  en ese navegador; con cuenta, también en la web (ver "Cuentas"). Con la web abierta
  en dos pestañas, cada una toma al momento las estrellas de la otra (evento
  `storage`), para no borrarlas al guardar las suyas. Y pueden avisar antes de cada
  partido (ver "Avisos de Mis equipos") y salir en el calendario de cada uno (ver
  "Calendario de Mis equipos").

## Página de cada equipo (oct 2026)

Cada equipo tiene su página, `#/equipo/86` (el id de football-data). Se llega desde su
nombre en el detalle de un partido y en la tabla de su liga, y se comparte con
`/equipo/86`, que lleva su tarjeta (título "Real Madrid: próximos partidos y
pronóstico", su liga, su puesto y su próximo partido con el 1X2) y entra en el sitemap
(todos los equipos de las tablas): es lo que Google puede encontrar por el nombre de un
equipo. Para enlazarla, cada ficha lleva `local_id` y `visita_id` (`fichaBase` y
`_ficha_base`, en los dos lados: `/api/estado` sigue igual en Flask y en el Worker). Las
predicciones de antes se ponen al día solas: la base cambia y la ficha se rehace sin
recalcular, con la siguiente descarga de su calendario.

- **Arriba, su ficha:** escudo, liga, puesto, puntos y su balance, su forma ("Últimos de
  liga": los 5 últimos, G/E/P con el marcador; en tinta, no en colores de estado), Seguir
  y Compartir. La pestaña del navegador lleva el mismo título que su tarjeta. Debajo, "En la tabla": cuántas temporadas simuladas acaba en cada zona de
  su liga y sus puntos medios, con la simulación de la tabla (`simularPorTandas`, la
  misma semilla: los mismos números que en `#/liga/PD/tabla`), y "Cómo juega": cuánto
  marca y cuánto encaja frente a un equipo medio de su liga contra los mismos rivales
  (sus fuerzas del modelo, `fuerzaEquipo`, en %) y su puesto en las dos cosas.
- **Luego, sus próximos partidos** de la ventana, por su nombre (como Mis equipos), con
  las filas de siempre: se abren ahí mismo. Su cabecera no se queda fija (`.grupo.quieto`): se
  quedaba encima de "Lo que dijo la web". La página va sin la cabecera de columnas de la tabla.
- **Al final, lo que dijo la web** de sus últimos 6 partidos con resultado (de todas las
  competiciones; solo lo publicado antes de empezar, `contado`), con la fila del tablero
  Resultados (`htmlFilaResultado`): la casilla es lo que le dio a lo que pasó.
- **`/api/equipo/86`** (`worker/equipos.js`) se monta en cada petición, sin pedir nada a
  la API: la tabla de su liga (la que la contiene, buscada con `json_each` en los
  documentos `tabla:*`), sus fuerzas (`fuerzas`), lo jugado de esta temporada
  (`partidos_liga` `PD:actual`) y sus predicciones con resultado, por su nombre, con los
  dos índices. Menos de 1 ms de CPU y unas pocas filas leídas, con ETag y 304. Uno que no
  existe da 404. Un equipo que no está en ninguna tabla (de la Champions, de una liga
  fuera del plan) sale con su nombre del calendario y sin tabla ni fuerza.
- **Lo que no sabe:** la forma es solo de liga y de esta temporada (en las primeras
  jornadas, menos de 5); el puesto de su ataque y su defensa es entre los equipos de la
  tabla de hoy. En Render no hay tabla, fuerza ni registro: la página enseña solo sus
  partidos.

## Cara a cara y forma (dic 2026)

Dos bloques más en el detalle de cada partido, después de los mercados y antes de "Cómo se
calculó": **Forma en casa / fuera** (los 5 últimos partidos de liga del local en casa y de la
visita fuera, G/E/P con el marcador, con `htmlFormaEquipo`) y **Cara a cara** (los 6 últimos
enfrentamientos de liga entre los dos, en cualquier campo, con la fecha, quién jugó de local y
el marcador, y el resumen G-E-P del local de hoy).

- **`/api/previa/123`** (`worker/previa.js`) se monta en cada petición con lo que ya hay en D1,
  sin pedir nada a la API: el partido (`partidos`), las listas compactas de su liga de las tres
  temporadas del modelo (`partidos_liga` `PD:previa2`, `PD:previa` y `PD:actual`, solo las de
  `FORMATO_LISTAS`) y la tabla de esa liga (`tabla:PD`) para los nombres de los rivales. Unos
  30 KB de JSON, menos de 1 ms de CPU, con ETag y 304. Un partido que no está en la ventana da
  404. **No va en `/api/estado`** (ya pesa ~100 KB): la web lo pide solo al abrir el detalle,
  como mucho una vez cada 10 minutos por partido (`previas` y `cargarPrevia` en `app.js`).
- **En la Champions** la liga de cada equipo sale de las tablas (como en `equipos.js`): la forma
  de cada uno es la de su liga, y cara a cara solo si los dos son de la misma. Un equipo que no
  está en ninguna tabla se queda sin forma. Un bloque sin datos no se pinta.
- **Lo que no sabe:** solo partidos de liga, y solo los de las tres temporadas que guarda D1
  (sin la de antes de la anterior si la API no la da). Un rival que ya no está en la tabla de hoy
  (un descendido) sale sin nombre ("su rival").
- Lo prueban `pruebas/previa.py` (recalcula todo leyendo las listas de la D1 local) e
  `interfaz.mjs` (los bloques salen si hay datos y no si no). En Render, `no_disponible` y la web
  no enseña los bloques.

## Historial de aciertos (oct 2026)

`#/resultados`: lo que dijo la web de cada partido, antes de empezar, contra lo que pasó, semana
a semana (de lunes a domingo, en hora de Lima). Antes solo se veían los 8 últimos (el tablero
Resultados); ahora todos, para quien quiera comprobar si la web acierta. Se llega desde ese
tablero ("Todos los resultados, semana a semana") y se comparte con `/resultados`.

- **Arriba, la semana:** en cuántos acertó el favorito frente a lo que esperaban sus propias
  probabilidades, en total y por tramo de confianza (claros, intermedios y reñidos, con el
  entero que enseña la web, como Últimos 7 días: `htmlCifraTramos` y `htmlFilaSem` son las
  mismas), y por liga; y los enlaces a la semana anterior y a la siguiente. Debajo, cada día con
  sus partidos, con la fila del tablero Resultados (`htmlFilaResultado`, con la hora en vez de la
  fecha): la casilla es lo que le dio a lo que pasó. Sin la cabecera de columnas de la tabla ni el
  orden Hora / Claros / Reñidos (`sinCabecera`, `sinOrden`): no van con nada de lo que enseña.
- **`/api/resultados`** (`worker/resultados.js`) da la última semana con resultados (o la anterior,
  si la última lleva menos de 10, `MIN_PARTIDOS_SEMANA`, y la anterior más: un lunes, la semana nueva
  tenía un partido y salía un "0 %" enorme que no decía nada; la nueva sigue a un clic), y
  `?semana=2026-10-26` cualquier otra (un día cualquiera lleva a su lunes); una sin resultados o
  mal escrita da 404 (`no_encontrado`, con la primera y la última que hay). Lleva los partidos
  (los campos del registro, `entradaDe`, más el id de cada equipo), lo sumado (`resumirSemana`:
  `[partidos, aciertos, esperados]` en total, por tramo y por liga; el favorito, el de la web,
  `favoritoDe`) y las semanas vecinas. Se monta en cada petición con dos consultas por el índice
  `resultados_por_fecha` (si falta, el "no such index" vuelve a pasar el `ESQUEMA`): la primera
  y la última semana (un salto del índice cada una) y los partidos de la pedida (unos 150 en una
  semana con todas las ligas). Menos de 1 ms de CPU, con ETag y 304. Solo cuenta lo publicado
  antes de empezar (`contado`), como el registro en vivo.
- **`/resultados` y `/resultados/2026-10-26`** son la web con su tarjeta ("Resultados: lo que
  dijo la web y lo que pasó", con lo sumado en la descripción) y su texto ya escrito
  (`textosResultados`): lo sumado, por tramo y por liga, cada día con sus partidos (enlazados a
  `/partido/123`) y las semanas vecinas. Entran en el sitemap y en IndexNow (ver "Buscadores").
  Una semana sin resultados da la tarjeta de siempre, con `noindex`.
- **En Render** no existe (no hay registro): `/api/resultados` responde `no_disponible` y la web
  lo dice.

## Porra contra el modelo (nov 2026)

Un juego gratis, sin dinero ni premios: con la cuenta abierta, cada uno elige 1, X o 2 en los
partidos que aún no han empezado y luego ve en cuántos acertó frente a la web en esos mismos
partidos. Lo que elige cada uno solo lo ve él; desde el 3 nov 2026 hay una clasificación, en la que
sale solo quien elige un apodo (ver más abajo).

- **En la web** (sección PORRA de `app.js`): en el detalle de cada partido por jugar, "Tu
  pronóstico", tres botones (1 con el local, X empate, 2 con el visitante; con el panel central de
  menos de 560px, uno debajo de otro: en tres columnas el 3 nov no cabía "Real Madrid" a 390px); tocar
  el elegido lo quita. Se ve en el acto y, si el servidor no lo acepta, vuelve atrás y lo dice. Sin cuenta,
  una invitación a entrar o crearla. `#/porra` ("Tu porra", también en el tablero de Ligas con la
  cuenta abierta): lo sumado ("Acertaste 7 de 12; la web, en esos mismos, 6"), los partidos por
  jugar ya elegidos ("Por jugar", las filas de siempre) y los ya jugados, con su propia cabecera ("Ya
  jugados": si no, la de "Por jugar" se quedaba pegada encima) y la fila del tablero Resultados
  (`htmlFilaResultado`, con lo que eligió y lo que dijo la web, cada cosa en su línea: en una sola
  se cortaba en el móvil; y si los dos nombres no caben, el visitante baja a otra línea, en esa fila
  en todas partes: "Sassu… 2–4 Fiorent…" no decía quién jugó). Lo elegido se marca en la fila de cada partido, en todas las vistas, con
  un recuadro blanco en su casilla (`.c-p.mia`; el blanco marca lo elegido), y su etiqueta lo dice.
  Se pide al entrar y cada 10 minutos con la vista abierta.
- **En el Worker** (`worker/porra.js`, rutas en `cuentas.js`): `GET /api/cuenta/porra` da lo
  elegido en los partidos por jugar, lo sumado y los 30 últimos jugados; `POST` con `{id, signo}`
  (null lo quita) guarda o cambia una fila de la tabla `porra` (cuenta, partido, signo, cuándo).
  Solo se puede elegir en un partido que aún está en la ventana, no ha empezado y tiene el
  pronóstico de la web publicado (si no, no hay con qué comparar); cada elección cuenta en el
  tope de escrituras de las cuentas (`MAX_ESCRITURAS_CUENTAS_DIA`). La web juega con su favorito
  (`favoritoDe`: el mayor, y si empatan, el primero), y solo cuentan los partidos con el
  pronóstico publicado antes de empezar (`resultados.contado`), los del registro en vivo. Lo
  sumado se cuenta al pedirlo, con lo que ya hay en `resultados`: cero peticiones a la API y
  nada en el cron.
- **Datos:** la descarga de "Mi cuenta" lleva lo elegido (`porra`) y borrar la cuenta lo borra.
  La política de privacidad lo dice. En el panel de visitas, cuántas cuentas juegan y cuántos
  partidos se eligieron en la semana.
- **La clasificación** (nov 2026, `#/porra`, también sin cuenta): quien quiere sale con un **apodo**
  (tabla `apodos`: cuenta, el apodo como lo escribió, su clave y desde cuándo; `POST /api/cuenta/apodo`
  con `{apodo}`, null lo quita). El apodo no es el usuario: el usuario sirve para entrar y no se enseña
  a nadie (enseñarlo dejaría a cualquiera bloquear esa cuenta probando contraseñas), así que uno igual
  a su usuario no vale. De 3 a 20 letras (con tildes y ñ), números, espacios, punto o guion; su clave
  (sin tildes, mayúsculas ni signos, `claveApodo`) no se repite entre cuentas (índice único
  `apodos_por_clave`; repetido da 409) y no puede llevar unos pocos insultos ni hacerse pasar por la web
  (`PROHIBIDOS`, en `porra.js`). Para quitar uno a mano: `DELETE FROM apodos WHERE clave = '...'` en D1.
  `GET /api/porra/clasificacion?periodo=semana|pasada|siempre` (pública, con ETag) cuenta en D1, con una
  consulta, los partidos terminados de cada uno con apodo (solo `contado`) en el periodo: jugados, sus
  aciertos y los de la web en esos mismos (su favorito, en SQL como `favoritoDe`; `porra.py` comprueba que
  coincide con lo sumado de Tu porra), por aciertos y, con los mismos, menos partidos jugados (comparten
  puesto si empatan en las dos cosas). Los 100 primeros. Las semanas, de lunes a domingo en hora de Lima.
  Contarla lee todas las elecciones del periodo, así que se guarda en el documento
  `clasificacion:<periodo>` `MINUTOS_CLASIFICACION` (10) minutos: pedirla es leer una fila. Poner,
  cambiar o quitar un apodo la tira, para verse al momento. La web la pide al abrir `#/porra` y cada 10
  minutos con la vista abierta; marca la fila propia ("(tú)"), con el apodo entero (en dos líneas si
  hace falta) y, debajo, el formulario del apodo (uno que no se acepta, repetido por ejemplo, se queda en el
  campo con el error, para corregirlo). Un lunes,
  "Esta semana" aún no tiene nada: si nadie eligió periodo, sale la "Semana pasada". Sin cuenta, `#/porra` ("La
  porra") enseña la invitación y la clasificación, y el detalle de cada partido enlaza con ella. La
  descarga de datos lleva el apodo y borrar la cuenta lo borra; la política de privacidad dice que el
  apodo y los aciertos los ve cualquiera. En el panel de visitas, cuántos salen. En Render,
  `/api/porra/clasificacion` responde `no_disponible`.
- **Que se sepa que existe** (4 nov 2026: una sola cuenta jugaba y nadie salía en la clasificación;
  sin cuenta, la porra solo aparecía en el detalle de un partido). En el tablero de Ligas, "La porra"
  ("Juega contra la web") también sin cuenta (con ella, "Tu porra", como antes), y en la tira de ligas
  del móvil, después de Mis equipos (`filaPorra`, `chipPorra`). En Panorama, después de Los más claros,
  el tablero **La porra** (`htmlTableroPorra`): qué es, lo suyo con la cuenta abierta, los tres
  primeros de la clasificación (esta semana; sin nadie, la pasada, y si no, desde siempre: la misma
  tabla de `#/porra`, `htmlTablaClasif`) y el enlace a `#/porra`. Lo pide al pintar Panorama, como
  mucho una vez cada 10 minutos por periodo, con ETag (en el servidor, leer una fila). **Compartir**
  en Tu porra y en la invitación sin cuenta (`compartirPorra`): "En la porra contra la web acerté 7 de
  12; la web, 6. ¿Le ganas?" (o la invitación, sin partidos terminados) y el enlace a **`/porra`**,
  la web con su tarjeta ("La porra: juega contra la web") y su texto ya escrito (`paginaPorra` y
  `textosPorra` en `porra.js`): qué es y la clasificación, los 10 primeros de la primera que tenga a
  alguien, con los apodos escapados; en el sitemap. En las visitas, las llegadas por `/porra` van con
  las demás (`enlace`, `porra`) y las veces que se pulsa su Compartir, aparte (`compartir_porra`).

## Avisos de Mis equipos (oct 2026)

Un aviso del sistema (Web Push) 2 h antes de cada partido de los equipos con estrella,
con el pronóstico ("Hoy a las 14:00 (hora de Lima) · LaLiga. Real Madrid 48 % · empate
26 % · Barcelona 26 %."), y otro cuando termina, con el resultado y si acertó el
favorito ("Final: Real Madrid 2-1 Barcelona"). Si el de antes cae de madrugada en Lima
(de 23:00 a 6:59), llega a las 22:00 de la noche anterior. Gratis, sin cuenta y sin
correo; en el iPhone, solo con la web instalada (Safari no los deja de otra forma).

- **En la web** (sección AVISOS de `app.js`): una tarjeta arriba de Mis equipos
  ("Activar avisos" / "Quitar los avisos", o por qué no se puede: bloqueados,
  iPhone sin instalar, navegador sin avisos) y una invitación en el detalle de un
  partido de un equipo que sigues ("Ahora no" la quita para siempre). Al activarlos,
  el navegador pide permiso y se suscribe con la clave pública VAPID del servidor
  (`GET /api/avisos`, guardada un día en `pronosticos.avisos_clave` para que el
  permiso se pida en el mismo clic: Safari lo exige), y manda la suscripción y la
  lista de equipos a `/api/avisos/alta`. Cada vez que cambian las estrellas (y una
  vez por semana, para que el servidor sepa que sigue viva) la vuelve a mandar; si
  la suscripción se perdió o la clave del servidor cambió, se rehace sola.
  `/api/avisos/baja` la borra (pide la clave `auth` de la suscripción, que solo
  conocen el navegador y el Worker). `pronosticos.avisos` guarda lo último mandado;
  sin él, están apagados. Solo en Cloudflare: en Render, `/api/avisos` responde
  `disponible: false` y la web no los ofrece.
- **El service worker** (`sw.js`) enseña cada aviso (con `icono-192.png` y la
  insignia monocroma `insignia-96.png` para la barra de Android) y, al tocarlo, abre
  la web en ese partido (`/partido/123`), en la pestaña que ya estuviera abierta si
  la hay. Solo abre direcciones de esta web. Los dos avisos de un partido llevan la
  misma etiqueta: el del resultado sustituye al de antes.
- **En el Worker** (`avisos.js`): la tarea `avisos` del cron, con prioridad sobre la
  validación y las tablas (no sobre la actualización), cuando lo dice
  `avisos_resumen` (`proximo`: cuándo volver a mirar; `cola`: cuántos faltan). Mira
  las predicciones de las próximas horas y los resultados de las últimas 24 h de los
  equipos seguidos, pone en `envios` los avisos que ya tocan (una sola vez por
  partido y tipo: `avisos`) y manda hasta `MAX_ENVIOS_PASADA` (8) por minuto, los
  partidos más cercanos primero. Un resultado no llega antes de 2 h 35 después de
  empezar (`registro.js` lo apunta con 2 h 30 de margen), así que desde entonces se
  mira cada 10 minutos; si no, cada media hora. Un alta pide mirar en el minuto
  siguiente. Sin suscripciones, la tarea no corre nunca.
- **Cómo se manda** (`push.js`, sin dependencias, con WebCrypto): el mensaje se
  cifra para las claves del navegador (RFC 8291, `aes128gcm`; `pruebas/push.mjs`
  reproduce byte a byte el ejemplo del apéndice A) y la petición va firmada con
  VAPID (un JWT ES256 de 12 h, con la dirección de la web de contacto: `URL_WEB`).
  Cifrar y firmar cuesta ~0,3 ms de CPU por aviso. 201 es que llegó; 404 o 410, que
  el navegador ya quitó la suscripción (se borra, con su cola); un fallo de red, 429
  o 5xx se reintenta en el minuto siguiente, hasta 3 veces; lo demás se descarta y
  va al log. El de antes vale hasta que empieza el partido (`TTL`); el del
  resultado, un día. Un aviso que se queda sin tiempo en la cola no se manda.
- **El par VAPID lo crea el Worker** la primera vez que alguien pide
  `/api/avisos`, y vive en D1 (documento `vapid`, con la privada en JWK): no hay
  ningún secreto que poner en el panel. Quien lea la base (solo el dueño de la
  cuenta) podría mandar avisos a los suscritos. Para cambiarlo, borrar `vapid`: las
  suscripciones de antes dejan de valer y cada navegador se vuelve a suscribir solo
  al abrir la web.
- **Solo a los servicios de los navegadores:** la dirección de una suscripción
  tiene que ser de Google (`fcm.googleapis.com`), Mozilla, Apple (`web.push.apple.com`)
  o Microsoft (`*.notify.windows.com`) (`endpointValido`); si no, cualquiera podría
  hacer que el Worker mandara peticiones a la web que quisiera. Y la clave del
  navegador tiene que ser un punto de la curva P-256. En las pruebas, `PUSH_PRUEBA`
  deja además el servicio de mentira de `api_falsa.py`.
- **Topes** (contados en `visitas`): `MAX_SUSCRIPCIONES` (2.000 en total),
  `MAX_SUSCRIPCIONES_DIA` (300 nuevas al día) y `MAX_ESCRITURAS_AVISOS_DIA` (5.000
  filas al día por las altas). Una suscripción que no se renueva en 180 días se
  borra. Cada minuto caben 8 avisos (~480 por hora): para cientos de suscritos con el
  mismo equipo sobra; si se llegara a miles, subir `MAX_ENVIOS_PASADA` midiendo la CPU.
  Leer quién sigue a quién recorre todas las suscripciones en cada pasada de avisos
  (unas pocas por hora): con 2.000, unas 300.000 filas leídas al día de los 5 millones.
- **Qué se guarda** (`suscripciones`): la dirección del servicio, las dos claves del
  navegador y los nombres de los equipos, con cuándo se creó y se renovó. Nada de
  quién es (lo dice la política de privacidad).
- **En el panel de visitas**, el tablero "Avisos de Mis equipos": suscripciones
  (y cuántas siguen a algún equipo), altas de la semana, avisos mandados antes del
  partido y con el resultado, los que el servicio no aceptó, los que llegaron tarde y
  las suscripciones borradas por 404/410 (`push` y `suscripciones` en `visitas`).

## Calendario de Mis equipos (oct 2026)

Los partidos de los equipos con estrella en el calendario de cada uno (Google Calendar, el
iPhone, Outlook), con su pronóstico, que se pone al día solo. Sin cuenta: una tarjeta en
Mis equipos ("Añadir a mi calendario") pide al Worker un calendario con la lista de
equipos de ese navegador (`POST /api/calendario`), que da una clave al azar (128 bits,
base32); la dirección es `/calendario/<clave>.ics`, y la tarjeta la ofrece para Google
Calendar (`calendar.google.com/calendar/render?cid=webcal://...`), para el iPhone, el Mac
u Outlook (`webcal://...`) y para copiarla. Cada vez que cambian las estrellas (y al abrir
la web, si cambiaron en otra pestaña o con la cuenta) la lista nueva va con la misma clave
(`calendarioAlDia` en `app.js`; `pronosticos.calendario` guarda la clave y lo último
mandado): el calendario suscrito la sigue solo. La clave es el único secreto; quien la
tenga ve y cambia esa lista de equipos, nada más.

- **Qué lleva** (`worker/calendario.js`): un evento de 2 h por partido de esos equipos
  (los de la ventana, con predicción o sin ella, y los de los últimos 7 días), en UTC (cada
  calendario lo pasa a su hora), "libre" (`TRANSP:TRANSPARENT`, no ocupa la agenda). Antes
  de terminar: "Real Madrid – Barcelona" y el pronóstico con los enteros de la web y más de
  2.5; con resultado: "Real Madrid 2-1 Barcelona" y lo que dijo la web, el texto de los
  avisos (`mensajeAviso`). Siempre con el enlace a `/partido/123`. `UID` por partido: un
  partido que cambia de hora se mueve, no se duplica. Pide volver a leerlo cada 6 h
  (`REFRESH-INTERVAL`; Google lo lee cuando quiere, a veces cada 12-24 h).
- **Formato:** iCalendar (RFC 5545) a mano, sin dependencias: texto escapado, líneas de 75
  octetos como mucho sin partir un carácter de UTF-8, CRLF. Lo comprueba `ics.py`.
- **Coste:** leerlo es una consulta (por el nombre de cada equipo, con los índices de las
  predicciones de "Página de cada equipo") y como mucho una escritura al día (`visto`). Un
  alta o un cambio de equipos, una fila.
- **Topes** (contados en `visitas`): `MAX_CALENDARIOS` (5.000 en total),
  `MAX_CALENDARIOS_DIA` (300 nuevos al día) y `MAX_ESCRITURAS_CALENDARIOS_DIA` (3.000 filas
  al día por altas y cambios). Uno que ningún calendario pide en 120 días se borra (en la
  limpieza del día del cron, `limpieza.js`, y al crear otro); si la web lo vuelve a mandar
  con su clave, se crea de nuevo con la misma, y
  la dirección que la persona tenía suscrita sigue valiendo.
- **Qué se guarda** (`calendarios`): la clave, los nombres de los equipos y cuándo se creó
  y se pidió por última vez. Nada de quién es (lo dice la política de privacidad).
- **Quitarlo:** "Quitar el calendario" en la tarjeta (`{clave, borrar: true}`) lo borra en el
  acto, sin mirar topes: su dirección da 404. Crear uno nuevo (sin clave) pasa por el freno
  por IP (ver "Cuentas").
- `robots.txt` deja fuera `/calendario/` y `/api/calendario`. En el panel de visitas, el
  tablero "Calendario de Mis equipos": guardados, nuevos de la semana y pedidos en la
  última semana. Solo en Cloudflare: en Render la tarjeta no sale y `/api/calendario` da 404.

## Cuentas (oct 2026)

Para que los equipos que sigues se vean en todos tus aparatos y no se pierdan al
borrar los datos del navegador. **Usuario y contraseña, y un correo si la persona
quiere** (para entrar con él; aún sin verificar). La primera versión (23 oct) entraba
con un código de acceso; desde el 24 oct el código ya no sirve para entrar y cada
cuenta tiene un **ID** ("K7P4-QX2M", `idPublico`: los 40 primeros bits de su id en
letras de Crockford) que solo sirve para identificarla. **Todo en Cloudflare y gratis:**
es lo que pidió el dueño del proyecto; lo que cueste dinero (mandar correos) espera.

- **Cómo se entra:** "Entrar" en la cabecera (en el móvil, el icono de la persona;
  con la sesión abierta, "Mi cuenta" y la cabeza rellena) abre una ventana
  (`<dialog>`, sección CUENTA de `app.js`) con sus formularios: crear (usuario,
  correo opcional, contraseña y repetirla, y el recuadro de Turnstile), entrar
  ("Usuario o correo": si lleva `@` es un correo), cambiar o quitar el correo y
  cambiar la contraseña. Al crear la cuenta o entrar, los equipos de ese navegador
  pasan a la cuenta. El usuario: de 3 a 24
  letras sin tildes, números, punto, guion o guion bajo, empezando por letra o
  número, sin distinguir mayúsculas (`normalizarUsuario`, igual en los dos lados).
  La contraseña: 8 caracteres o más, distinta del usuario y fuera de una lista corta
  de las más comunes (eso lo mira el navegador: el servidor nunca la ve). Los
  campos llevan su `autocomplete` (`username`, `new-password`, `current-password`)
  para que el gestor de contraseñas del navegador las guarde. Un error sale junto
  al formulario y lo escrito se queda. La primera estrella sin cuenta avisa (una
  vez) de que se guarda solo en ese navegador.
- **La contraseña no sale del navegador tal cual:** `claveDe` la pasa por
  PBKDF2-SHA256 con 600.000 vueltas (`ITERACIONES`) y el usuario como sal, y manda
  el resultado (64 caracteres hexadecimales). El Worker guarda el SHA-256 de eso
  con una sal al azar (`usuarios`: `sal`, `hash`) y lo compara en tiempo constante.
  Así el trabajo lento lo hace el navegador (menos de un segundo en Chromium,
  petición incluida): un hash de contraseñas en el Worker no cabe en sus 10 ms de
  CPU. Quien leyera la base tendría que pasar cada intento por las 600.000 vueltas.
  **Si cambia `ITERACIONES` o la sal (`"pronosticos-bot/" + usuario`), todas las
  contraseñas guardadas dejan de valer.** Usuario que no existe y contraseña mal
  dan el mismo error. La contraseña actual mal al cambiarla responde 403, no 401
  (401 es "sin sesión" y la web saldría de la cuenta).
- **El bloqueo:** diez intentos seguidos sin acertar bloquean ese usuario 15
  minutos (`MAX_FALLOS`, `BLOQUEO_MS`); acertar pone la cuenta a cero. Cada intento
  se apunta **antes** de mirar la contraseña (`intento`, un `UPDATE ... RETURNING`
  que solo pasa si el usuario no está bloqueado): D1 los apunta de uno en uno, así
  que aunque lleguen 30 a la vez solo se comparan 10 (lo prueba `cuentas.py`). Si
  se apuntaran después, todos los que llegan a la vez leerían "0 fallos" y se
  compararían. Cambiar la contraseña con la actual cuenta igual: una sesión robada
  no sirve para probar contraseñas. Quien ya estaba dentro sigue dentro; lo que
  queda bloqueado es entrar desde otro aparato. **Límite aceptado:** quien sepa un
  usuario puede tenerlo bloqueado probando contraseñas cada 15 minutos (sin email
  no hay otra forma de demostrar quién es); su dueño sigue dentro donde ya tenía la
  sesión.
- **El correo** (`correos`, `/api/cuenta/correo`): opcional, en minúsculas, sin
  tildes ni ñ (`normalizarCorreo`, igual en los dos lados), uno por cuenta y el mismo
  no puede estar en dos. Para entrar con él sin preguntarle antes al servidor cuál es
  su usuario (eso diría a cualquiera el usuario de un correo), el navegador manda la
  contraseña pasada por PBKDF2 dos veces, con el usuario y con el correo de sal
  (`clave_correo`), y el Worker guarda las dos, cada una con su sal. Un usuario no
  lleva `@`, así que las dos sales no coinciden nunca. Por eso cambiar la contraseña
  manda también la nueva con el correo (`nueva_correo`), y poner o cambiar el correo
  pide la contraseña (cuenta como intento, como cambiar la contraseña). Los fallos con
  el correo van al bloqueo de su cuenta. Las cuentas de la primera versión, sin
  usuario, no pueden poner correo hasta tener usuario.
- **Sin verificar y sin recuperación:** mandar correos a cualquier dirección desde
  Cloudflare (Email Service) necesita el plan de pago de Workers (US$5 al mes) y un
  dominio propio; en el plan gratis solo se puede mandar a direcciones verificadas de
  la propia cuenta de Cloudflare. Así que hoy el correo no se verifica (`verificado`
  = 0) y una contraseña olvidada no se recupera: solo se puede cambiar desde un
  aparato donde ya se haya entrado. Lo dicen los formularios. Mientras tanto,
  alguien podría poner un correo que no es suyo y quien sí lo es no podría usarlo:
  cuando se verifique, que uno verificado pueda quitárselo a uno sin verificar.
- **Turnstile** (Cloudflare, gratis, contra los bots): "Crear cuenta" lleva su
  recuadro (casi siempre pasa solo) y el Worker comprueba la ficha con siteverify
  (`turnstileValido`: que sea buena, de esta web y para `crear`; cada ficha vale una
  vez, y tras cada intento la web pide otra). Solo funciona con las dos claves:
  `TURNSTILE_SITEKEY` y `TURNSTILE_SECRET`, las dos en el panel como tipo Secret (la
  del sitio es pública y la web la recibe en `GET /api/cuenta`, pero como Secret el
  despliegue no la borra: `wrangler deploy` quita las variables de texto que no
  están en `wrangler.jsonc`). Sin ellas, crear no lo pide. Se crean en Cloudflare →
  Turnstile → Add widget, con el dominio `pronosticos-bot.alvarocornejo2010.workers.dev`
  y modo Managed. El script se carga solo al abrir "Crear cuenta" (la CSP deja
  `script-src` y `frame-src` de `challenges.cloudflare.com` en los dos sitios). La IP
  va a Cloudflare con la ficha, como pide siteverify; aquí no se guarda. Entrar no lo
  lleva: lo frenan el bloqueo y el tope de intentos. La web va con `Referrer-Policy:
  no-referrer`; si con la clave de verdad Turnstile diera el error 110200 ("dominio no
  autorizado") con el dominio bien puesto, probar con `strict-origin`.
- **La sesión** es una cookie `sesion` (HttpOnly, Secure, SameSite=Lax; 180 días
  que se renuevan al usarla) con un token al azar; en D1 solo va su SHA-256.
  Cambiar la contraseña cierra las sesiones de los demás aparatos. Cada cuenta
  guarda sus 20 sesiones más recientes. Una de 180 días sin usarse se borra al intentar
  usarla y, si nadie lo intenta, en la limpieza del día (`limpieza.js`): una vez al día,
  en un minuto libre del cron (sin la API ni el candado), dos `DELETE`, uno para las
  sesiones y otro para los calendarios de 120 días; lo que hizo queda en el documento
  `limpieza`, y un fallo se reintenta al día siguiente. Las rutas que escriben exigen JSON y venir
  de la propia web (`mismoSitio`, la misma comprobación que `/api/contar`), y cada
  una va por su nombre: una que no existe da 404. El botón sale con `plataforma:
  "cloudflare"` en `/api/estado`, y `/api/cuenta` solo se pide si ese navegador
  entró (`pronosticos.sesion` en `localStorage`, que además avisa a las otras
  pestañas): sin cuenta no cuesta ni una petición.
- **Las cuentas de la primera versión** (con código y sin usuario): "Mi cuenta" les
  pide usuario y contraseña (`/api/cuenta/usuario`); al ponerlos, el código se
  borra. Mientras no los tengan, solo se entra desde los aparatos donde ya tenían
  la sesión abierta.
- **Los equipos:** con la sesión abierta, los de la cuenta son los del navegador
  (al cargar la página, la cuenta manda) y cada estrella se guarda en los dos
  (`/api/cuenta/equipo`). Las estrellas van a la cuenta de una en una y en orden,
  por una cola guardada en el navegador (`pronosticos.cola_cuenta`): si falla la red
  o el tope, se reintentan con la siguiente estrella o al volver a abrir la web
  (antes de traer la lista de la cuenta, para no perderlas). Al crear la cuenta o
  entrar, los que ya había en el navegador se suman; al salir o borrar la cuenta,
  los del navegador se quedan. Hasta 60, como en el navegador.
- **Todo lo hace la persona sola**, en "Mi cuenta": cambiar la contraseña,
  descargar sus datos (`/api/cuenta/datos`: un JSON con todo lo guardado (también lo elegido en la porra y el apodo), sin la
  contraseña ni los tokens), cerrar sesión en este aparato o en todos, y **borrar
  la cuenta** (con confirmación en la misma ventana): se borran en el acto la cuenta,
  su usuario (que queda libre), sesiones y equipos. D1 guarda copias de los
  últimos 7 días (Time Travel del plan gratis): lo dice la política de privacidad.
  Mientras va una petición, la ventana no se cierra.
- **Qué se guarda** (`worker/cuentas.js`): `cuentas` (id al azar, creada, última
  vez), `usuarios` (usuario, cuenta, sal, hash, fallos seguidos, bloqueo),
  `correos` (correo, cuenta, sal, hash, verificado, desde cuándo), `sesiones`
  (SHA-256 del token, creada, última vez), `favoritos` (cuenta, equipo, desde
  cuándo) y `accesos` (los códigos de la primera versión; queda para una passkey o
  Google). Nada de nombre ni IP. Las tablas se crean solas la primera vez que hacen
  falta (probado sobre una base sin `usuarios` y otra sin `correos`, como la de
  producción el 24 oct). Con correos guardados hacía falta la política de privacidad:
  ver "Privacidad".
- **Topes del día** (de Lima), contados en `visitas`: `MAX_CUENTAS_DIA` (300)
  cuentas nuevas (tipo `cuentas`; cuentan las creadas, no las que quedan, así que
  crear y borrar en bucle no lo esquiva), `MAX_ESCRITURAS_CUENTAS_DIA` (10.000,
  el 10 % de las escrituras de D1) filas escritas por las cuentas (tipo
  `escrituras_cuentas`, dos por sentencia, por lo alto: sin él, una sola cuenta
  poniendo y quitando estrellas en bucle podría gastar las 100.000 del día y dejar
  al cron sin guardar predicciones) y `MAX_INTENTOS_DIA` (3.000, unas dos
  escrituras cada uno) intentos de entrar o de cambiar la contraseña (tipo
  `intentos`). Los intentos van aparte para que probar contraseñas en bucle no
  gaste lo de las estrellas: al llegar al tope nadie puede entrar hasta el día
  siguiente, pero quien ya tiene la sesión abierta sigue guardando sus equipos.
  Borrar la cuenta no mira ningún tope: tiene que funcionar siempre. El panel de
  visitas tiene un tablero "Cuentas" (en total, creadas esta semana contando las
  borradas, activas, con equipos, con usuario, con correo e intentos de entrar de la semana:
  muchos más intentos que entradas es alguien probando contraseñas).
- **El freno por IP** (oct 2026, `frenado` en `cuentas.js`): el binding `FRENO` de
  `wrangler.jsonc` (Rate Limiting de Workers) deja como mucho 5 por minuto desde una misma
  IP entre entrar, crear la cuenta y cambiar la contraseña, el correo o el usuario (y,
  aparte, 5 calendarios nuevos por minuto); el sexto da 429 ("espera un minuto") antes de
  tocar D1, así que no cuenta como intento ni para el bloqueo del usuario. Antes, un solo
  atacante gastaba en unos minutos los 3.000 intentos del día y nadie más podía entrar;
  ahora le harían falta 10 horas o muchas IP. No cuesta escrituras ni dinero: la IP es la
  clave del contador, que Cloudflare guarda un minuto en cada uno de sus sitios (cuenta
  aproximado, por sitio). Sin el binding (o si falla) no frena: los topes del día siguen.
  El plan gratis lo acepta: el despliegue del 26 oct 2026 salió con el binding y el cron
  siguió igual (que frene de verdad en producción no se ha probado desde fuera: seis
  entradas con la contraseña mal en un minuto, y la sexta tendría que decir "espera un
  minuto"). En `wrangler dev` funciona igual, y la IP es la cabecera
  `CF-Connecting-IP` que mande el cliente: `cuentas.py` e `ics.py` mandan una distinta en
  cada petición (como gente distinta) y prueban el freno con una repetida.
- **Solo en Cloudflare:** en Render, `/api/cuenta` responde `disponible: false` y
  el botón no sale.
- **Para crecer:** verificar el correo y recuperar la contraseña con él (cuando se
  pague el plan de Workers y haya dominio), entrar con passkey o con Google (otro tipo
  en `accesos` de la misma cuenta). Lo que falta antes de anunciarlo a lo grande, en
  "Pendiente".

## Instalable y buscadores (oct 2026)

- **Instalar como app:** `public/manifest.webmanifest` (nombre, `standalone`,
  colores de la web e iconos 192, 512 y 512 "maskable", más
  `apple-touch-icon.png` para el iPhone; todos del logo Casilla, hechos con
  Playwright) y `public/sw.js`, un service worker que de las peticiones solo toca
  las navegaciones: si no hay red, responde una página "Sin conexión" (503) en vez
  del error del navegador. También enseña los avisos de Mis equipos. No guarda nada en caché: la web va con `no-store` y los números
  cambian cada minuto. Chrome la da por instalable (`Page.getInstallabilityErrors`
  vacío). Cuando el navegador ofrece instalarla (`beforeinstallprompt`: Chrome,
  Edge, Android), sale "Instalar app" en la cabecera ("App" en el móvil, que no
  cabe; por debajo de 380px el estado se queda en su punto); en el iPhone se
  instala desde Compartir → "Añadir a pantalla de inicio". La CSP lleva
  `manifest-src 'self'` y `worker-src 'self'` en los dos sitios. En Flask, los
  archivos de `public/` que no son la página van por una lista cerrada
  (`ARCHIVOS_WEB`), y `sw.js` lleva la CSP de la web (su `connect-src 'self'` es
  lo que le deja pedir la página).
- **Buscadores:** el Worker sirve
  `/robots.txt` (sí a la web, los partidos y los datos que pinta: Google pinta la
  página pidiendo `/api/estado`, y sin él indexaría "Cargando"; no a
  `/api/contar`, `/api/visitas`, `/visitas`, `/api/avisos`, `/api/calendario`, `/calendario/`, `/actualizar` ni `/validar`) y `/sitemap.xml` con la portada, las ligas, los partidos por
  jugar y los equipos de las tablas (`buscadores.js`, dos consultas a D1). Las direcciones salen del origen de
  la petición. Solo en Cloudflare. El texto de cada página, IndexNow y Search Console, en
  "Buscadores".
- **Ligas de fiabilidad baja:** la Championship (+3.2 % de mejora sobre "no
  saber nada", 2.760 partidos de las temporadas de prueba) y el Brasileirão (+2.9 %, 657,
  de 2020 y 2026) aportan mucho menos que las demás (+8.4 a +16.9 %, ver "Validación"). La
  web lo marca:
  "fiabilidad baja" en la cabecera de su grupo (con un tooltip que lo explica; con
  la tabla de menos de 640px, solo el icono, para que quepa el nombre de la liga),
  en su fila del tablero de Ligas y en el título de su vista, y un aviso en el
  detalle de cada partido. Los números están fijos en `POCO_FIABLES` (`app.js`),
  medidos con `afinar_liga.py` en las temporadas de prueba: si se reajusta el
  modelo, actualizarlos.

## Buscadores (oct 2026)

Del 23 al 28 oct entraron 19 visitas, ninguna desde un buscador: la web no salía en ninguno
(buscada por su dirección, nada). Toda la web va detrás del `#`, que los buscadores no ven como
páginas distintas, y lo que se ve lo pinta JavaScript: Google lo ejecuta, Bing a medias y los
asistentes (ChatGPT, Perplexity...) no, así que leían una página vacía. Lo que se hizo:

- **Páginas con su texto ya escrito:** `/partido/123`, `/equipo/86` y `/liga/PD` son la web
  (`index.html`) con su tarjeta (título, descripción y `canonical`), su título de vista (`h1`)
  y su texto en `#vista`, que el Worker pega entre las marcas `og`, `h1` y `texto` de
  `index.html` (`paginaConTarjeta` en `compartir.js`). Un partido: la liga y la hora, el
  veredicto, el 1X2, la doble oportunidad, los goles esperados, más de 2.5, ambos marcan y los
  marcadores, con los enteros de la web, y si terminó, el marcador y si acertó el favorito
  (`textoPartido`). Un equipo: su puesto, su forma, cómo juega, sus próximos partidos y lo que
  dijo la web (`textoEquipo`). Una liga (`ligas.js`): sus partidos de los próximos días, su
  tabla y lo que dijo la web de sus 8 últimos (`textosLiga`, con el índice
  `resultados_por_liga`; menos de 1 ms de CPU). Todo enlaza con direcciones de verdad
  (`/equipo/86`, `/liga/PD`, `/partido/123`), que los buscadores siguen, y la portada (estática)
  trae qué es la web y un enlace a cada liga. `app.js` lo cambia por lo suyo al pintar (se ve un
  instante; la cabecera de la tabla se esconde mientras, `:has(.escrito)`) y `/liga/PD` pasa a
  `/#/liga/PD`. **Cada marca va una sola vez en `index.html`**: otra (en un comentario, por
  ejemplo) haría que el reemplazo se comiera media página; lo comprueba `paginas.mjs`. Títulos:
  "Inter – Shakhtar: pronóstico y probabilidades", "Pronósticos de La Liga: probabilidades de
  cada partido" y, en la portada, "Pronósticos de fútbol: 1 X 2 y goles" (antes, "Pronósticos" a
  secas). Las frases (`veredicto`, `lineaReparto`, `queDijo`) son las de la web y las de los
  avisos: viven en `compartir.js`, una sola vez.
- **Datos estructurados** (schema.org en JSON-LD, tanda 22, nov 2026): cada una de esas
  páginas dice además qué es, en un bloque `application/ld+json` dentro del bloque `og`
  (`datosLd`, `migas`, `partidoLd` y `equipoConLiga` en `compartir.js`; el último argumento
  de `etiquetasOg`). Un partido: `SportsEvent` con sus dos equipos (con su página y su
  escudo), su hora y su liga. Un equipo: `SportsTeam`, de su liga. Y todas (también
  `/liga/PD`, `/resultados` y `/porra`), su camino (`BreadcrumbList`: Pronósticos › La Liga ›
  Real Madrid – Barcelona), que los buscadores pueden enseñar en vez de la dirección. La
  portada, `WebSite` (escrito en `index.html`, con la dirección de workers.dev). **Lo que no
  da:** la tarjeta de evento de Google pide el estadio, y la API no lo trae; no se inventa,
  así que esa tarjeta no sale. Es un bloque de datos, no un guion: el navegador no lo
  ejecuta y la CSP (`script-src 'self'`) no lo bloquea (`interfaz.mjs` falla si Chromium
  se queja de un guion en línea). Los `<` van escapados (`\u003c`): un nombre de equipo no
  puede cerrar la etiqueta. **Nada de apodos ni de datos de cuentas ahí.**
- **El sitemap** lleva además las 10 ligas, `/resultados` y cada semana con resultados
  (`/resultados/2026-10-26`, ver "Historial de aciertos").
- **IndexNow** (`indexnow.js`): avisa a Bing de las páginas nuevas o cambiadas (y a Yandex,
  Seznam, Naver y Yep; de Bing beben DuckDuckGo, Yahoo, Ecosia y la búsqueda de ChatGPT), gratis y
  sin cuenta. Google no lo usa. La clave es `INDEXNOW_CLAVE` (`config.js`), pública a propósito,
  en `public/<clave>.txt`: con ella los buscadores comprueban que las direcciones son de esta
  web (si se cambia, cambiar el archivo). Es la tarea del cron `indexnow`, la menos urgente
  (tras la limpieza), cada 3 h (`HORAS_INDEXNOW`) con la web `listo` y sin la API ni el candado:
  manda los partidos que entraron en la ventana con predicción (los ya mandados van en
  `enviados` del documento `indexnow`), los que terminaron desde la vez anterior
  (`resultados.liquidado` mayor que `desde`), los equipos de unos y otros, sus ligas, la
  portada y el historial (`/resultados` y la semana de cada partido terminado); la primera vez,
  además, todas las ligas, los equipos de las tablas y todas las semanas (unas 450
  direcciones). **Adónde** (tanda 21, nov 2026): a los buscadores de `INDEXNOW_DESTINOS`
  (`config.js`), en orden, lo mismo a cada uno, hasta que uno responde 200 o 202: Bing
  (`https://www.bing.com/indexnow`), Yandex, Seznam, Naver y Yep. Cada uno reparte entre los
  demás lo que recibe, así que con uno basta. El que acepta queda en `destino` del documento (y
  los que fallaron antes, en `fallidos`), y la vez siguiente se empieza por él (`ordenDestinos`),
  también tras una vez sin cambios. Cada intento espera 8 s como mucho: con los cinco sin
  responder, menos de un minuto. Por qué varios: al principio iban a `api.indexnow.org`, que el
  30 oct 2026 respondió 429 ("demasiadas peticiones") las tres veces, y luego solo a Bing, que
  respondió lo mismo siete veces seguidas hasta el 4 nov, sin que entrara ni una dirección:
  seguramente por las IP de salida de Cloudflare, que comparten muchas webs. **El 10 nov 2026
  entró por primera vez:** tras doce intentos fallidos seguidos, Bing respondió otro 429 y
  Yandex aceptó las 459 direcciones (202: recibidas, con la clave aún por comprobar); desde
  entonces se empieza por Yandex. Que de ahí lleguen a Bing y a los demás no se ve desde aquí:
  se verá en `/visitas`, si llega gente desde buscadores. Si no acepta
  ninguno, se apunta (el estado, el error y el `Retry-After` del primero que se probó, y todos
  en `fallidos`) y la vez siguiente va todo otra vez (`al_dia`), cada vez más tarde: 6, 12 y
  24 h (`fallos`, `espera_h`), o lo que pida `Retry-After`, hasta 48. Si tampoco así, queda Bing
  Webmaster Tools (importando la propiedad de Search Console). `INDEXNOW_URL` cambia adónde se
  mandan (una lista separada por comas; vacío: a ningún sitio); las pruebas lo mandan a dos
  IndexNow de mentira de `api_falsa.py`, uno que responde 429 y otro que acepta. Solo manda
  direcciones de páginas públicas, nada de quién entra.
- **Google: Search Console, lo hace el dueño (5 minutos).** En
  https://search.google.com/search-console → Añadir propiedad → "Prefijo de la URL" →
  `https://pronosticos-bot.alvarocornejo2010.workers.dev/` → método "Etiqueta HTML": copiar el
  `content="..."` de la etiqueta `google-site-verification` y pasárselo a Claude, que la pone en
  el `<head>` de `index.html` (no es un secreto: va en la página). Tras el despliegue,
  "Verificar" y, en Sitemaps, mandar `sitemap.xml`. Así Google lee las páginas antes y se ve
  con qué búsquedas llega la gente. Bing Webmaster Tools puede importar la propiedad desde Search
  Console (para IndexNow no hace falta).
- **Lo que queda:** sin dominio propio la dirección es larga y no se recuerda; un dominio (unos
  US$10 al año) se recordaría y se enlazaría mejor. Y lo que más trae gente son los enlaces desde
  otros sitios (redes, foros): el texto de cada página solo ayuda a que, cuando alguien busca, la
  encuentre.

## Privacidad (oct 2026)

`/privacidad` (`public/privacidad.html`): la política de privacidad, según la Ley 29733 del
Perú. Una página estática con el estilo de la web, sin JavaScript (la sirven los archivos
estáticos con las cabeceras de `public/_headers`; en Flask, su ruta). La enlazan la barra de
estado, el pie del tablero de Ligas (en el móvil, la pestaña Ligas), la ventana de la cuenta
y las tarjetas de los avisos y del calendario ("Qué se guarda").

- **Dice:** qué se guarda sin cuenta (las claves de `localStorage` y las visitas sumadas,
  sin IP), con cuenta, con los avisos y con el calendario; cuánto dura cada cosa (sesiones y
  avisos, 180 días sin uso; calendarios, 120; las copias de D1, 7 días; los registros de
  Cloudflare, 3); quién más interviene (Cloudflare, Turnstile, Google Fonts,
  football-data.org, football-data.co.uk desde el 5 nov 2026, que no ve nada de quien usa la
  web: los CSV los pide el servidor, y los servicios de avisos de los navegadores) y qué ve
  cada uno; que
  los datos salen del Perú (Cloudflare, EE. UU.); y cómo ejercer los derechos ARCO desde la
  web: descargar los datos, cambiar el correo, borrar la cuenta, quitar los avisos y el
  calendario. Las cuentas no son para menores de 14 años.
- **Sin contacto:** el dueño del proyecto eligió no poner ni nombre ni correo (oct 2026);
  la página dice que todo se hace desde la web y que se puede reclamar ante la Autoridad
  Nacional de Protección de Datos Personales. Ver "Pendiente".
- **Si cambia lo que se guarda** (`cuentas.js`, `avisos.js`, `calendario.js`, `visitas.js`
  o las claves de `localStorage` de `app.js`), cambiar la página y su fecha.

## Seguridad (revisada en oct 2026)

**El repo es público.** Revisados el 16 oct 2026 el árbol y los 36 commits que
había entonces en todas las ramas (y las descripciones de las PRs): no había ni
una clave; los commits posteriores no se han revisado igual. Lo único que
parece un secreto son valores de ejemplo (`tu_token`, `*_dummy_secret`) y dos
identificadores que no dan acceso a nada sin una clave: el id de la base D1
(`wrangler.jsonc`; Cloudflare lo pone ahí a propósito) y el del servicio de
Render. Los commits de fusión hechos desde la web de GitHub llevan el email de
la cuenta; para que los siguientes no lo lleven: GitHub → Settings → Emails →
"Keep my email addresses private".

**Los secretos** y dónde viven (nunca en el repo):
- `FOOTBALL_DATA_TOKEN`: la clave de la API. Render → Environment y Cloudflare
  → Settings → Variables and Secrets (tipo Secret). Viaja en la cabecera
  `X-Auth-Token`, nunca en la URL, y no se escribe en ningún log.
- `UPDATE_SECRET` (12 caracteres o más): protege `/actualizar` y `/validar`. Se
  compara en tiempo constante (`hmac.compare_digest` en bytes en Python;
  SHA-256 + `timingSafeEqual` en el Worker). Va en la URL (`?token=`), así que
  queda en el historial del navegador y en los logs de Render y Cloudflare, que
  solo ve el dueño de la cuenta: no pegar esa URL en ningún sitio público. Si
  se filtra, se cambia en los dos paneles y listo (no hay nada más atado a él).
- `TURNSTILE_SECRET`, solo en Cloudflare (tipo Secret, con `TURNSTILE_SITEKEY`,
  que es pública: ver "Cuentas"). Si se filtra, se rota en Cloudflare →
  Turnstile y se cambia en el panel.
- La clave privada VAPID de los avisos no está en el panel: la crea el Worker y vive
  en D1 (ver "Avisos de Mis equipos").
- En local van en `.env` / `.dev.vars`, que `.gitignore` deja fuera
  (`.dev.vars.example` sí se sube: solo lleva ejemplos).

**Cabeceras** (las mismas en `app.py` y `public/_headers`; `test_paridad.py`
comprueba que coinciden): `nosniff`, `X-Frame-Options: DENY`, `no-referrer`,
`no-store`, HSTS de un año y una **CSP** que solo deja cargar el JS de la propia
web (`script-src 'self'`, nada en línea), las fuentes de Google, los escudos de
`crests.football-data.org`, el manifiesto y el service worker de la propia web
(`manifest-src 'self'`, `worker-src 'self'`) y Cloudflare Turnstile (`script-src` y
`frame-src` de `challenges.cloudflare.com`, al crear una cuenta); un escudo de otro dominio se
bloquea y la web pinta el monograma. Probado en Chromium en los dos sitios: la web pinta igual, sin
violaciones, y un `<img onerror=...>` inyectado a mano no se ejecuta. Las
respuestas JSON llevan `default-src 'none'`.

**Lo demás, revisado y bien:** todo lo que llega de la API pasa por `esc()`
antes del DOM (también los textos de error); las consultas a D1 van todas con
parámetros (`?1`), sin pegar texto; el JSON que se monta a mano en el Worker
sale siempre de `JSON.stringify`; los escudos solo pasan si son `https://`;
`REDIRIGIR_A` antepone un origen fijo, así que no sirve para redirigir a otro
sitio; un error 500 del Worker no enseña el detalle (va a los logs). Los CSV de
football-data.co.uk (modelo 6) no llegan nunca a la web: de cada fila solo se queda la
fecha, los dos nombres reducidos a letras y números (`clave_tiros`), que solo sirven para
casarlos, y números de hasta 6 cifras (`_entero`); lo demás se descarta. La petición sale
del servidor a una dirección fija (`TIROS_BASE` más la temporada y la división), sin nada
de quien usa la web. En
`wrangler.jsonc`, `preview_urls: false`: sin eso cada versión subida tendría
una URL pública propia, con la base y los secretos de producción, para siempre.

**Dependencias** (10 nov 2026, `pip-audit` y `npm audit` a cero): Flask 3.1.3 y
requests 2.33.1 (los avisos de 3.1.0 y 2.32.3 no afectaban a esta app: no usa
sesiones ni `.netrc`) y wrangler 4.153.0. La 4.146 arrastraba un `sharp` vulnerable, y
de la 4.36.0 a la 4.152.0, un `undici` vulnerable (de la 7.0.0 a la 7.30.0), que llega
por `wrangler` → `miniflare`: `npm audit` dejó de dar cero el 25 oct, y el 9 nov eran
ocho avisos (denegación de servicio, SRI, una caché que podía dar a un usuario lo de
otro, saltarse la comprobación del certificado TLS en un caso...). Solo en local
(`wrangler dev`), nada en producción. **Una wrangler nueva se sube con dos semanas de
vida, no antes:** es lo que corre Workers Builds para desplegar `main`, con las
credenciales de la cuenta de Cloudflare, y una versión recién publicada es la que más
riesgo tiene de venir rota o alterada. La 4.153.0 salió el 26 oct y se subió el 10 nov:
sin avisos en npm y con la firma del registro de npm comprobada en los 95 paquetes de
`package-lock.json` (`npm audit signatures` no pudo mirar además su procedencia, de
Sigstore: la red de la sesión no llega a su CDN). Cómo: fijarla exacta en
`package.json`, `npm install`, `npm audit` y `bash pruebas/e2e.sh`, y **mirar qué cambia
en el despliegue**: sus notas de versión (`packages/wrangler/CHANGELOG.md`, en el
repositorio cloudflare/workers-sdk de GitHub), `npx wrangler deploy --dry-run --outdir
<carpeta>` con la versión de antes y con la nueva (el `index.js` y los bindings tienen
que salir iguales) y `npx wrangler deploy --help` de las dos. De la 4.149.0 a la 4.153.0
cambian dos cosas del despliegue, las dos desde la 4.150.0. Una: wrangler sube por
defecto el mapa del código; se dejó apagado (ver "Cloudflare: cómo se despliega"), y con
eso el `index.js` que sube la 4.153.0 es el de la 4.149.0 sin su última línea, el
comentario que apuntaba al mapa. Otra: `wrangler deploy` se para sin subir nada si
encuentra una carpeta `.cloudflare/output`, la de los proyectos que compilan con `cf`;
aquí no la hay. Playwright 1.56.1 y
axe-core 4.10.2 solo sirven a las pruebas. Para repasarlo: `pip install pip-audit &&
pip-audit -r requirements.txt` y `npm audit`.

**Riesgo que queda:** las rutas públicas solo leen, pero cada petición al
Worker cuenta para las 100.000 diarias del plan gratis. Alguien que las
machacara a propósito dejaría `/api/estado` sin servicio hasta la medianoche
UTC (la web en sí, que es estática, seguiría cargando). En `workers.dev` no hay
reglas de WAF; con un dominio propio en Cloudflare sí habría una regla de
límite de peticiones gratis. Las rutas públicas que escriben en D1 son
`/api/contar`, las de las cuentas, el alta de los avisos y la del calendario, todas con
tope diario (ver "Visitas", "Cuentas", "Avisos de Mis equipos" y "Calendario de Mis equipos"). Entrar y crear una cuenta o un calendario llevan además el freno por IP
(5 por minuto, ver "Cuentas"): para dejar a todos sin poder entrar un día hacen falta
muchas IP o 10 horas desde una.

## El modelo (modelo 7, nov 2026)

**Fuerzas: un filtro de Kalman con los goles y los tiros a puerta** (`ajustar_fuerzas`,
`obtener_fuerzas_liga`). Cada equipo tiene un ataque y una defensa (1 = equipo medio de su
liga) y los goles esperados de un partido son media de la liga (en casa o fuera,
`obtener_promedio_liga`) × ataque propio × defensa del rival. El filtro recorre TODOS los
partidos de liga de la temporada de antes de la anterior (desde el modelo 7, ver más abajo),
de la anterior y lo jugado de esta, en orden, cada uno con la media de goles de su temporada,
y sigue el logaritmo de cada fuerza con su varianza (lo poco o mucho que se sabe de ella):

- la varianza crece `KALMAN_DERIVA` (5e-5) por cada día sin jugar, y `KALMAN_TEMPORADA`
  (0.01) al empezar cada temporada: la fuerza de un equipo cambia con el tiempo;
- de cada partido se observa, de cada lado, **la mitad de sus goles y la mitad de lo que
  valen sus tiros a puerta** (`PESO_TIROS` = 0.5: sus tiros a puerta por los goles que da
  cada uno en esa liga la temporada anterior, en casa y fuera). Los tiros a puerta tienen
  mucho menos azar que los goles. Un partido sin tiros cuenta solo con sus goles;
- ataque y defensa se corrigen con lo observado menos lo esperado, cada uno en proporción
  a su varianza (un paso de Newton de la verosimilitud de Poisson, con la varianza de las
  dos fuerzas que intervienen: la del ataque de uno y la de la defensa del otro), y su
  varianza baja;
- un equipo de las temporadas pasadas parte de 1 con varianza `KALMAN_INICIO` (0.08); uno
  que no estaba la anterior (ni la de antes), de `prior_recien_llegado` (ver "Recién
  llegados") con `KALMAN_NUEVO` (0.06), que sabe más: el prior de un ascendido acierta
  bastante;
- al final, cada fuerza se eleva a 1 + (`EXPONENTE_FUERZAS` − 1) × la parte de los
  partidos que traen tiros (1.2 con todos, 1 sin ninguno). Con tiros, el filtro quedaba
  corto de confianza (sus favoritos del 70-80 % ganaban el 79 %); sin ellos, no.

**La temporada de antes de la anterior** (modelo 7, `obtener_previa2_liga`, en `partidos_liga`
`PD:previa2`): una petición más por liga y otro CSV de tiros, que se bajan una vez (ya no
cambian: se vuelven a pedir cada 30 días, como la anterior). Con más historia, el filtro llega
mucho mejor al principio de cada temporada. Los goles por tiro a puerta siguen siendo los de la
anterior. Si la API no la da (el plan gratis de football-data.org solo deja las últimas
temporadas: en sept 2026, de 2023 en adelante) o trae menos de 100 partidos, se apunta el
fallo, se vuelve a pedir al día siguiente (`DIAS_REINTENTO_PREVIA2`) y el filtro empieza en la
anterior; con los parámetros del modelo 7, eso también gana al modelo 6 (-0.0006 de Brier en la
prueba, -3.2 se). Sin la anterior, ni se pide. Los recién llegados de la anterior parten de 1,
como siempre (con su prior de ascendido daba lo mismo: +0.6 se). `/api/ligas` dice con cuántos
partidos se ajustó cada liga (`partidos_fuerzas`): unos 950 en una liga de 20 equipos a mitad
de temporada; unos 570 si falta la de antes.

**La media de la liga** (`obtener_promedio_liga`): lo jugado de esta temporada anclado en la
anterior con `K_LIGA` partidos de pseudo-cuenta, 200 desde el modelo 7 (antes 50): a mitad de
temporada la anterior aún pesa la mitad. Con las fuerzas del modelo 6, de 50 a 200: -0.00026 de
Brier en el ajuste y -0.00053 en la prueba (-2.0 y -3.0 se); de 150 a 300, lo mismo (con el
modelo 5 no se distinguía, ver más abajo). La de la Champions, igual (ver "Champions").

Encima, el 1X2 lleva la corrección de Dixon-Coles de los marcadores bajos (`RHO_EMPATES` =
-0.05) y los mercados de goles acercan el total de goles a la media con `ENCOGER_TOTAL` = 0.6
y bajan un poco el 0 de cada equipo (`MENOS_CEROS` = 0.02; ver "Mercados de goles"). Con los
modelos 6 y 7 se volvieron a buscar los tres y siguen siendo los mejores en el ajuste (con el
7, rho de -0.06 a -0.08 gana 0.00004 de Brier, -1.3 se: no compensa cambiarlo).

**Los tiros a puerta** salen de football-data.co.uk (gratis, sin cuenta), que publica un
CSV de resultados por liga y temporada (`/mmz4281/2627/E0.csv`) con los tiros a puerta de
cada partido (`HST`, `AST`) y lo pone al día un par de veces por semana. Trae 8 de las 9
ligas (`DIVISION_TIROS`); el Brasileirão no. `obtener_tiros_liga` baja el de la temporada en
curso cada 12 h y el de la anterior cada 30 días (un fallo se reintenta a las 6 h) y lo
guarda en la sección `tiros` de la caché; `filas_tiros` lo lee (por el nombre de cada
columna; fechas dd/mm/aaaa o dd/mm/aa) y `casar_tiros` lo casa con las listas de
football-data.org, que llaman a los equipos de otra forma ("Man United", "Manchester United
FC"): cada equipo toma el nombre que le dan los partidos que solo pueden ser uno (el mismo
marcador el mismo día, o uno antes o después) y cada partido, la fila del mismo cruce y
marcador más cercana a menos de 4 días. Los nombres del CSV pasan a minúsculas, letras y
números (`clave_tiros`): football-data.co.uk escribe a veces un equipo de dos formas en la
misma temporada ("Nott'm Forest" y "Nottm Forest"). `/api/ligas` dice, por liga, con
cuántos partidos se ajustó con tiros, el exponente y si falló la última descarga.

**Si football-data.co.uk falla**, el modelo sigue: los partidos sin tiros cuentan con sus
goles y el exponente baja solo. Medido: sin los tiros de la temporada en curso, +9.13 % en
la prueba (-4.0 se frente al modelo 5); sin ninguno, igual que el modelo 5. Su retraso normal
(los tiros de los últimos días aún no publicados) no cuesta nada (4 días de retraso: igual).
**Sus condiciones** (su página `data.php`, vista el 5 nov 2026 en un buscador: la red de la
sesión no llega a ese dominio): los CSV gratis son «for private individuals only, NOT
commerical or data training products using automated bots/scrapers/AI» y se dan «for the
purposes of league match prediction only»; para uso comercial remiten a una API de pago. El
dueño del proyecto decidió usarlos (nov 2026): la web es gratis, no es comercial, no entrena
nada, predice partidos de liga y del CSV no enseña nada, solo sus pronósticos. Pocas descargas
(dos CSV por liga, cada 12 h el de la temporada en curso). Se les cita en el pie del tablero
de Ligas ("tiros a puerta de football-data.co.uk") y en la política de privacidad. Si algún
día se oponen o cambian las condiciones: `TIROS_BASE` vacío y el modelo sigue solo con goles.

**Recién llegados** (`prior_recien_llegado`, oct 2026). Un equipo que no estaba
en la liga la temporada anterior parte de:
- un ascendido: ataque `ATAQUE_RECIEN_LLEGADO` (0.8) y defensa 1, salvo en la
  Premier, donde el que sube de la Championship encaja más
  (`DEFENSA_RECIEN_LLEGADO` = {PL: 1.1}; con los modelos 5 y 6, 1.3: ver "Lo probado para el
  modelo 7");
- uno que baja de la liga de arriba (`LIGA_DE_ARRIBA` = {ELC: PL}, los de la
  Premier a la Championship): ataque 1.2 y defensa 0.85 (`ATAQUE_DESCENDIDO`,
  `DEFENSA_DESCENDIDO`): son de los fuertes de su nueva liga. Para saber quién
  baja, `obtener_fuerzas_liga` mira los equipos de la temporada anterior de la
  Premier, que ya están en `partidos_liga` (`PL:previa`): cero peticiones más.

Medido con `afinar_liga.py descensos` (con el modelo 5), eligiendo en las temporadas de
ajuste:
en su primera temporada en la Championship los que bajan marcan un 12% más que
el medio y encajan un 13% menos (21 equipos; en prueba, 19% y 22%), y con su
prior la Championship gana -0.0016 de Brier en ajuste y en prueba (-2.2 y -1.9
se). Las combinaciones de ataque y defensa con la misma fuerza neta (1.4 y 1.0,
1.3 y 0.95...) dan casi lo mismo; se queda la del reparto medido. Los que suben
a la Premier encajan un 13% más que el medio (ajuste; en prueba, un 28%): con
defensa 1.3, la Premier gana -0.0008 en ajuste y -0.0011 en prueba (-1.6 y
-1.7 se). En las demás ligas una defensa peor para el ascendido no se distingue
de 1 en el ajuste (1.1: -0.0001, -0.8 se), así que no se pone. La fuerza del que
sube en la Championship apenas anticipa la que tendrá en la Premier
(correlación 0.1-0.2): no se usa. Con el modelo 6 (nov 2026) siguen siendo los mejores:
ataque 0.7-0.75 del ascendido, descendido 1.1/0.9 o 1.3/0.8, o defensa del ascendido a la
Premier de 1.15 o 1.45, mueven el Brier del ajuste menos de 0.0001.

Las listas de partidos salen de lo que ya se bajaba para las medias de liga:
`obtener_prior_liga` (la temporada anterior, una petición al mes) y
`obtener_promedio_liga` (lo jugado de esta, cada `HORAS_VALIDEZ_LIGA` = 12 h)
guardan los partidos compactos (`partidos_compactos`: día, local, visita,
goles) en `partidos_liga`. Ya no hay una petición por equipo
(`/teams/{id}/matches`): llenar la semana cuesta ~45 peticiones en vez de ~220,
y la fuerza se actualiza cada 12 h en vez de cada 3 días. Los tiros no van en esas
listas: se casan al ajustar las fuerzas, y la versión de las fuerzas guardadas lleva
cuándo se bajó cada CSV, así que unos tiros nuevos las rehacen.

**Solo partidos de liga** (`solo_liga`/`soloLiga`, modelo 3, oct 2026). La media,
las listas de `partidos_liga` y las temporadas de la validación cuentan solo los
partidos con `stage` `REGULAR_SEASON` (o sin `stage`). Sin esto, los playoffs de
ascenso de la Championship se colaban: 557 partidos en la temporada 2025/26 en
vez de 552. `afinar_liga.py` ya los quitaba, así que ahora producción mide lo
mismo que se afinó. Si el filtro dejara menos de la mitad (la API marcara la fase
de otra forma), se quedan todos. La Champions no pasa por el filtro. Las listas
llevan `formato` (`FORMATO_LISTAS` = 2) y las de antes se vuelven a bajar. Las
temporadas de la validación van con otro nombre: en D1, `temporada:liga:PD:2025`
(las `temporada:PD:2025` de antes ya no se leen); en disco,
`validacion_cache/PD_2025_liga.json`.

**El modelo 5** (oct a nov 2026), para comparar: el ataque y la defensa de cada equipo con
los goles de las dos temporadas, cada partido pesado `FACTOR_DIARIO`^días (0.998: a los 347
días, la mitad), encogidos hacia su prior con pseudo-goles (6 de ataque y 8 de defensa) y
ajustados hasta que nada cambiaba (`ataque = (goles marcados + k·a0) / (goles que habría
marcado un equipo medio contra esas mismas defensas + k)`, unas 13 vueltas). Sigue en
`afinar_liga.py` (`_fuerzas_np`, `MODELO5`) como referencia. Frente al de antes de oct 2026
(los últimos 20 partidos de cada equipo, casa y fuera por separado, sin mirar al rival)
había subido el skill de la prueba de +6.1 % a +8.9 % (-13.6 se).

**Medido con `afinar_liga.py`** (nov 2026): resultados de openfootball de 8 ligas (las cinco
grandes desde 2010/11-2014/15, Países Bajos y Portugal desde 2018/19, la Championship con
huecos) más el Brasileirão (2020 y 2026), 102 temporadas y 35.586 partidos, cada uno
predicho solo con lo jugado en días anteriores, como `validacion.py`, y los tiros a puerta
de football-data.co.uk casados con el 99 % de ellos. Los parámetros se eligieron mirando
solo las temporadas hasta 2020/21 y se juzgan en las de 2021/22 a 2025/26, que no se usaron
para elegir nada. Skill del 1X2 frente a "equipo medio", el `app.py` de verdad, con la media de
liga del modelo 7 (K_LIGA 200) en la base de todos: por eso los modelos 5 y 6 salen unas décimas
por debajo de lo que decía este archivo con la base de antes (K_LIGA 50):

```
                          partidos   modelo 5   modelo 6   modelo 7   7 frente al 6 (Brier)
ajuste (hasta 2020/21)     20.133     +8.19%     +8.67%     +8.79%    -0.0008 ± 0.0002 (-3.3 se)
prueba (2021/22-2025/26)   14.706     +8.77%     +9.40%     +9.59%    -0.0012 ± 0.0003 (-3.7 se)
2026/27 hasta septiembre      747     +7.11%     +7.24%     +7.39%    -0.0009 ± 0.0018 (-0.5 se)
```

El modelo 7 es mejor en las 16 temporadas y en 7 de las 8 ligas con tiros de la prueba (en la
Eredivisie, -0.12 puntos, +0.6 se); en el Brasileirão, de +2.75 a +2.90 % (-1.1 se). Lo que más
gana es el principio de la temporada: en su primer cuarto, -0.0034 de Brier (-3.5 se); en el
resto, -0.0005 (-1.7 se). LogLoss -0.0019 en la prueba (-4.0 se); el marcador exacto, -3.9 se;
más de 2.5 de +1.77 % a +1.87 % (-1.9 se) y ambos marcan de +1.03 % a +1.06 % (-0.6 se).
Empates: 24.5 % predichos frente a 25.3 %. El 6 frente al 5 (con la base de antes): mejor en las
8 ligas con tiros (de -2.0 a -5.0 se cada una en la prueba) y en las 16 temporadas; en el
Brasileirão, sin tiros, igual. La 2026/27 casi no gana porque el espejo de football-data con que
se mide acaba el 3 sept 2026: casi no tiene sus tiros (lo que muestra, de paso, que sin tiros no
pierde).

**Frente a las casas** (las cuotas de bet365 del mismo espejo, sin su margen, en los
partidos que las tienen): en la prueba bet365 saca +10.85 %, el modelo 5 +8.78 %, el 6 +9.40 %
y el 7 +9.59 %; en el ajuste, +10.02, +8.31, +8.79 y +8.91. Lo que queda es lo que las casas
saben y la web no (alineaciones, lesiones, el dinero que se apuesta).

**Las tres ideas de nov 2026** (el dueño pidió probarlas todas; cada una elegida en el
ajuste y juzgada en la prueba):
1. **Tiros a puerta**, con el ajuste del modelo 5: el 40 % de tiros y los pseudo-goles
   a 2 y 3 daban +9.18 % en la prueba (-6.1 se). Tiros totales: nada (peso 0); córners:
   +0.03 puntos, no compensa otra columna; mezclas distintas para el ataque y la defensa:
   +0.02. Con el ajuste del modelo 5, los parámetros con tiros sin tiros salen peores que
   el modelo 5 (+3.6 se), y cualquier regla de umbral para cambiar de parámetros perdía algo
   si faltaban los tiros de la temporada.
2. **Kalman** en vez del peso por antigüedad: solo con goles, +9.05 % en la prueba (-4.1 se
   frente al modelo 5); con tiros, +9.39 % (-4.7 se frente a los tiros del punto 1), y sin
   el problema del punto anterior. Decir al filtro que lo observado con tiros varía menos
   que un Poisson (un factor de dispersión) no ayudó: lo que faltaba era confianza al final,
   y eso lo da `EXPONENTE_FUERZAS`. La búsqueda deja una meseta: exponente 1.15 o 1.2, varianza
   de partida de 0.12 a 0.32, dan lo mismo (±0.00005 de Brier); se quedan los redondos.
3. **Otra distribución de goles** (COM-Poisson, con su propia dispersión y la misma media):
   en los mercados de goles, nada claro (el marcador -1.1 se en el ajuste) y peor más de
   2.5 y ambos marcan, así que se quedan `ENCOGER_TOTAL` y `MENOS_CEROS`. En el 1X2, con
   ν = 1.4 ganaba -0.00057 (-3.2 se), pero era afilar las probabilidades: separar los goles
   esperados de la media con un exponente 1.1 daba lo mismo (-0.3 se entre los dos), y eso
   es `EXPONENTE_FUERZAS`, ya en las fuerzas, que cuadra con todo lo demás (tabla, Champions,
   página del equipo).

**Lo probado para el modelo 7** (nov 2026: el dueño pidió afinar todos los modelos y buscar
formas nuevas de acertar más; cada idea, elegida en el ajuste y juzgada en la prueba, con una
gemela del filtro con opciones nuevas, fuera del repo):
1. **Más historia en el filtro:** una temporada más antes de la anterior, -0.00043 de Brier en
   el ajuste y -0.00058 en la prueba (sobre K_LIGA 200, -2.1 se las dos); dos o tres más, lo
   mismo en el ajuste (0.59145, 0.59146 y 0.59150, tras buscar todo de nuevo) y algo mejor en la
   prueba. Se queda una: la da el plan gratis y la validación de la app también la puede bajar.
2. **K_LIGA** de 50 a 200 (ver arriba).
3. **Los parámetros del filtro, buscados otra vez** con eso: `KALMAN_TEMPORADA` 0.01,
      `KALMAN_INICIO` 0.08 y `EXPONENTE_FUERZAS` 1.2 (una meseta: de 0.08 a 0.16 y de 1.15 a 1.2
   se mueven menos de 0.00006); `KALMAN_DERIVA`, `KALMAN_NUEVO`, `PESO_TIROS` y
   `ATAQUE_RECIEN_LLEGADO` siguen igual. Y los priors (`afinar_liga.py descensos`): el de los
   que bajan a la Championship sigue (1.2 y 0.85, en una meseta), pero la defensa de partida
   del ascendido a la Premier pasa de 1.3 a 1.1 (`DEFENSA_RECIEN_LLEGADO`): con el modelo 7,
   1.3 ya no gana a 1 (0.0000 en el ajuste, +0.0008 en la prueba) y lo mejor del ajuste es 1.1
   o 1.2 (-0.0002), cerca de lo que encajan de verdad (un 13 % más que el medio).
4. **Descartado:** que las fuerzas vuelvan algo hacia la media al empezar la temporada (peor:
   +2.2 se con un 10 %); deriva y varianza de partida distintas para el ataque y la defensa
   (nada, ±1.5 se); inflar los empates (nada); otro rho (nada); pesar menos los partidos con
   alguna roja (football-data.co.uk las trae: con 0.85, -1.3 se en el ajuste; no compensa leer
   otra columna).
5. **El Elo de clubelo.com** (los del espejo de football-data.co.uk: comprobado que son los de
   antes de cada partido): pasado a 1X2 con un logit ordenado por liga y mezclado con el modelo
   (p ∝ p_modelo^0.7 × p_elo^0.3, elegido en el ajuste), gana -0.0013 de Brier en la prueba
   sobre el modelo 7 (-5.5 se; -0.0007 en el ajuste, -3.7 se), unos 0.2 puntos de skill, en
   todas las ligas y sobre todo al principio de la temporada. Es lo que más gana de todo lo
   probado: clubelo sabe lo que la web no (copas, Europa, la segunda división de los ascendidos,
   años de historia). Un Elo propio con los mismos partidos de la web da un tercio de eso (con
   el modelo 6, -1.9 se en el ajuste): no se pone. Lo de clubelo, pendiente de que el dueño
   decida (ver "Pendiente").
6. **Las cuotas de las casas:** solas, +10.95 % en la prueba (con la base de antes); mezcladas
   con el modelo, siempre peor que ellas solas: el modelo no les añade nada. Usarlas sería
   copiar a las casas, no pronosticar, y la cuota justa de la web dejaría de servir para
   compararse con ellas: no se ponen.

Probado y descartado con el modelo 5 (diferencias de ±0.0003 o peor en el ajuste): pesar
menos la temporada anterior aparte del peso por días, la media de liga pesada como
los partidos, normalizar las fuerzas a media 1, recortar goleadas a 4 o 5
goles, K_LIGA 20 o 200, y acercar los goles esperados del 1X2 a la media (beta
1.05: -0.0001). Y en oct 2026:
- **Ventaja de campo propia de cada equipo**: un multiplicador de lo que marca
  en casa y otro de lo que encaja en casa, encogidos hacia la ventaja de su liga.
  Con 5 a 40 goles de pseudo-cuenta empeora (+0.0043 a +0.0003 de Brier en el
  ajuste); con 80 o 160 no se distingue de no tenerla (±0.00002). Lo que parece
  ventaja de campo propia es ruido.
- **Lo que rinde cada equipo en la Champions, en su fuerza de liga**: lo que
  marcó y encajó en la Champions frente a lo que daba su fuerza de liga,
  encogido, aplicado a sus partidos de liga. Criba con las cuatro Champions de
  `afinar_champions.py` (2022/23 a 2025/26): con el encogimiento más fuerte,
  -0.0003 a -0.0005 de Brier en los partidos de liga de equipos con Champions
  (-2.2 a -2.5 se, sin temporadas aparte para elegir), unas -0.0002 en toda la
  liga. No compensa: el Worker tendría que cargar la Champions y las fuerzas de
  otras ligas para cada partido de liga. Las copas nacionales no están en el
  plan free.

Ojo con openfootball: cambió la forma de escribir los nombres en 2020/21 (las
cinco grandes y la Championship: "Arsenal" a "Arsenal FC") y en 2023/24
(Francia, Países Bajos y Portugal: "PSV Eindhoven" a "PSV"). Sin casarlos
(`mapa_nombres`), media liga contaba como recién ascendida esas temporadas; el
modelo de antes también lo sufría en la tabla de "Validación" de antes de oct
2026 (por eso la Ligue 1 2023/24 salía en +2.3%). Los 0-0 de 2025/26 en
adelante vienen como `[0, 0]` en vez de `{"ft": [0, 0]}`. Y fecha en julio de 2019 los
partidos de la vuelta de 2019/20 (julio de 2020, tras el parón): para casarlos con
football-data, lo que no casa a menos de 4 días toma la fila más cercana aún sin usar.

**Mismos números en el Worker**: `ajustarFuerzas` en `worker/modelo.js` hace las
mismas operaciones en el mismo orden, y `test_paridad.py` lo comprueba sin tolerancia en
300 ligas al azar, con tiros y sin ellos. El filtro encadena cientos de exponenciales, y
`math.exp` y `Math.exp` pueden diferir en el último bit: por eso usa `exp_exacto` y
`log_exacto` (`expExacto`, `logExacto`), escritas con sumas, productos y divisiones (Taylor
tras quitar las potencias de 2, que se multiplican de una en una), con un error de 2e-16
como las de la biblioteca y el mismo double en los dos lenguajes. El filtro es mucho más
barato que el ajuste de antes (una pasada por los partidos, sin vueltas): unos pocos
cientos de microsegundos por liga.

## Bugs ya encontrados y corregidos (no reabrir sin motivo nuevo)

1. **Normalizador equivocado en `calcular_xg_partido`** (crítico). La defensa del
   visitante se dividía entre `avg_visita`, pero los goles que encaja fuera son
   goles de local. Dos equipos medios daban xG 2.00-0.93 en vez de 1.55-1.20 —
   sesgo sistemático a favor del local en todos los partidos.
2. **`/v4/matches` global no sirve en plan free:** devuelve HTTP 200 con lista
   vacía en vez de 403. Se usa `/v4/competitions/{cod}/matches` con
   `dateFrom`/`dateTo`, inyectando a mano el bloque `competition`.
3. **Fallback todo-o-nada** (`n_local == 0 or n_visita == 0` → 1.3 fijo) producía
   predicciones idénticas a inicio de temporada. Sustituido por encogimiento
   bayesiano hacia la media de liga.
4. **Datos contaminados:** `/teams/{id}/matches` sin `competitions` mezclaba Copa
   del Rey, Champions y amistosos; `limit=20` sin orden no garantizaba los 20
   últimos.
5. **Prior de una liga aplicado a las cuatro** (sept 2026). `PRIOR_AVG_LOCAL` /
   `PRIOR_AVG_VISITA` salían de LaLiga y se usaban en todas. Con `K_LIGA=50`, a
   30 partidos jugados el prior pesa el 62% del valor estimado; Bundesliga (más
   goleadora) salía ~9-12% por debajo. Arreglado: cada liga se ancla en su propia
   temporada anterior (`obtener_prior_liga`), una petición por liga cacheada 30
   días. Las constantes quedan solo como último recurso. Verificado: BL1 pasó de
   -11.8% a +3.2% de sesgo.
6. **Zona horaria en Windows:** `zoneinfo` no encuentra `America/Lima` sin el
   paquete `tzdata` (en Linux viene con el SO). Añadido a `requirements.txt` +
   fallback a UTC-5 fijo (exacto para Perú todo el año).
7. **Poisson truncado en 5 goles** perdía hasta 6.5% de masa → límite subido a 10
   y normalizado. Añadidas dobles oportunidad X2 y 12. `Cache-Control: no-store`
   para que un deploy no deje al navegador con la interfaz vieja.
8. **La validación no medía la media de liga de producción** (oct 2026).
   `validacion.py` metía la temporada anterior entera en la media de liga
   (380 partidos más los de esta más K_LIGA de ancla), y producción usa solo
   los de esta más K_LIGA. Ahora las dos hacen lo de producción.
9. **La vista de una liga perdía el orden Hora / Claros / Reñidos** (nov 2026). En `render`,
   `classList.toggle("en-tabla", enTabla)` recibía `undefined` fuera de la tabla, y `toggle` sin
   un booleano alterna en vez de fijar: tras un número impar de repintados, `#/liga/PD` quedaba
   como si fuera la tabla. Salió al añadir el tablero La porra (más repintados al cargar);
   `interfaz.mjs` lo cazó al no poder pulsar "Claros". Al segundo argumento de `toggle`, siempre
   un booleano (`!!`).

## Champions: cómo se predice (oct 2026; reajustada con los modelos 6 y 7, nov 2026)

El modelo de liga no sirve para la Champions: mide a cada equipo con sus
partidos en la misma competición, y en la Champions son 4 en casa y 4 fuera
contra rivales de niveles muy distintos; su "media de liga" mezcla al Bayern con
el campeón de Kazajistán. Por eso la Champions va en `TORNEOS` y no en `LIGAS`,
con su propio cálculo, que junta tres cosas:

- **Su liga nacional** (`fuerzas_champions`): sus fuerzas de liga, las mismas
  de sus partidos de liga (`obtener_fuerzas_liga`), sin una sola petición más.
  Se elevan a `EXPONENTE_FUERZA_CHAMPIONS` (0.80): los grandes arrasan en su
  liga y su fuerza nacional tomada tal cual exagera. Con las fuerzas del modelo 6 salía
  0.77 y con las del 5, 0.82 (las del 6 y el 7 salen más separadas: `EXPONENTE_FUERZAS`),
  y con las de antes (sin ajustar por rival ni encoger), 0.39.
- **El nivel de su liga** (`FACTOR_LIGA`): PL 1.27, FL1 1.07, BL1 1.05, PD 1.05,
  SA 1.01, PPL 0.83, DED 0.69, y 0.89 para un equipo de una liga fuera del plan
  (`FACTOR_OTRA_LIGA`), que cuenta como un equipo medio de ese nivel.
- **Su historial en la Champions** (`historial_champions`): lo que marcó y
  encajó en sus partidos de Champions de esta temporada y la anterior, frente a
  lo esperado de un equipo de su nivel de liga contra esos mismos rivales
  (media de la Champions × escala × nivel propio / nivel del rival). Se encoge
  hacia 1 con `K_HISTORIAL_CHAMPIONS` (75 goles de pseudo-cuenta,
  `multiplicadores_historial`): con 16 partidos de Champions su historial pesa
  algo menos de un cuarto, y sin partidos queda como estaba. Las dos temporadas
  pesan igual (medido: la anterior aporta tanto como la actual).
  Los partidos salen de lo que ya se baja para la media (`historial` en la
  entrada de la Champions de `ligas` y de `priors`); solo cuesta alguna
  petición la liga de un rival de la temporada pasada que no esté en caché
  (`liga_domestica`, guardada 30 días): unas pocas al mes.
- Goles esperados (`calcular_xg_champions`): media de la Champions (anclada en la
  anterior con `K_LIGA`, como una liga) × `ESCALA_CHAMPIONS` (0.92, 0.91) × ataque propio × defensa rival × nivel propio
  / nivel rival × historial de ataque propio × historial de defensa rival.
  Luego, el mismo `calcular_poisson` y `mercados_de_goles` que en liga.
- Los goles de la Champions se cuentan a los 90 minutos (`goles_90`): con
  prórroga o penaltis, `fullTime` es el resultado final (en la v4, con la
  tanda sumada) y manda `regularTime`. Afecta a la media y al historial; en
  liga no cambia nada.
- De qué liga es cada equipo (`liga_domestica`): primero, gratis, en los
  calendarios de liga ya descargados; si no sale, una petición a `/teams/{id}`
  (`runningCompetitions`). Se guarda 30 días en la caché (`liga_equipo`).
- Los cruces de eliminatoria aún sin decidir (equipo sin id) no se pintan.

Medido con `afinar_champions.py` sobre cuatro Champions (2022/23 a 2025/26, 628
partidos con resultado, de openfootball; las ligas nacionales de 2020/21 a
2025/26), cada partido predicho solo con lo anterior a su fecha. Skill del 1X2
frente a "equipo medio", dejando fuera una temporada entera cada vez (con 5
bloques al azar sale casi igual):

```
                                                                      fuerza de liga   fuerza de liga   fuerza de liga   fuerza de liga
                                   de antes         modelo 5         modelo 6         modelo 7 (nov 2026)
solo nivel de liga                  +7.4%            +7.4%            +7.4%            +7.4%  (-3.8 se)
liga nacional atenuada + nivel     +10.2%           +12.3%           +12.7%           +13.1%  (-6.2 se)
+ historial en la Champions        +12.3%           +13.1%           +13.3%           +13.6%  (-6.4 se)   <- la app
```

(El modelo 7, con su propia base: la media de la Champions anclada con K_LIGA 200, que también
acierta más; frente a esa misma base, el 6 da +13.1 % con historial.)

Con el modelo 6 (las fuerzas de liga con tiros a puerta y Kalman) sube algo, y las
constantes se movieron (dos vueltas hasta que no se mueven): el exponente de 0.82 a 0.77,
K de 54 a 66, la escala del visitante de 0.89 a 0.90 y los niveles 0.02 como mucho. Con el
modelo 7 (una temporada más en el filtro y K_LIGA 200), otra vez: dejando fuera una temporada,
Brier de 0.5414 a 0.5384 (-0.0030 ± 0.0012, -2.4 se), mejor en las cuatro; las constantes, en dos
vueltas: el exponente de 0.77 a 0.80, K de 66 a 75, la escala de (0.90, 0.90) a (0.92, 0.91) y
los niveles 0.02 como mucho. La media de la Champions anclada con K 200 acierta más que con 50
(Brier 0.5381 frente a 0.5393), así que va con el mismo `K_LIGA`. Con todo eso, la fórmula de
`app.py` da el Brier del ajuste (0.5293 frente a 0.5292 en la muestra).

Con la fuerza de liga del modelo 5, mejor medida que la de antes, la liga sola ya daba
casi lo que daban liga e historial juntos, y el historial aportaba menos (-0.0049 ±
0.0024 de Brier, -2.1 se; antes -3.6 se; con el modelo 6, -0.0034 ± 0.0020, -1.7 se; con
el 7, -0.0030 ± 0.0019, -1.6 se). Se queda: gana en las cuatro temporadas. Los parámetros salen
estables: exponente entre 0.71 y 0.87, K entre 57 y 116 en los nueve ajustes (con el modelo 7). En un estudio previo con los mismos partidos (y la fuerza de
antes) se probaron otras dos formas de medir el historial: frente a la media de
la Champions sin mirar a los rivales y frente a lo que decía el modelo
completo; la elegida les ganaba por unos 2 se. La fórmula de producción
reproduce la del estudio (Brier 0.5343 frente a 0.5344 en la muestra). Lo
esperado del historial usa los niveles y la escala de `app.py`, así que se
ajustan dando vueltas hasta que no se mueven (con la fuerza nueva, tres
vueltas: la escala bajó de 0.92 a 0.90 y K subió de 46 a 54).

Ojo con los datos: la Champions 2022/23 de openfootball usa nombres cortos
("Real Madrid", "Inter", "Sporting CP") y las demás temporadas y las ligas, los
largos. Sin casarlos (`casar` y `ALIAS` en `afinar_champions.py`), 8 grandes de
2022/23 contaban como "otra liga" y el historial parecía mejor de lo que es.
Las ligas se leen con `afinar_liga.cargar`, que casa además los nombres de una
temporada a otra (ver "El modelo").

**La Champions en la validación de la app** (oct 2026, ver "Validación"): la temporada
terminada de football-data, con su propio modelo, en Fiabilidad medida (fila UCL) y en
el detalle de cada partido de Champions ("Medido aquí..."). La 2025/26 fue una de las
cuatro con que se eligieron los parámetros: hasta que se valide la 2026/27, ese número
es algo optimista.

## Validación

**Por liga** (`afinar_liga.py`, nov 2026, temporadas de prueba 2021/22 a 2025/26, cada
partido solo con lo de antes): skill del 1X2 frente a la base "equipo medio" (con la media de
liga del modelo 7), el modelo 6 y el 7, y el test pareado de Brier entre los dos en errores
estándar (se):

```
Liga            partidos   modelo 6   modelo 7
LaLiga            1.890     +9.11%     +9.48%   (-3.0 se)
Premier           1.900    +10.42%    +10.57%   (-0.9 se)
Bundesliga        1.530     +8.65%     +8.77%   (-0.6 se)
Serie A           1.890    +10.88%    +11.18%   (-2.5 se)
Ligue 1           1.677     +8.06%     +8.41%   (-2.0 se)
Eredivisie        1.529    +12.90%    +12.78%   (+0.6 se)
Primeira Liga     1.530    +16.62%    +16.92%   (-2.8 se)
Championship      2.760     +3.16%     +3.23%   (-0.7 se)
Brasileirão         657     +2.75%     +2.90%   (-1.1 se)   (2020 y 2026; sin tiros)
```

Con el modelo de antes de oct 2026 (los últimos 20 partidos de cada equipo) la prueba
daba de +0.7 % (Championship) a +12.0 % (Primeira).

- **La Championship y el Brasileirão siguen siendo los que menos aportan.** Son
  las ligas más igualadas (desviación típica de puntos por partido entre
  equipos ~0.35, frente a 0.45-0.58 de las demás), y el skill va en la misma
  dirección que la igualdad: las más desiguales (Eredivisie, Primeira) son las
  más previsibles. La Championship ya gana a la base (+3.2%; con el modelo de antes de
  oct 2026, +0.7%; los descendidos de la Premier con su propio prior suman 0.2 de eso).
- **El Brasileirão no se puede medir bien con estos datos:** openfootball solo
  tiene 2019, 2020, 2025 y 2026. La validación de la app (`/api/validacion`) lo
  mide con la temporada completa y la anterior de football-data.
- En la Championship se quitan los playoffs de ascenso: no son liga, y
  openfootball los escribe de tres formas distintas según la temporada (solo
  vale `round` con "Matchday"). En la app, desde el modelo 3, también
  (`solo_liga`, ver "El modelo").

`validacion.py` corre ese mismo backtest walk-forward **dentro de la app**
(`/validar?token=...`, resultado en `/api/validacion`): importa
`ajustar_fuerzas`, `calcular_xg_partido`, `calcular_poisson` y
`mercados_de_goles` de `app` en vez de reimplementarlos, para no validar una
copia desincronizada del modelo desplegado. Recorre la temporada día a día: las
fuerzas de cada día salen del filtro con las dos temporadas de antes (la de antes de la
anterior si la API la da, como en producción) y lo jugado en días anteriores, con los tiros a
puerta de esas temporadas (`_con_tiros`, como en producción; el CSV de cada una se baja
una vez y queda en `validacion_cache/PD_2025_tiros.json`).
Además del 1X2 mide más de 2.5 y ambos marcan (`mercados` en el resultado) contra
la misma base "equipo medio". Cuesta 3
peticiones por liga y solo la primera vez — las temporadas terminadas no cambian,
así que quedan cacheadas en disco.

**La Champions** (oct 2026, `validar_champions` y `ValidacionChampions`): sus dos
temporadas se bajan antes que las ligas (todos los partidos, con los goles a los 90
minutos, `goles_90`), y cada liga, al recorrer su temporada, apunta la fuerza de sus
equipos de Champions antes de cada día de Champions (`fotos`: la de `fuerza_equipo` con
lo jugado hasta el día anterior; los días después del último de liga, con la temporada
entera). Luego se recorre la Champions día a día como `fuerzas_champions` en producción:
esa fuerza atenuada, el nivel de la liga en la que jugó cada equipo esa temporada (la
primera en el orden de `LIGAS`; uno de fuera del plan cuenta como `FACTOR_OTRA_LIGA`), su
historial de Champions (el de la temporada anterior y el de esta hasta el día anterior) y
la media de la Champions anclada en la anterior. Una liga sin temporada deja a sus equipos
con fuerza 1. Sale con la misma forma que una liga (`ligas.CL` y `resumen.CL`). En el Worker
no cuesta CPU de más: las fotos se apuntan en los pasos de cada liga (sin ajustes nuevos,
salvo uno al final de la liga si quedan días de Champions después) y la Champions va de
15 en 15 partidos, sin ajustar nada. `FORMATO_VALIDACION` (2, `worker/config.js`): una
validación de otro formato se repite como una de otro modelo, para que la de producción,
sin la Champions, se rehaga sola. `test_paridad.py` compara la Champions de los dos lados,
también por tramos guardando y retomando.

## Mercados de goles — `ENCOGER_TOTAL = 0.6` (modelo 4) y `MENOS_CEROS = 0.02` (modelo 5, oct 2026)

Más/menos, ambos marcan, porterías a cero, cómo gana (por 2 o más y sin recibir
gol) y marcadores salen de `mercados_de_goles`, no de `calcular_poisson`: todos de
una misma rejilla de marcadores, así que no se contradicen entre sí. El 1X2 no
cambió ni en el código. La rejilla usa el **total** de goles esperados acercado a
la media de la liga, en lineal, y el reparto entre los dos equipos del 1X2:

```
total' = media + 0.6 · (xg_local + xg_visita − media)      (media = avg_local + avg_visita)
goles de cada equipo = sus goles esperados · total' / (xg_local + xg_visita)
```

Por qué: con los goles esperados tal cual, el modelo exagera cuántos goles habrá.
Donde daba 27% de "más de 2.5" pasó un 42%, y donde daba 74% pasó un 62%: el orden
lo acierta, la magnitud no. Pero no exagera quién los marca: los mercados que
dependen del reparto (porterías a cero, por cuánto gana) salían mejor con los
goles esperados tal cual. Acercar solo el total arregla lo uno sin estropear lo
otro.

**Elegido como manda la regla** (`afinar_liga.py`, 35.586 partidos): t de 0.3 a 1.0
en las temporadas de ajuste por la log loss del marcador exacto (resume toda la
rejilla): 0.6. Juzgado en las de prueba frente al modelo 3 (que acercaba cada
equipo por separado en escala logarítmica, `media · (xg/media)^0.5`), diferencia
de Brier por partido y test pareado:

```
mercado            modelo 3 -> 4 (skill, prueba)   diferencia
más de 1.5         +0.61% -> +0.71%                -0.00017 (-2.7 se)
más de 2.5         +1.17% -> +1.48%                -0.00077 (-6.1 se)
más de 3.5         +1.13% -> +1.40%                -0.00058 (-4.3 se)
ambos marcan       +0.70% -> +0.68%                +0.00006 (+0.2 se)
portería a cero L  +3.71% -> +4.70%                -0.00207 (-5.4 se)
portería a cero V  +3.96% -> +5.23%                -0.00223 (-6.9 se)
marcador (log loss)                                -0.02785 (-15.3 se)
gana por 2+ L / V  +10.80% / +8.87%   (nuevos)
sin recibir gol    +6.15% / +6.22%    (nuevos)
```

Mejor más de 2.5 en las seis temporadas de prueba. La rejilla del 1X2 con este
total no mejora el 1X2 (+0.8 se en la prueba), así que el 1X2 sigue con los goles
esperados tal cual. Se probaron también, en las mismas temporadas: acercar cada
equipo por separado en lineal (0.6: igual en el total, peor en ambos marcan, +4.1
se) y elegir una rejilla por mercado (lineal para el total, logarítmica para ambos
marcan, sin acercar para las porterías): ganaba un poco en ambos marcan, pero con
números que se contradicen a la vista (en el 7% de los partidos "ambos marcan: no"
salía por debajo de la portería a cero de uno de los dos). La de ahora gana a las
dos o empata en todos los mercados.

**Cómo gana** (oct 2026): "gana por 2 o más" (`prob_gana2_local`/`_visita`) y "gana
sin recibir gol" (`prob_gana_cero_local`/`_visita`), de la misma rejilla. Se
predicen casi tan bien como el 1X2 (dependen de quién es mejor, no de cuántos goles
habrá). La web no los deja pasar del entero con que gana ese equipo en la tabla:
salen de otra rejilla que el 1X2 y en 35.000 partidos no pasaba ni una vez, pero
así no se contradicen nunca.

**El 0 de cada equipo, algo más bajo: `MENOS_CEROS = 0.02` (modelo 5, oct 2026).** Con
el modelo 4 las porterías a cero salían altas (31.1% predicho frente a 30.1% real en la
prueba, y 24.1 frente a 22.7) y ambos marcan bajo (52.1 frente a 53.6): en todo caso,
demasiados partidos en que un equipo no marca. En la rejilla de los mercados de goles,
la probabilidad de que cada equipo marque 0 baja un 2% y lo que pierde se reparte entre
1, 2, 3... goles en proporción (`_menos_ceros` y `menosCeros`). Elegido en las temporadas
de ajuste por la log loss del marcador exacto (de 0 a 0.12: el mínimo, plano entre 0.02 y
0.025; -0.00026, -1.9 se) y juzgado en las de prueba frente al modelo 4:

```
mercado            diferencia de Brier (prueba)    predicho con 5 (real)
marcador (log loss)   -0.00056 (-3.7 se)
más de 2.5            -0.00009 (-2.3 se)          51.9 (52.5)
ambos marcan          -0.00021 (-3.1 se)          52.9 (53.6)
portería a cero L/V   -0.00012 / -0.00011 (-2.3 / -2.8 se)   30.5 (30.1) / 23.6 (22.7)
más de 1.5 y 3.5, gana por 2+ y sin recibir gol: iguales o algo mejor (de +0.1 a -2.1 se)
```

Mejor en 12 de las 16 temporadas y en las 8 ligas de la prueba. Es poco: un décimo de
lo que ganó `ENCOGER_TOTAL`, y el sesgo no se va del todo. Probado también y peor en el
ajuste: otra corrección de Dixon-Coles para los mercados de goles (rho de -0.15 a +0.10,
lo mejor es el -0.05 del 1X2), subir el total de goles un 1-4%, bajar el 0 sin cambiar la
media de goles de cada equipo y bajarlo solo al local o solo al visitante. `goles_total`
sigue siendo la suma de los goles esperados acercados, sin este cambio (~1% menos que la
media de la rejilla). `python afinar_liga.py afinar` repite la búsqueda.

**En la Champions** (`python afinar_champions.py goles`, oct 2026): la misma rejilla, con los
mismos `ENCOGER_TOTAL` y `MENOS_CEROS`, medida en las cuatro Champions de openfootball (628
partidos, con los goles esperados de la fórmula y las constantes de `app.py`). Frente a la base
"equipo medio": más de 1.5 +1.3 %, más de 2.5 +3.1 %, más de 3.5 +2.4 %, ambos marcan +2.2 %,
porterías a cero +7.2 / +5.5 %, gana por 2 o más +18.8 / +15.7 %, gana sin recibir gol +7.5 /
+6.2 % y el marcador -0.22 de log loss (-7.9 se): algo mejor que en las ligas, porque en la
Champions los niveles están más separados. Los dos valores sirven: elegidos dejando fuera una
temporada entera cada vez (t de 0.3 a 1.0 y z de -0.06 a 0.06; negativo es más ceros, y es
lo que eligen las cuatro veces), juzgados en la que queda fuera no ganan a los de las ligas
(-0.0002 ± 0.0033 de log loss del marcador, -0.1 se), y los goles esperados tal cual tampoco
(+0.2 se). Lo que más se desvía: ambos marcan da 57.8 % y pasó un 53.7 %, y la portería a cero del
local da 27.7 y pasó 31.7 (unos 2 se cada uno, con 628 partidos). Ojo: la escala y los niveles
de la Champions se ajustaron con estos mismos partidos, así que estos skills son algo
optimistas; la validación de la app mide la temporada terminada con los datos de
football-data (fila UCL de Fiabilidad medida y la nota de goles de cada partido de Champions). Con el modelo 6 (nov 2026), casi igual: más de 2.5 +2.9 %, ambos marcan +2.6 %, porterías a
cero +7.9 / +5.6 %, gana por 2 o más +19.1 / +15.6 % y el marcador -0.22 de log loss (-8.1 se);
elegidos dejando fuera una temporada, `ENCOGER_TOTAL` y `MENOS_CEROS` propios no ganan a los de las
ligas (-0.7 se). Con el modelo 7, más de 2.5 +3.3 %, ambos marcan +2.0 %, porterías a cero +7.8 /
+5.6 %, gana por 2 o más +19.5 / +15.8 % y el marcador -0.23 de log loss (-8.0 se); propios,
tampoco ganan (-0.6 se). En las ligas, con el modelo 7: más de 2.5 de +1.77 a +1.87 % frente
al modelo 6 (-1.9 se), ambos marcan de +1.03 a +1.06 % (-0.6 se) y el marcador -3.9 se.

**Lo que queda:** la ganancia en el total sigue siendo pequeña frente al ~9% del 1X2: con
solo goles marcados y encajados, cuántos goles habrá apenas se predice mejor que con
la media de la liga. La web lo dice en el detalle de cada partido y en el panel
Fiabilidad. No vender esos números como el 1X2.

Historia: hasta oct 2026 (modelos 1 a 3), cada equipo por separado en escala
logarítmica (`ENCOGER_GOLES`): 0.3 con el modelo de antes (+0.46% en más de 2.5 y
+0.23% en ambos marcan, en la prueba) y 0.5 con las fuerzas ajustadas por rival.

**Mismos números en el Worker:** los tres marcadores más probables se eligen igual
en los dos lados (`_tres_mejores` y `mercadosDeGoles`). Con el total acercado y el
reparto intacto, dos equipos con goles esperados en una proporción exacta (1.00 y
2.00) dan marcadores con la misma probabilidad, que Python y JavaScript calculan
con una diferencia en el último bit; por debajo de 1e-9 (relativo) cuentan como
empate, y va primero el que deja al visitante con menos goles (el 1-0 antes que el
0-1). Sin eso `test_paridad.py` daba 16 marcadores cambiados de sitio.

## Afinado del modelo en sept 2026: por qué entonces no se cambió nada

En sept 2026 solo se podían bajar LaLiga 2023 y 2024 (760 partidos; 2021 y 2022
dan 403 en el plan free), y con eso ninguna configuración se distinguía de otra:
la que ganaba en una temporada perdía al validarla en la otra, y el mínimo de
LogLoss de las dos juntas ganaba por 0.0021 ± 0.0029. Por eso entonces no se
tocaron la corrección de empates ni el prior de los ascendidos, aunque los dos
efectos se veían. Con los 35.586 partidos de openfootball se reabrieron y los dos
salieron reales: `RHO_EMPATES` = -0.05 y `ATAQUE_RECIEN_LLEGADO` = 0.8, elegidos
en las temporadas de ajuste y confirmados en las de prueba (ver "El modelo"). De
ahí la regla de "Convenciones": elegir con unas temporadas y juzgar con otras.

## Herramientas de afinado

- `afinar_liga.py` (oct 2026; nov 2026, modelos 6 y 7) mide el modelo de liga de `app.py`
  frente a los modelos 6 y 5 y a bet365, por liga y por temporada, con test pareado de Brier y
  LogLoss (~1 min; todos frente a la misma base, la media de liga de `app.py`), y con `afinar`
  busca los parámetros del filtro (y `K_LIGA`) en las temporadas de ajuste y los juzga en las de
  prueba (y luego `RHO_EMPATES`, `ENCOGER_TOTAL` y `MENOS_CEROS`); con
  `tabla`, la proyección de la tabla a mitad de temporadas pasadas (ver "Tabla y
  proyección"); con `descensos`, de dónde parten los recién llegados (los que bajan de la
  Premier a la Championship y los que suben a cada liga, con su fuerza de verdad en su
  primera temporada). Baja ~120 ficheros de openfootball (sin token) a `openfootball_cache/`
  y casa los nombres entre temporadas, y los tiros a puerta y las cuotas de football-data.co.uk
  de un espejo en GitHub (xgabora/Club-Football-Match-Data-2000-2025, 45 MB, a
  `footballdata_cache/`), casados con openfootball por el cruce y el marcador (`_casar`, el
  99 % de los partidos). La evaluación usa las funciones de `app.py` y el recorrido de
  `validacion.py`; la búsqueda, una gemela incremental del mismo filtro (`_kalman`, que
  recorre cada temporada una vez), y al final comprueba que da lo mismo (0.00 de diferencia
  en 35.586 partidos). Los modelos 6 (`MODELO6`, con la gemela) y 5 (`_fuerzas_np`, `MODELO5`)
  viven aquí para comparar.
  Sustituye a `backtest.py`, `afinar.py` y `afinar_goles.py`, que medían el
  modelo de antes con LaLiga sola (y los dos primeros necesitaban el token).
- `afinar_champions.py` estima `FACTOR_LIGA`, `FACTOR_OTRA_LIGA`,
  `EXPONENTE_FUERZA_CHAMPIONS`, `ESCALA_CHAMPIONS` y `K_HISTORIAL_CHAMPIONS` con
  cuatro Champions (2022/23 a 2025/26, del repositorio `champions-league` de
  openfootball, en formato de texto) y las ligas nacionales de football.json, y
  compara modelos con validación cruzada y dejando fuera una temporada entera.
  Usa las funciones de `app.py` (`historial_champions`, `calcular_xg_champions`),
  no una copia. Tampoco necesita token. Tarda ~1 minuto. Con `goles`, sus mercados de goles
  (ver "Mercados de goles"), en unos segundos.

## Cloudflare: cómo se despliega

Workers Builds, conectado al repo de GitHub desde el panel (Workers & Pages →
Create → Import a repository): **un push a `main` despliega solo**, con
`npx wrangler deploy` (sin comando de build). El Worker del panel tiene que
llamarse `pronosticos-bot`, como `name` en `wrangler.jsonc`, o el build falla.
La base D1 va enlazada por su id en `wrangler.jsonc`; el cron, también ahí.

**Sin mapa del código** (`upload_source_maps: false` en `wrangler.jsonc`, nov 2026).
Desde la 4.150.0, `wrangler deploy` sube además por defecto el mapa del código (source
map, unos 550 KB con el código de `worker/`), con el que Cloudflare traduce en los Logs
las líneas de los errores sin atrapar, después de que corra el Worker (según su
documentación, sin gastar CPU ni contar en el tamaño). Aquí no aporta: los errores se
atrapan y los escribe el propio Worker (`console.error` con `e.stack`), y esos no se
traducen. Con `false`, el despliegue sube lo mismo que con la 4.149.0. Si algún día hace
falta ver en los Logs la línea de `worker/` de un error sin atrapar, quitar esa línea.

**Builds de las otras ramas: hay que desactivarlos** (Settings → Build → Branch
control → desmarcar "Enable Preview Builds"). Un Worker creado desde el 22 sept
2026 compila las ramas que no son `main` como Worker Previews (`npx wrangler
preview`), que exige un bloque `previews` en `wrangler.jsonc`. Mientras sigan
activos, el check "Workers Builds: pronosticos-bot" de cada PR sale en rojo
aunque producción despliegue bien: no es un fallo de la PR. No se añade el
bloque a propósito: cada rama tendría una URL pública propia, sin la base ni los
secretos (la página saldría rota), y el proyecto evita URLs de más
(`preview_urls: false`). Los checks de las PR salen de GitHub Actions (ver
"Pruebas automáticas").

**Ojo al comprobar un despliegue por GitHub** (20 nov 2026): después de fusionar, la
rama de trabajo se vuelve a poner en `main` y se empuja; ese push lanza una build de
Preview del mismo commit, que falla y deja su check rojo **en el commit de `main`**. La
lista de checks de un commit enseña por defecto solo el último de cada nombre, así que
parece que falló el despliegue. Para verlos todos: `gh api
repos/alvarocornejo2010-sketch/pronosticos-bot/commits/<sha>/check-runs?filter=all`. El
de producción es el primero (empezó al fusionar) y tiene que acabar en `success`; el rojo
de un minuto después es el de la rama.

Secretos, en el panel (Settings → Variables and Secrets, tipo Secret):
`FOOTBALL_DATA_TOKEN` y `UPDATE_SECRET`, los mismos valores que en Render →
Environment, y las dos claves de Turnstile (`TURNSTILE_SITEKEY` y
`TURNSTILE_SECRET`, ver "Cuentas"). Sin el token, la web lo dice ("Falta el secreto
FOOTBALL_DATA_TOKEN...") y en cuanto se pone, el siguiente minuto arranca.

Para ver qué pasa: Workers & Pages → `pronosticos-bot` → Deployments (qué
versión está viva) y Logs (cada pasada escribe una línea con lo que hizo:
`{"tarea":"actualizar","estado":...,"peticiones":6,"kb":180,"muertes":0}`).
`muertes` mayor que 0 quiere decir que alguna pasada se pasó de CPU.

**Render y Cloudflare no pueden ir los dos a la vez**: usan el mismo token y
juntos se pasarían de 10 peticiones por minuto. Render está suspendido desde el
18 oct 2026. Si algún día se reanuda (por ejemplo, para que quien entre por la
dirección vieja llegue a la nueva), antes hay que poner
`REDIRIGIR_A=https://pronosticos-bot.alvarocornejo2010.workers.dev` en Render →
Environment: así manda cada petición a la misma ruta de Cloudflare (302) y su
planificador no arranca.

## Render: cómo se despliega

**Suspendido desde el 18 oct 2026**: un push a `main` ya no despliega nada ahí
y la dirección de Render no responde. Lo que sigue es cómo funcionaba, por si
se reanuda (con `REDIRIGIR_A`, ver "Cloudflare: cómo se despliega").

Configuración del servicio `pronosticos-bot` (`srv-da749a2d0e5s73d8iuvg`),
consultada en la API de Render (sept 2026):

```
autoDeploy: yes    autoDeployTrigger: commit    branch: main    rootDir: (vacío)
```

**Un push a `main` despliega solo**, normalmente en menos de un minuto.
**Un push a cualquier otra rama no despliega nada**: si el trabajo está en una
rama con su pull request abierta, hay que mergear a `main` primero. La pestaña
Events del panel no sirve para saber si el auto-deploy funciona: ahí los
deploys manuales se leen fácil y los automáticos pasan desapercibidos.

Cómo comprobarlo en 5 segundos: Render → Events, comparar el hash del último
"Deploy live" con `git log --oneline -1 main`. Si no coinciden, mira primero en
qué rama está tu commit.

Después de cada deploy el disco arranca vacío y la web se llena sola en unos
minutos (ver "Efecto secundario de cada deploy"). Para rehacer una pasada a
mano: `/actualizar?token=...&forzar=1` con el valor de `UPDATE_SECRET` (Render →
Environment).

## Pendiente (por orden de lo que más mueve la aguja)

- **El Elo de clubelo.com, mezclado con el modelo** (medido en nov 2026, ver "El modelo",
  lo probado para el modelo 7): es lo que más acierto queda por ganar sin copiar a las casas,
  unos 0.2 puntos de skill del 1X2 (-0.0013 de Brier en la prueba, -5.5 se), en todas las ligas.
  Hace falta que el dueño decida usar otra fuente, como hizo con football-data.co.uk: leer sus
  condiciones (la red de la sesión del 25 nov no llegó a clubelo.com), bajar cada día su lista de
  Elo (una petición, gratis), casar sus nombres ("Man City") con los de football-data.org y, en
  el Brasileirão, nada (no lo cubre). En la Champions podría ganar aún más (clubelo mide a
  todos los equipos en una misma escala), pero no está medido.

- **Que la encuentren** (ver "Buscadores"). Del 23 al 28 oct, 19 visitas de 14 navegadores
  (11 directas, 3 de Instagram y Facebook, ninguna de un buscador). Falta que el dueño dé de
  alta la web en Search Console (5 minutos) y, a las dos o tres semanas, mirar en `/visitas` si
  llegan desde buscadores (origen Google u "Otros buscadores", y las llegadas por enlace) y en
  Search Console con qué búsquedas. Ideas ya habladas para después: un dominio propio (más fácil
  de recordar y la regla de límite de peticiones; ojo, `canonical`, `og:url` y `og:image` de
  `index.html` llevan workers.dev). Hecho en
  oct 2026: el texto ya escrito de cada página, la página de cada liga e IndexNow (ver
  "Buscadores"), el enlace con vista previa, los favoritos, el resumen de la semana,
  instalarla como app, el sitemap, la marca de las ligas de fiabilidad baja, las
  cuentas (ver "Cuentas"; lo que les falta, en el punto siguiente), los avisos de
  Mis equipos (ver "Avisos de Mis equipos"), la página de cada equipo (ver "Página
  de cada equipo"), el calendario de Mis equipos (ver "Calendario de Mis equipos"), el historial
  de aciertos (ver "Historial de aciertos") y la porra (ver "Porra contra el modelo").

- **Cuentas, la versión siguiente** (ver "Cuentas"): que alguien que sepa de leyes
  revise `/privacidad` (hecha en oct 2026, ver "Privacidad"): si hace falta inscribir el
  banco de datos en el Registro Nacional de Protección de Datos Personales y que figuren
  el nombre y un contacto del responsable (hoy no, por decisión del dueño); poner las
  claves de Turnstile en el panel; verificar el correo y
  recuperar la contraseña con él (Cloudflare Email Service: plan de pago de Workers,
  US$5 al mes con 3.000 correos, y un dominio propio en Cloudflare, que además daría
  Search Console y la regla de límite por IP); y, si la gente las usa, entrar con
  passkey (huella o cara) como otro tipo de acceso.

- **Leer el registro en vivo cuando crezca** (en marcha desde oct 2026, ver
  "El registro en vivo"). Con unos pocos partidos por liga es ruido; con una
  temporada (unos 300 por liga) ya se puede comparar con el backtest de
  `/api/validacion`, y es lo único que puede afinar `RHO_EMPATES` con datos
  propios. Desde el 27 oct 2026 lleva además las cuentas de cada versión del modelo
  (ver "El registro en vivo"): el 27 oct, 54 partidos del modelo 2, 79 del 3 y 12 del 4.
  El 5 (`MENOS_CEROS`, oct 2026) solo toca los mercados de goles: su 1X2 es el del 4. El 6
  (Kalman y tiros a puerta, nov 2026) cambia el 1X2: en unas semanas, mirar en Fiabilidad
    medida → En vivo si gana al 5 como en el backtest (+0.6 puntos de skill), y en
  `/api/ligas` que cada liga se ajuste con tiros (`partidos_con_tiros` cerca de todos sus
  partidos y `fallo` en false). El 7 (nov 2026: una temporada más en el filtro y `K_LIGA`
  200) también: mirar que gane al 6 (+0.2 puntos en el backtest, sobre todo al principio de la
  temporada) y que `partidos_fuerzas` en `/api/ligas` lleve las tres temporadas (unos 380 más
  que la anterior y lo jugado de esta, en una liga de 20); si no, el plan gratis ya no da la de
  antes de la anterior (ver "El modelo").
- **Champions:** ya junta liga nacional, nivel de liga e historial en la
  Champions, medido con cuatro temporadas (ver "Champions: cómo se predice").
  Cada verano, añadir la temporada que termina a `TEMPORADAS_CL` en
  `afinar_champions.py` y reajustar. Desde oct 2026 la validación de la app la mide
  con la temporada terminada (ver "Validación"). (Las copas nacionales no están en el
  plan free.)
- **Championship y Brasileirão aportan poco** (+3.2% y +2.9%, tabla en
  "Validación"). La web ya lo marca ("fiabilidad baja", ver "Instalable y
  buscadores"); mejorar el modelo en ligas tan igualadas necesitaría otra
  información (ver "xG real"). Los tiros a puerta (modelo 6) ayudan a la Championship
  (+0.4) y nada al Brasileirão, que no los trae en football-data.co.uk.
- **Las condiciones de football-data.co.uk, enteras** (de donde salen los tiros a puerta desde
  el modelo 6; lo que dicen y la decisión, en "El modelo"): la sesión que lo programó solo pudo
  verlas en un buscador. Leer la página desde una sesión en el entorno de Claude Code
  "pronosticos-bot", que llega a ese dominio, por si pide algo más (cómo citarlos, un
  contacto). Si no permitieran este uso, `TIROS_BASE` vacío: el modelo sigue solo con goles,
  como el modelo 5 (medido).
- **Defensa de partida de un ascendido en las demás ligas:** 1.1 no se
  distingue de 1 en las temporadas de ajuste (-0.0001, -0.8 se) pero ayuda en
  las de prueba (-0.0003, -2.9 se). Con el protocolo no se puede poner; volver
  a mirarlo cuando haya más temporadas (`afinar_liga.py descensos`).
- **xG real** (tier de pago): con goles y tiros a puerta (modelo 7), el modelo está en
  +9.6% de skill en las temporadas de prueba, y bet365 sin su margen en +10.9%. Lo que falta
  es información que no hay gratis (xG, alineaciones, lesiones). Ideas que quedan con lo
  que hay: los tiros totales y los córners ya se probaron (nada); un modelo para la
  dispersión de los goles de cada liga tampoco aportó (ver "El modelo", las tres ideas).

## Pruebas automáticas (GitHub Actions, oct 2026)

- `.github/workflows/pruebas.yml`, en cada PR y cada push a `main`, dos checks:
  - **Paridad Python / Worker**: `node --check` de `worker/*.js`, `public/app.js`, `public/sw.js` y `public/imagen.js`,
    `python test_paridad.py` ("todo igual": el filtro de las fuerzas con tiros y sin ellos, con la
    temporada de antes de la anterior y sin ella,
    `exp_exacto` y `log_exacto`, CSV de tiros inventados leídos y casados, la validación con
    tiros (y con la de antes de la anterior, también con la anterior sin tiros, donde el filtro de
    la validación del Worker se rehace en vez de alimentarse), también la de la Champions, de una
    vez y por tramos), `node pruebas/semana.mjs` (el resumen
    de la semana del registro, sus cuentas por versión del modelo, también rehechas por
    partes, y los textos de la tarjeta para compartir), `node pruebas/paginas.mjs` (el texto
    ya escrito de un partido, un equipo y una liga, con los enteros de la web, escapado y con sus
    enlaces; lo sumado de una semana de resultados y su texto; las marcas de `index.html`, una de
    cada; y qué se manda a IndexNow, todo la primera vez y luego solo lo nuevo, sin perder nada
    si falla, y cada vez más tarde, y a quién: los destinos en orden hasta que uno acepta, y la vez
    siguiente primero el que aceptó; y el texto de `/porra`, con los apodos escapados), `node
    pruebas/sw.mjs` (el service worker: "Sin conexión" sin red, la web con red, y los
    avisos: su texto, adónde llevan y la pestaña que abren) y `node pruebas/push.mjs`
    (el cifrado de los avisos contra el ejemplo de RFC 8291, la firma VAPID, la hora
    de cada aviso y qué servicios se aceptan) y `node pruebas/salud.mjs` (desde cuándo falla
    un CSV de tiros, para la vigilancia). `paginas.mjs` mira también los datos estructurados
    de un partido: sus equipos, su liga y su camino, y que un nombre no puede cerrar la
    etiqueta.
  - **Flask contra el Worker**: `bash pruebas/e2e.sh`. Levanta la API falsa
    (`pruebas/api_falsa.py`, determinista, que sirve además los CSV de tiros a puerta de
    football-data.co.uk de sus mismos partidos: otros nombres, uno escrito de dos formas,
    fechas de dos y cuatro cifras, alguno con el día de al lado, tiros en blanco y los 4 más
    recientes aún sin publicar; el Brasileirão no tiene), corre `app.py` + `validacion.py` contra
    ella (`correr_flask.py`), arranca `wrangler dev --test-scheduled` con una D1
    local y lanza el cron hasta que la web y la validación están listas
    (`correr_cron.py`, que mide la CPU del Worker en cada pasada con el perfilador de
    su isolate, por el inspector de `wrangler dev`: `medir_cpu.py` y `cpu_isolate.mjs`;
    tope `MAX_MS`, 60 en local, ver "El ritmo lo marca la CPU"). Exige 0 diferencias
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
    enlaza con la página de cada liga sin JavaScript (`descubrir.py`). Y
    que las visitas se cuentan bien, que lo inventado no entra y que el tope corta
    (`visitas.py`, con `MAX_VISITAS_DIA=60`). Que el cron baja en sus minutos libres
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
    actualización; ver `vigilancia.yml` más abajo). Y la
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
    liga en los 7 anchos (con axe en 390 y 1440) y que la web lo cambia por lo suyo, y axe-core sin nada en la semana,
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

## Convenciones para seguir trabajando aquí

- Cualquier cambio al modelo de liga pasa por `afinar_liga.py`: se elige mirando
  solo las temporadas de ajuste (hasta 2020/21) y se juzga en las de prueba con
  el test pareado. Elegir y juzgar con los mismos partidos es lo que en sept 2026
  hacía que todo pareciera ruido o señal según el día. Los de la Champions, por
  `afinar_champions.py`.
- El modelo vive dos veces: `app.py`/`validacion.py` (Python, lo que miden las
  herramientas de afinado) y `worker/` (lo que publica Cloudflare). Un cambio
  va en los dos y `python test_paridad.py` tiene que dar "todo igual", y
  `bash pruebas/e2e.sh`, 0 diferencias (GitHub los corre en cada PR).
- Al cambiar el modelo, subir `VERSION_MODELO` (en `app.py` y en
  `worker/config.js`): las fuerzas guardadas se recalculan, las predicciones de
  otra versión se rehacen en unos minutos (la web enseña las de antes mientras
  tanto) y la validación de Cloudflare, que D1 conserva, se repite sola.
- En el Worker, cada ejecución tiene 10 ms de CPU: nada de recorrer o parsear
  la semana entera en cada pasada sin medirlo antes (ver "Cloudflare: cómo
  funciona").
- Antes de depurar "la web no se actualiza", mirar primero qué versión está
  viva: Cloudflare → Deployments (y sus Logs), o Render → Events.
- Los hilos de fondo (keep-alive, actualizador) solo se activan si existe
  `RENDER_EXTERNAL_URL` — en local no consumen cuota de API al importar `app.py`.
