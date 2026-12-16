# Visitas (oct 2026)

Parte del contexto de `pronosticos-bot`; el índice está en `CLAUDE.md`.

Para saber cuánta gente entra, si vuelve y qué mira, sin cookies, sin guardar IPs
y sin servicios de fuera (la CSP sigue igual). Lo cuenta `worker/visitas.js`; se
ve en `/visitas`: una página con un campo de contraseña donde va el `UPDATE_SECRET`
(viaja en la cabecera `Authorization`, no se guarda; ver "Seguridad" en
`docs/seguridad.md`) y, al darlo, el panel ya pintado por el Worker, sin JavaScript
propio, con su propia CSP y `noindex`. En JSON, `curl -H "Authorization: Bearer
$UPDATE_SECRET" .../api/visitas`.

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
  petición por minuto (ver "Arquitectura" en `docs/interfaz.md`).
- **Errores del navegador** (`error`, clave `tipo:archivo:línea`; dic 2026, con los módulos:
  antes `tipo:línea` de `app.js`): `js/errores.js`, el primer módulo que se carga, apunta los
  errores de JavaScript de la web (`app.js` o uno de `js/`, de la lista cerrada `ARCHIVOS_WEB`
  de `worker/visitas.js`; no los de una extensión)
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
  no la web (ver "Avisos de Mis equipos" en `docs/avisos.md`).
- **El historial de aciertos:** las veces que se abre `#/resultados` (`resultados`; en el tablero
  "Compartir, favoritos y app"); las llegadas por un enlace `/resultados` van con las demás
  (`enlace`).
- **La página de cada equipo:** las veces que se abre (`equipo`, por equipo: solo cuenta
  si está en la tabla de una liga o juega en la semana) y que se pulsa su Compartir
  (`compartir_equipo`); las llegadas por un enlace `/equipo/86` van con las de
  `/partido/123` y `/liga/PD` (`enlace`). En el panel, "Equipos que más se abren".
