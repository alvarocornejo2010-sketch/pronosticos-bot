# Avisos de Mis equipos (oct 2026)

Parte del contexto de `pronosticos-bot`; el índice está en `CLAUDE.md`.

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
