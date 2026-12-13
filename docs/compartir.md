# Compartir y favoritos (oct 2026)

Parte del contexto de `pronosticos-bot`; el índice está en `CLAUDE.md`.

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
  en ese navegador; con cuenta, también en la web (ver "Cuentas" en `docs/cuentas.md`). Con la web abierta
  en dos pestañas, cada una toma al momento las estrellas de la otra (evento
  `storage`), para no borrarlas al guardar las suyas. Y pueden avisar antes de cada
  partido (ver "Avisos de Mis equipos" en `docs/avisos.md`) y salir en el calendario de cada uno (ver
  "Calendario de Mis equipos" en `docs/calendario.md`).
