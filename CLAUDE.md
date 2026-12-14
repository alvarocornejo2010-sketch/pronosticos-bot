# pronosticos-bot — contexto de proyecto

Resume el estado, las decisiones ya tomadas y por qué, para no repetir
investigación ya hecha. Claude Code lee este archivo automáticamente al abrir el
proyecto.

El detalle está en `docs/`: el "Mapa de docs/" de abajo dice qué archivo leer para cada
parte. Las referencias del tipo `ver "El modelo" en docs/modelo.md` llevan a ese archivo.

## Qué es

Web que predice resultados de fútbol (1/X/2, doble oportunidad y mercados de
goles: más/menos, ambos marcan, porterías a cero, por cuánto gana y marcadores) con un modelo
Poisson de la fuerza en ataque y en defensa de cada equipo, que un filtro de Kalman sigue partido a
partido con sus goles y sus tiros a puerta desde la temporada de antes de la anterior (modelo 7, nov
2026; ver "El modelo" en `docs/modelo.md`).
Corre en dos sitios con la misma lógica:

- **Cloudflare Workers** (`worker/`, oct 2026): la web pública desde el 18 oct
  2026. JavaScript, base D1 y un cron por minuto. Ver "Cloudflare: cómo funciona" en `docs/cloudflare.md`.
- **Python** (`modelo.py`, `datos.py`, `validacion.py`): la referencia del modelo, en
  local. `modelo.py` es el modelo solo (sin red, Flask ni hilos); `datos.py`, la pasada
  que baja los datos y llena la web; los importan `afinar_liga.py`, `afinar_champions.py`,
  `validacion.py` y `test_paridad.py`. Encima, `app.py` (Flask), una capa fina que sirve la
  web y lo que dejó la pasada: era la de **Render, suspendido desde el 18 oct 2026** y
  que no va a volver, y hoy la usan las pruebas (ver "Arquitectura" en `docs/arquitectura.md`).

- Repo: `pronosticos-bot`
- Carpeta local: `C:\Users\Alvaro\Desktop\webapp`
- URL en Render: https://pronosticos-bot.onrender.com (suspendido: no responde;
  ver "Render: cómo se despliega" en `docs/despliegue.md`).
- URL en Cloudflare: https://pronosticos-bot.alvarocornejo2010.workers.dev
  (funcionando desde el 18 oct 2026). En Settings → Domains sale también
  `*-pronosticos-bot.alvarocornejo2010.workers.dev`: es el patrón de las URLs de
  Preview, no la web (ver "Cloudflare: cómo se despliega" en `docs/despliegue.md`).
- Ficheros clave: `modelo.py`, `datos.py`, `app.py`, `public/index.html`, `public/app.js` y `public/js/`,
  `public/estilos.css`,
  `validacion.py`, `worker/`, `wrangler.jsonc`, `test_paridad.py`, `pruebas/`,
  `.github/workflows/`, `jsconfig.json`, `afinar_liga.py`, `afinar_champions.py`, `diagnostico.py`
- **El repo es público**: todo lo que se sube (y su historial) lo ve cualquiera.
  Ver "Seguridad" en `docs/seguridad.md`.

## Stack

- Python 3.12.7 en Render (el default de Render es 3.14 y rompe scipy — fijar
  versión explícitamente, `runtime.txt`). En local: 3.14.
- Flask (`app.py`, solo para las pruebas y ver la web en local) y scipy para el modelo
  Poisson (`modelo.py`). gunicorn queda en `requirements.txt` de cuando iba en Render.
- Datos: football-data.org, plan free (10 peticiones/minuto, sin acceso a
  temporadas 2021/2022 — devuelven HTTP 403). Y los tiros a puerta de cada partido,
  de football-data.co.uk (gratis, sin cuenta: un CSV por liga y temporada; ver "El
  modelo" en `docs/modelo.md`), para 8 de las 9 ligas (el Brasileirão no los trae).
- Ligas activas: PD, PL, FL1, BL1, SA, DED, PPL, ELC, BSA: todas las ligas del
  plan free. Torneo: la Champions (CL, en `TORNEOS`), que se predice con un
  modelo propio (ver "Champions: cómo se predice" en `docs/champions.md`). Mundial y Eurocopa no se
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

## Reglas que no se pueden olvidar

Cada una, con el archivo donde está el detalle.

- **El repo es público:** todo lo que se sube, y su historial, lo ve cualquiera. Los
  secretos (`FOOTBALL_DATA_TOKEN`, `UPDATE_SECRET`, `TURNSTILE_SECRET`) viven en los
  paneles de Cloudflare y Render, nunca en el repo (`docs/seguridad.md`).
- **Nada de JavaScript ni `<style>` en `index.html`** (ni `<script>` en línea, ni `onclick=`,
  ni estilos en línea salvo atributos `style`): la CSP (`script-src 'self'`,
  `style-src-elem 'self'`) lo bloquearía y la web se quedaría en blanco o sin estilos. El JS va
  en módulos ES de `public/js/` (entrada: `public/app.js`) y el CSS en `public/estilos.css`. Para cargar algo de
  otro dominio, añadirlo a la CSP en los dos sitios: `app.py` y `public/_headers`
  (`docs/interfaz.md`, `docs/seguridad.md`).
- **Todo lo que llega de la API pasa por `esc()`** antes del DOM, y las consultas a D1 van
  con parámetros (`?1`), sin pegar texto (`docs/seguridad.md`).
- **El modelo vive dos veces**: `modelo.py`/`datos.py`/`validacion.py` y `worker/`. Un cambio va en los
  dos, `python test_paridad.py` da "todo igual" y `bash pruebas/e2e.sh`, 0 diferencias; y
  se sube `VERSION_MODELO` en los dos (`docs/modelo.md`, `docs/pruebas.md`).
- **Elegir con unas temporadas y juzgar con otras:** los parámetros del modelo se eligen
  en las de ajuste (hasta 2020/21) y se juzgan en las de prueba con el test pareado
  (`docs/modelo.md`, `docs/afinado.md`).
- **10 ms de CPU por ejecución en el Worker**, también en el cron: nada de recorrer o
  parsear la semana entera en cada pasada sin medirlo antes (`docs/cloudflare.md`).
- **Un push a `main` despliega solo** en Cloudflare. Render está suspendido y no pueden ir
  los dos a la vez (mismo token: se pasarían de 10 peticiones por minuto). El check rojo de
  Workers Builds en las PR es el Preview de la rama, no un fallo (`docs/despliegue.md`).
- **`ITERACIONES` y la sal de las contraseñas no se tocan:** si cambian, todas las
  contraseñas guardadas dejan de valer (`docs/cuentas.md`).
- **Si cambia lo que se guarda** (cuentas, avisos, calendario, visitas o las claves de
  `localStorage`), cambiar `/privacidad` y su fecha (`docs/privacidad.md`).
- **Cada marca de `index.html` (`og`, `h1`, `texto`) va una sola vez:** otra haría que el
  reemplazo se comiera media página (`docs/buscadores.md`).
- **Colores:** el oro es la probabilidad y nada más lo usa. Si se toca la rampa, sus
  opacidades, el orden de las ligas o se añade una liga, volver a validar la paleta
  (`docs/interfaz.md`).
- **Una wrangler nueva se sube con dos semanas de vida**, mirando qué cambia en el
  despliegue (`docs/seguridad.md`).
- **Si cambia el reglamento de una liga**, cambiar sus zonas en `ZONAS` (`docs/tabla.md`).
- **El esquema de D1 va en migraciones** (`migrations/`, las aplica el despliegue) **y en
  `ESQUEMA`** de `almacen.js` (la red de seguridad): los dos a la vez, solo para añadir, y una
  migración ya aplicada no se edita (`docs/cloudflare.md`).

## Mapa de docs/

El detalle de cada parte vive en `docs/`. Leer el archivo que toque antes de trabajar en
esa parte (no se cargan solos):

- `docs/arquitectura.md`: los tres archivos de Python (`modelo.py`, `datos.py`, `app.py`),
  la pasada por presupuesto, lo que se quitó de Render y la lista de endpoints. Al añadir o
  cambiar una ruta, o al tocar el lado de Python.
- `docs/interfaz.md`: la web (`public/index.html`, `estilos.css`, `app.js` y sus módulos de
  `public/js/`): los módulos y el estado compartido `G`, sondeo con ETag, huellas,
  tableros, tabla, detalle de un partido, redondeos, rutas por hash, tipografía y colores.
  Antes de tocar la interfaz.
- `docs/cloudflare.md`: el Worker: ficheros, límites de CPU, tablas de D1, pasadas
  muertas, validación por pasos, registro en vivo y en qué se aparta de `datos.py`. Antes de
  tocar `worker/`.
- `docs/despliegue.md`: cómo se despliega en Cloudflare (Workers Builds, Previews,
  secretos, Logs) y cómo se desplegaba en Render. Al fusionar o al depurar un despliegue.
- `docs/modelo.md`: el modelo de liga (filtro de Kalman, tiros a puerta, temporada de antes
  de la anterior, media de liga, recién llegados, lo medido y lo probado). Antes de cambiar
  el modelo.
- `docs/champions.md`: cómo se predice la Champions y lo medido. Al tocar su cálculo.
- `docs/mercados-de-goles.md`: más/menos, ambos marcan, porterías a cero, cómo gana y
  marcadores (`ENCOGER_TOTAL`, `MENOS_CEROS`). Al tocar los mercados de goles.
- `docs/validacion.md`: el backtest por liga, `validacion.py` y la validación de la
  Champions. Al leer o cambiar la validación.
- `docs/afinado.md`: `afinar_liga.py` y `afinar_champions.py`. Al reajustar parámetros.
- `docs/bugs.md`: bugs ya encontrados y corregidos (no reabrir sin motivo nuevo). Antes de
  "arreglar" algo raro del modelo o de la API.
- `docs/tabla.md`: la tabla de cada liga y su proyección (servidor, simulación, zonas,
  medida). Al tocar la tabla.
- `docs/equipos.md`: la página de cada equipo y el cara a cara y la forma del detalle de
  un partido. Al tocar `equipos.js`, `previa.js` o esas vistas.
- `docs/resultados.md`: el historial de aciertos (`#/resultados`). Al tocarlo.
- `docs/porra.md`: la porra contra el modelo, los apodos y la clasificación. Al tocarla.
- `docs/compartir.md`: compartir, la imagen para historias y los favoritos. Al tocarlos.
- `docs/avisos.md`: los avisos de Mis equipos (Web Push, VAPID, topes). Al tocarlos.
- `docs/calendario.md`: el calendario `.ics` de Mis equipos. Al tocarlo.
- `docs/cuentas.md`: las cuentas (contraseñas, bloqueo, correo, Turnstile, sesiones,
  topes, freno por IP). Antes de tocar `cuentas.js` o la ventana de la cuenta.
- `docs/visitas.md`: el contador de visitas y su panel. Al añadir algo que contar.
- `docs/buscadores.md`: instalar como app, robots y sitemap, el texto ya escrito de cada
  página, datos estructurados, IndexNow y Search Console. Al tocar lo que ven los
  buscadores.
- `docs/privacidad.md`: la política de privacidad y cuándo cambiarla.
- `docs/seguridad.md`: secretos, cabeceras y CSP, lo revisado, dependencias y el riesgo
  que queda. Antes de añadir una dependencia, un secreto o algo de otro dominio.
- `docs/pruebas.md`: qué comprueba cada prueba (`test_paridad.py`, `pruebas/`, GitHub
  Actions y la vigilancia de `/salud`). Al añadir o cambiar pruebas.
- `docs/pendiente.md`: lo pendiente, por orden de lo que más mueve la aguja. Al decidir qué
  hacer después.

## Convenciones para seguir trabajando aquí

- Cualquier cambio al modelo de liga pasa por `afinar_liga.py`: se elige mirando
  solo las temporadas de ajuste (hasta 2020/21) y se juzga en las de prueba con
  el test pareado. Elegir y juzgar con los mismos partidos es lo que en sept 2026
  hacía que todo pareciera ruido o señal según el día. Los de la Champions, por
  `afinar_champions.py`.
- El modelo vive dos veces: `modelo.py`/`datos.py`/`validacion.py` (Python, lo que miden las
  herramientas de afinado) y `worker/` (lo que publica Cloudflare). Un cambio
  va en los dos y `python test_paridad.py` tiene que dar "todo igual", y
  `bash pruebas/e2e.sh`, 0 diferencias (GitHub los corre en cada PR).
- Al cambiar el modelo, subir `VERSION_MODELO` (en `modelo.py` y en
  `worker/config.js`): las fuerzas guardadas se recalculan, las predicciones de
  otra versión se rehacen en unos minutos (la web enseña las de antes mientras
  tanto) y la validación de Cloudflare, que D1 conserva, se repite sola.
- En el Worker, cada ejecución tiene 10 ms de CPU: nada de recorrer o parsear
  la semana entera en cada pasada sin medirlo antes (ver "Cloudflare: cómo
  funciona" en `docs/cloudflare.md`).
- Antes de depurar "la web no se actualiza", mirar primero qué versión está
  viva: Cloudflare → Deployments (y sus Logs).
- **Tipos sin TypeScript:** los archivos de `worker/` que empiezan por `// @ts-check` pasan
  `npm run tipos` (`tsc --noEmit -p jsconfig.json`, en la CI), con los tipos en JSDoc y sin
  tocar el código; para sumar uno, la cabecera y los JSDoc que pida. Si cambia
  `wrangler.jsonc` o se sube wrangler, `npx wrangler types` otra vez (ver "Tipos" en
  `docs/pruebas.md`).
- **Una tabla, columna o índice nuevo en D1:** `npx wrangler d1 migrations create
  pronosticos-bot <qué>` y escribir ahí el `CREATE TABLE IF NOT EXISTS`, el `ALTER TABLE ...
  ADD COLUMN` (con `DEFAULT` si es `NOT NULL`) o el `CREATE INDEX IF NOT EXISTS`; lo mismo en
  `ESQUEMA` de `worker/almacen.js` (la columna, dentro del `CREATE TABLE` de su tabla);
  `python pruebas/esquema.py` tiene que pasar, y `bash pruebas/e2e.sh`. En el panel no hay que
  hacer nada: al fusionar, Workers Builds aplica la migración antes de subir el código. Solo
  añadir: para quitar algo, primero el código que deja de usarlo y en otra PR la migración
  (ver "El esquema de D1, versionado" en `docs/cloudflare.md`).
- `modelo.py` no puede importar nada de red, disco, Flask ni hilos: es lo que importan las
  herramientas de afinado y las pruebas. Lo que pide datos va en `datos.py`, y lo de Flask,
  en `app.py`. Importar cualquiera de los tres no gasta cuota de la API.
