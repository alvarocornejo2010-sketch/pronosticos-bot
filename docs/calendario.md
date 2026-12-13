# Calendario de Mis equipos (oct 2026)

Parte del contexto de `pronosticos-bot`; el índice está en `CLAUDE.md`.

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
  predicciones de "Página de cada equipo" (`docs/equipos.md`)) y como mucho una escritura al día (`visto`). Un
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
  por IP (ver "Cuentas" en `docs/cuentas.md`).
- `robots.txt` deja fuera `/calendario/` y `/api/calendario`. En el panel de visitas, el
  tablero "Calendario de Mis equipos": guardados, nuevos de la semana y pedidos en la
  última semana. Solo en Cloudflare: en Render la tarjeta no sale y `/api/calendario` da 404.
