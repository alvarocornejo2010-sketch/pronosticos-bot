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
- `UPDATE_SECRET` (12 caracteres o más): protege `/actualizar` y `/validar` del Worker
  (desde dic 2026 Flask ya no las tiene: ver "Arquitectura" en `docs/arquitectura.md`). Se
  compara en tiempo constante (SHA-256 + `timingSafeEqual` en el Worker; en Flask era
  `hmac.compare_digest` en bytes). Va en la URL (`?token=`), así que
  queda en el historial del navegador y en los logs de Render y Cloudflare, que
  solo ve el dueño de la cuenta: no pegar esa URL en ningún sitio público. Si
  se filtra, se cambia en el panel de Cloudflare y listo (no hay nada más atado a él).
- `TURNSTILE_SECRET`, solo en Cloudflare (tipo Secret, con `TURNSTILE_SITEKEY`,
  que es pública: ver "Cuentas" en `docs/cuentas.md`). Si se filtra, se rota en Cloudflare →
  Turnstile y se cambia en el panel.
- La clave privada VAPID de los avisos no está en el panel: la crea el Worker y vive
  en D1 (ver "Avisos de Mis equipos" en `docs/avisos.md`).
- En local van en `.env` / `.dev.vars`, que `.gitignore` deja fuera
  (`.dev.vars.example` sí se sube: solo lleva ejemplos).

**Cabeceras** (las mismas en `app.py` y `public/_headers`; `test_paridad.py`
comprueba que coinciden): `nosniff`, `X-Frame-Options: DENY`, `no-referrer`,
`no-store`, HSTS de un año y una **CSP** que solo deja cargar el JS de la propia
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
respuestas JSON llevan `default-src 'none'`.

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
defecto el mapa del código; se dejó apagado (ver "Cloudflare: cómo se despliega" en `docs/despliegue.md`), y con
eso el `index.js` que sube la 4.153.0 es el de la 4.149.0 sin su última línea, el
comentario que apuntaba al mapa. Otra: `wrangler deploy` se para sin subir nada si
encuentra una carpeta `.cloudflare/output`, la de los proyectos que compilan con `cf`;
aquí no la hay. Playwright 1.56.1,
axe-core 4.10.2 y TypeScript 7.0.2 (dic 2026, publicada el 8 jul; ver "Tipos" en
`docs/pruebas.md`) solo sirven a las pruebas. TypeScript no trae avisos en `npm audit`; los
3 altos que da hoy (dic 2026) son de `ws` (de la 8.0.0 a la 8.22.2, por wrangler →
miniflare), que ya estaban en `main`, y se van con una wrangler más nueva, con sus dos
semanas. Para repasarlo: `pip install pip-audit &&
pip-audit -r requirements.txt` y `npm audit`.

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
