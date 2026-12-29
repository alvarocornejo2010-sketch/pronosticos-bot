# Pendiente (por orden de lo que más mueve la aguja)

Parte del contexto de `pronosticos-bot`; el índice está en `CLAUDE.md`.

- **Quitar `?token=` de las rutas del dueño** (dic 2026, ver "Seguridad" en `docs/seguridad.md`):
  hoy el `UPDATE_SECRET` va en la cabecera `Authorization: Bearer`, y `?token=` sigue valiendo
  con un aviso para no dejar fuera al dueño. En otra PR, cuando ya no se use: `secretoDe` en
  `worker/secreto.js` deja de leer la URL, y fuera `AVISO_URL` y sus pruebas.

- **Quitar la cookie vieja `sesion`** (a partir del 27 jun 2027, ver "Cuentas" en
  `docs/cuentas.md`): la sesión va en `__Host-sesion` desde dic 2026 y la vieja sigue valiendo
  180 días para no echar a nadie. Pasado eso: en `worker/cuentas.js`, `galletaDe` deja de leer
  `sesion`, fuera `COOKIE_VIEJA`, `BORRAR_VIEJA` y `vieja` de `Sesion`; la prueba de la cookie
  vieja de `pruebas/cuentas.py`; y la frase de `/privacidad` (con su fecha).

- **El Elo de clubelo.com, mezclado con el modelo** (medido en nov 2026, ver "El modelo" en `docs/modelo.md`,
  lo probado para el modelo 7): es lo que más acierto queda por ganar sin copiar a las casas,
  unos 0.2 puntos de skill del 1X2 (-0.0013 de Brier en la prueba, -5.5 se), en todas las ligas.
  Hace falta que el dueño decida usar otra fuente, como hizo con football-data.co.uk: leer sus
  condiciones (la red de la sesión del 25 nov no llegó a clubelo.com), bajar cada día su lista de
  Elo (una petición, gratis), casar sus nombres ("Man City") con los de football-data.org y, en
  el Brasileirão, nada (no lo cubre). En la Champions podría ganar aún más (clubelo mide a
  todos los equipos en una misma escala), pero no está medido.

- **Que la encuentren** (ver "Buscadores" en `docs/buscadores.md`). Del 23 al 28 oct, 19 visitas de 14 navegadores
  (11 directas, 3 de Instagram y Facebook, ninguna de un buscador). Falta que el dueño dé de
  alta la web en Search Console (5 minutos) y, a las dos o tres semanas, mirar en `/visitas` si
  llegan desde buscadores (origen Google u "Otros buscadores", y las llegadas por enlace) y en
  Search Console con qué búsquedas. Ideas ya habladas para después: un dominio propio (más fácil
  de recordar y la regla de límite de peticiones; ojo, `canonical`, `og:url` y `og:image` de
  `index.html` llevan workers.dev). Hecho en
  oct 2026: el texto ya escrito de cada página, la página de cada liga e IndexNow (ver
  "Buscadores" en `docs/buscadores.md`), el enlace con vista previa, los favoritos, el resumen de la semana,
  instalarla como app, el sitemap, la marca de las ligas de fiabilidad baja, las
  cuentas (ver "Cuentas" en `docs/cuentas.md`; lo que les falta, en el punto siguiente), los avisos de
  Mis equipos (ver "Avisos de Mis equipos" en `docs/avisos.md`), la página de cada equipo (ver "Página
  de cada equipo" en `docs/equipos.md`), el calendario de Mis equipos (ver "Calendario de Mis equipos" en `docs/calendario.md`), el historial
  de aciertos (ver "Historial de aciertos" en `docs/resultados.md`) y la porra (ver "Porra contra el modelo" en `docs/porra.md`).

- **Cuentas, la versión siguiente** (ver "Cuentas" en `docs/cuentas.md`): que alguien que sepa de leyes
  revise `/privacidad` (hecha en oct 2026, ver "Privacidad" en `docs/privacidad.md`): si hace falta inscribir el
  banco de datos en el Registro Nacional de Protección de Datos Personales y que figuren
  el nombre y un contacto del responsable (hoy no, por decisión del dueño); poner las
  claves de Turnstile en el panel; verificar el correo y
  recuperar la contraseña con él (Cloudflare Email Service: plan de pago de Workers,
  US$5 al mes con 3.000 correos, y un dominio propio en Cloudflare, que además daría
  Search Console y la regla de límite por IP); y, si la gente las usa, entrar con
  passkey (huella o cara) como otro tipo de acceso.

- **Leer el registro en vivo cuando crezca** (en marcha desde oct 2026, ver
  "El registro en vivo" en `docs/cloudflare.md`). Con unos pocos partidos por liga es ruido; con una
  temporada (unos 300 por liga) ya se puede comparar con el backtest de
  `/api/validacion`, y es lo único que puede afinar `RHO_EMPATES` con datos
  propios. Desde el 27 oct 2026 lleva además las cuentas de cada versión del modelo
  (ver "El registro en vivo" en `docs/cloudflare.md`): el 27 oct, 54 partidos del modelo 2, 79 del 3 y 12 del 4.
  El 5 (`MENOS_CEROS`, oct 2026) solo toca los mercados de goles: su 1X2 es el del 4. El 6
  (Kalman y tiros a puerta, nov 2026) cambia el 1X2: en unas semanas, mirar en Fiabilidad
    medida → En vivo si gana al 5 como en el backtest (+0.6 puntos de skill), y en
  `/api/ligas` que cada liga se ajuste con tiros (`partidos_con_tiros` cerca de todos sus
  partidos y `fallo` en false). El 7 (nov 2026: una temporada más en el filtro y `K_LIGA`
  200) también: mirar que gane al 6 (+0.2 puntos en el backtest, sobre todo al principio de la
  temporada) y que `partidos_fuerzas` en `/api/ligas` lleve las tres temporadas (unos 380 más
  que la anterior y lo jugado de esta, en una liga de 20); si no, el plan gratis ya no da la de
  antes de la anterior (ver "El modelo" en `docs/modelo.md`).
- **Champions:** ya junta liga nacional, nivel de liga e historial en la
  Champions, medido con cuatro temporadas (ver "Champions: cómo se predice" en `docs/champions.md`).
  Cada verano, añadir la temporada que termina a `TEMPORADAS_CL` en
  `afinar_champions.py` y reajustar. Desde oct 2026 la validación de la app la mide
  con la temporada terminada (ver "Validación" en `docs/validacion.md`). (Las copas nacionales no están en el
  plan free.)
- **Championship y Brasileirão aportan poco** (+3.2% y +2.9%, tabla en
  "Validación" (`docs/validacion.md`)). La web ya lo marca ("fiabilidad baja", ver "Instalable y
  buscadores" en `docs/buscadores.md`); mejorar el modelo en ligas tan igualadas necesitaría otra
  información (ver "xG real"). Los tiros a puerta (modelo 6) ayudan a la Championship
  (+0.4) y nada al Brasileirão, que no los trae en football-data.co.uk.
- **Las condiciones de football-data.co.uk, enteras** (de donde salen los tiros a puerta desde
  el modelo 6; lo que dicen y la decisión, en "El modelo" (`docs/modelo.md`)): la sesión que lo programó solo pudo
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
  dispersión de los goles de cada liga tampoco aportó (ver "El modelo" en `docs/modelo.md`, las tres ideas).
