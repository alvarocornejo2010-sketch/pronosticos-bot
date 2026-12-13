# Instalable y buscadores

Parte del contexto de `pronosticos-bot`; el índice está en `CLAUDE.md`.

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
  (`ARCHIVOS_WEB`; los módulos de `public/js/`, `ARCHIVOS_JS`), y `sw.js` lleva la CSP de la web (su `connect-src 'self'` es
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
  de 2020 y 2026) aportan mucho menos que las demás (+8.4 a +16.9 %, ver "Validación" en `docs/validacion.md`). La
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
  (`/resultados/2026-10-26`, ver "Historial de aciertos" en `docs/resultados.md`).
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
