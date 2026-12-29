# Cuentas (oct 2026)

Parte del contexto de `pronosticos-bot`; el índice está en `CLAUDE.md`.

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
- **La sesión** es una cookie `__Host-sesion` (HttpOnly, Secure, SameSite=Lax, Path=/ y sin
  Domain; 180 días que se renuevan al usarla) con un token al azar; en D1 solo va su SHA-256.
  El prefijo `__Host-` (dic 2026) hace que el navegador solo la acepte así, de modo que otro
  Worker de `*.workers.dev`, o un subdominio si un día hay dominio propio, no puede ponerla ni
  pisarla. **La de antes, `sesion`, sigue valiendo hasta el 27 jun 2027** (180 días, lo que
  dura una sesión): `galletaDe` lee primero la nueva y, si no llega, la vieja; `GET
  /api/cuenta` (lo pide la web al abrirse) la cambia por la nueva con el mismo token, y cada
  `Set-Cookie` de la sesión manda además el que borra la vieja. Nadie tiene que volver a
  entrar. Pasada esa fecha, se quita (ver `docs/pendiente.md`).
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
  ver "Privacidad" en `docs/privacidad.md`.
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
  aparte, 5 calendarios nuevos por minuto, y 5 peticiones con el `UPDATE_SECRET` a las
  rutas del dueño, que frena antes de compararlo: ver "Seguridad" en `docs/seguridad.md`); el sexto da 429 ("espera un minuto") antes de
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
  "Pendiente" (`docs/pendiente.md`).
