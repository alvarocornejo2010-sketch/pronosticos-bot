# Seguridad (revisada en oct 2026)

Parte del contexto de `pronosticos-bot`; el índice está en `CLAUDE.md`.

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
- `UPDATE_SECRET` (**32 caracteres o más**, dic 2026): protege `/actualizar`, `/validar`,
  `/visitas` y `/api/visitas` del Worker (Flask ya no las tiene desde dic 2026: ver
  "Arquitectura" en `docs/arquitectura.md`). Lo lleva `worker/secreto.js`:
  - **Viaja en la cabecera** `Authorization: Bearer <secreto>`, no en la URL:
    `curl -H "Authorization: Bearer $UPDATE_SECRET" "https://pronosticos-bot.alvarocornejo2010.workers.dev/actualizar?forzar=1"`.
    El panel `/visitas`, abierto sin nada, es una página con un campo de contraseña; su
    script (`public/visitas-panel.js`, por la CSP: `script-src 'self'; connect-src 'self'`
    solo en esa página) pide el panel con `fetch` y la cabecera y lo pinta. El secreto no
    se guarda en ningún sitio (ni `localStorage`, ni cookie, ni la URL): al recargar, se
    vuelve a pedir.
  - **El freno por IP antes de comparar:** toda petición que trae un secreto pasa antes por
    `frenado(env, request, "secreto")` (el binding `FRENO`, con su propio contador: ver "El
    freno por IP" en `docs/cuentas.md`). La sexta en un minuto desde una IP da 429, aunque
    traiga el secreto bueno, así que no se pueden probar secretos en bucle. Abrir la página
    del campo no cuenta. Sin secreto, 401 con `WWW-Authenticate: Bearer`; con uno malo, 403.
  - **32 caracteres o más:** con uno más corto (o sin él), las cuatro rutas dan 503 y dicen
    dónde ponerlo. Uno al azar: `python -c "import secrets; print(secrets.token_urlsafe(32))"`
    (43 caracteres), pegado en Cloudflare → Workers & Pages → pronosticos-bot → Settings →
    Variables and Secrets, tipo Secret. **Cambiarlo ahí antes de fusionar esto**, o las
    cuatro rutas se quedan en 503 hasta que se cambie.
  - Se compara en tiempo constante (SHA-256 de los dos + `timingSafeEqual`; en Flask era
    `hmac.compare_digest`).
  - **`?token=` vale todavía, de transición:** la respuesta lleva un campo `aviso` (en el
    panel, una franja) que dice que deje de usarse. Si llegan los dos, manda la cabecera. Se
    quita en otra PR; hasta entonces, la URL con `?token=` queda en el historial del
    navegador y en los Logs.
  - **Los logs:** el Worker no escribe el secreto en ningún `console.*`. Los Logs de Workers
    guardan solos la URL de cada petición (así que un `?token=` sale entero), pero según
    Cloudflare tapan las cabeceras `Authorization` y `Cookie` (blog de Workers Logs; no
    comprobado contra producción). `pruebas/secreto.py` mira el log de `wrangler dev`: el
    secreto solo aparece en las URL con `?token=`.
  - Si se filtra, se cambia en el panel de Cloudflare y listo (no hay nada más atado a él).
- `TURNSTILE_SECRET`, solo en Cloudflare (tipo Secret, con `TURNSTILE_SITEKEY`,
  que es pública: ver "Cuentas" en `docs/cuentas.md`). Si se filtra, se rota en Cloudflare →
  Turnstile y se cambia en el panel.
- La clave privada VAPID de los avisos no está en el panel: la crea el Worker y vive
  en D1 (ver "Avisos de Mis equipos" en `docs/avisos.md`).
- En local van en `.env` / `.dev.vars`, que `.gitignore` deja fuera
  (`.dev.vars.example` sí se sube: solo lleva ejemplos).

**Cabeceras** (las mismas en `app.py` y `public/_headers`; `test_paridad.py`
comprueba que coinciden): `nosniff`, `X-Frame-Options: DENY`, `no-referrer`,
`no-store`, HSTS de un año, `Permissions-Policy` que apaga lo que la web no usa (cámara,
micrófono, ubicación, pagos, USB, sensores, captura de pantalla, MIDI, HID, serie, XR, Topics;
dic 2026; compartir, copiar, los avisos y la instalación como app no dependen de ella, y se dejan
fuera `autoplay`, `fullscreen` y los Private State Tokens, que puede pedir el recuadro de
Turnstile), `Cross-Origin-Opener-Policy: same-origin` (ninguna ventana de otra web abierta desde
aquí, ni la que abra esta, toca la página) y una **CSP** que solo deja cargar el JS de la propia
web (`script-src 'self'`, nada en línea), sus estilos (`style-src-elem 'self'` y Google Fonts:
ningún `<style>` en línea, desde dic 2026 el CSS va en `public/estilos.css` y
`public/privacidad.css`; `style-src-attr 'unsafe-inline'`, porque la web pinta atributos
`style="..."` con anchos y tonos de la rampa; un navegador que no conoce esas dos, como Safari
de antes de la 15.4, usa `style-src`, que sigue con `'unsafe-inline'`), las fuentes de Google, los escudos de
`crests.football-data.org`, el manifiesto y el service worker de la propia web
(`manifest-src 'self'`, `worker-src 'self'`) y Cloudflare Turnstile (`script-src` y
`frame-src` de `challenges.cloudflare.com`, al crear una cuenta); un escudo de otro dominio se
bloquea y la web pinta el monograma. Probado en Chromium en los dos sitios: la web pinta igual, sin
violaciones, y un `<img onerror=...>` inyectado a mano no se ejecuta, ni se aplica un `<style>`
inyectado (dic 2026). Las
respuestas JSON llevan `default-src 'none'`, la misma `Permissions-Policy` y COOP (`PERMISOS` y
`CABECERAS` en `worker/index.js`; `test_paridad.py` mira que `PERMISOS` sea la de `app.py`) y
además `Cross-Origin-Resource-Policy: same-origin`: otra web no puede cargarlas con `<img>` o
`<script>`. La cookie de sesión se llama `__Host-sesion` desde dic 2026 (ver "Cuentas" en
`docs/cuentas.md`).

**Lo demás, revisado y bien:** todo lo que llega de la API pasa por `esc()`
antes del DOM (también los textos de error); las consultas a D1 van todas con
parámetros (`?1`), sin pegar texto; el JSON que se monta a mano en el Worker
sale siempre de `JSON.stringify`; los escudos solo pasan si son `https://`;
`REDIRIGIR_A` (quitado en dic 2026) anteponía un origen fijo, así que no servía para
redirigir a otro sitio; un error 500 del Worker no enseña el detalle (va a los logs). Los CSV de
football-data.co.uk (modelo 6) no llegan nunca a la web: de cada fila solo se queda la
fecha, los dos nombres reducidos a letras y números (`clave_tiros`), que solo sirven para
casarlos, y números de hasta 6 cifras (`_entero`); lo demás se descarta. La petición sale
del servidor a una dirección fija (`TIROS_BASE` más la temporada y la división), sin nada
de quien usa la web. En
`wrangler.jsonc`, `preview_urls: false`: sin eso cada versión subida tendría
una URL pública propia, con la base y los secretos de producción, para siempre.

**Dependencias** (14 dic 2026, `npm audit` a cero; `pip-audit` a cero el 10 nov): Flask
3.1.3 y requests 2.33.1 (los avisos de 3.1.0 y 2.32.3 no afectaban a esta app: no usa
sesiones ni `.netrc`) y wrangler 4.171.0. Lo que `npm audit` ha ido encontrando llega casi
siempre por `wrangler` → `miniflare`, y solo afecta a lo local (`wrangler dev`), nada en
producción: la 4.146 arrastraba un `sharp` vulnerable; de la 4.36.0 a la 4.152.0, un `undici`
vulnerable (de la 7.0.0 a la 7.30.0; el 9 nov eran ocho avisos: denegación de servicio, SRI,
una caché que podía dar a un usuario lo de otro, saltarse la comprobación del certificado TLS
en un caso...); y hasta la 4.170.0, `ws` de la 8.0.0 a la 8.22.2 (tres avisos altos,
GHSA-37g9-w4hg-h9qr: un cliente que manda pings sin leer las respuestas agota la memoria),
que la 4.171.0 sube a la 8.23.1.

**Una wrangler nueva se sube con dos semanas de vida, no antes:** es lo que corre Workers
Builds para desplegar `main`, con las credenciales de la cuenta de Cloudflare, y una versión
recién publicada es la que más riesgo tiene de venir rota o alterada. **Excepción, 14 dic
2026:** la 4.171.0 salió el 3 dic y se subió con 11 días, por decisión del dueño: ninguna
versión cumplía a la vez las dos semanas y quitar el aviso de `ws` (la última con dos semanas,
la 4.169.1, aún fija la `ws` vulnerable, y `miniflare` la fija exacta, sin rango). Las de antes:
la 4.153.0 salió el 26 oct y se subió el 10 nov.

**Cómo se sube:** fijarla exacta en `package.json`, `npm install`, `npm audit` (a cero) y
la firma de cada paquete, `python test_paridad.py` y `bash pruebas/e2e.sh`, y **mirar qué
cambia en el despliegue**:
- sus notas de versión (`packages/wrangler/CHANGELOG.md`, en el repositorio
  cloudflare/workers-sdk de GitHub);
- `npx wrangler deploy --dry-run --outdir <carpeta>` con la versión de antes y con la nueva:
  el `index.js` y los bindings tienen que salir iguales; y `npx wrangler deploy --help` y
  `npx wrangler d1 migrations apply --help` de las dos;
- `wrangler d1 migrations apply`, que va en el comando de despliegue: con las dos, sin
  terminal, en una D1 local (aplicar, volver a aplicar sin nada pendiente, una migración que
  falla a medias y se deshace, y otra buena), y `--remote` y `wrangler deploy` contra una API
  de Cloudflare de mentira en local (`CLOUDFLARE_API_BASE_URL`, con token y cuenta falsos),
  comparando qué peticiones manda cada versión y con qué cuerpo.
- **La firma:** `npm audit signatures` no funciona desde la sesión: la red no llega a la CDN
  de Sigstore (`tuf-repo-cdn.sigstore.dev`); el 10 nov aún miraba las firmas del registro y
  solo se saltaba la procedencia, y el 14 dic falló entero ("Failed to download") sin mirar
  ninguna. Así que se comprueba con `node pruebas/firmas_npm.mjs`: por cada paquete de
  `package-lock.json`, que su `integrity` es la que da el registro de npm y que la firma del
  registro (`dist.signatures`, ECDSA sobre `nombre@versión:integrity`) vale con sus claves
  públicas (`registry.npmjs.org/-/npm/v1/keys`). No mira la procedencia (Sigstore).

**De la 4.153.0 a la 4.171.0** (14 dic 2026): los 158 paquetes del lock con la firma del
registro válida, `npm audit` a cero, el `index.js` byte a byte igual, los bindings iguales,
las mismas peticiones a la API en el mismo orden y `d1 migrations apply` igual en local y en
`--remote`. Lo que cambia en el despliegue:
- en lo que se sube, el binding de la D1 lleva `database_id` en vez de `id` (4.169.0: así lo
  pide el esquema de la API de Workers; `wrangler.jsonc` no cambia) y la versión de wrangler;
  nada más;
- el mapa del código: desde la 4.171.0 se sube por defecto solo con `observability`
  activado, que aquí lo está, así que `upload_source_maps: false` sigue haciendo falta (ver
  "Cloudflare: cómo se despliega" en `docs/despliegue.md`);
- `d1 migrations apply` tiene `--force` (4.165.0), que no hace falta: sin terminal ya
  responde que sí; y `--local` es lo que hace si no se dice nada (ya lo era: solo cambia la
  ayuda, 4.167.0);
- más reintentos: al empezar a subir los archivos de la web (4.156.1) y al leer una versión
  recién subida (4.166.0);
- `wrangler deploy` se niega a subir si hay cualquier `.cloudflare/output/v<N>/` (4.163.0;
  aquí no hay);
- wrangler trae ahora como dependencias declaradas (antes, dentro de su paquete) el SDK
  `cloudflare` y lo que arrastra (`node-fetch`, `form-data`...): 43 paquetes más en el lock.

De la 4.149.0 a la 4.153.0 cambiaron dos cosas del despliegue, las dos desde la 4.150.0: el
mapa del código por defecto (se dejó apagado, y con eso el `index.js` que sube la 4.153.0 es
el de la 4.149.0 sin su última línea, el comentario que apuntaba al mapa) y que `wrangler
deploy` se para si encuentra una carpeta `.cloudflare/output`, la de los proyectos que
compilan con `cf` (aquí no la hay).

Playwright 1.56.1, axe-core 4.10.2 y TypeScript 7.0.2 (dic 2026, publicada el 8 jul; ver
"Tipos" en `docs/pruebas.md`) solo sirven a las pruebas. Para repasarlo: `pip install
pip-audit && pip-audit -r requirements.txt` y `npm audit`.

**Riesgo que queda:** las rutas públicas solo leen, pero cada petición al
Worker cuenta para las 100.000 diarias del plan gratis. Alguien que las
machacara a propósito dejaría `/api/estado` sin servicio hasta la medianoche
UTC (la web en sí, que es estática, seguiría cargando). En `workers.dev` no hay
reglas de WAF; con un dominio propio en Cloudflare sí habría una regla de
límite de peticiones gratis. Las rutas públicas que escriben en D1 son
`/api/contar`, las de las cuentas, el alta de los avisos y la del calendario, todas con
tope diario (ver "Visitas" en `docs/visitas.md`, "Cuentas" en `docs/cuentas.md`, "Avisos de Mis equipos" en `docs/avisos.md` y "Calendario de Mis equipos" en `docs/calendario.md`). Entrar y crear una cuenta o un calendario llevan además el freno por IP
(5 por minuto, ver "Cuentas" en `docs/cuentas.md`): para dejar a todos sin poder entrar un día hacen falta
muchas IP o 10 horas desde una.
