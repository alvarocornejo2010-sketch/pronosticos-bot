# Despliegue

Parte del contexto de `pronosticos-bot`; el índice está en `CLAUDE.md`.

## Cloudflare: cómo se despliega

Workers Builds, conectado al repo de GitHub desde el panel (Workers & Pages →
Create → Import a repository): **un push a `main` despliega solo**, con
`npx wrangler d1 migrations apply pronosticos-bot --remote && npx wrangler deploy` (sin
comando de build; antes de dic 2026, `npx wrangler deploy` a secas).
- **Las migraciones primero** (ver "El esquema de D1, versionado" en `docs/cloudflare.md`):
  si una falla, se deshace esa migración y no se sube el código, y la web sigue con el de
  antes. Sin terminal (como en Workers Builds), wrangler no pregunta ("Using fallback value
  in non-interactive context: yes") y no hace ninguna copia de la base antes de aplicar: si
  hiciera falta volver atrás, Time Travel de D1 guarda los últimos 7 días. Desde la 4.165.0
  hay además `--force`, que se salta la pregunta a propósito; no hace falta ponerlo (sin
  terminal la respuesta ya es sí), y comprobado en dic 2026 que con la 4.171.0 se porta igual
  que con la 4.153.0.
- **Dónde se cambia:** Workers & Pages → `pronosticos-bot` → Settings → Build →
  "Deploy command". Si la build falla con un error de autenticación (código 10000), el token
  de la build (en esa misma pantalla, "API token") necesita permiso de D1: Edit. El Worker del panel tiene que
llamarse `pronosticos-bot`, como `name` en `wrangler.jsonc`, o el build falla.
La base D1 va enlazada por su id en `wrangler.jsonc`; el cron, también ahí.

**Sin mapa del código** (`upload_source_maps: false` en `wrangler.jsonc`, nov 2026).
Desde la 4.150.0, `wrangler deploy` sube además por defecto el mapa del código (source
map, unos 550 KB con el código de `worker/`), con el que Cloudflare traduce en los Logs
las líneas de los errores sin atrapar, después de que corra el Worker (según su
documentación, sin gastar CPU ni contar en el tamaño). Aquí no aporta: los errores se
atrapan y los escribe el propio Worker (`console.error` con `e.stack`), y esos no se
traducen. Con `false`, el despliegue sube lo mismo que con la 4.149.0. Si algún día hace
falta ver en los Logs la línea de `worker/` de un error sin atrapar, quitar esa línea. Desde
la 4.171.0 wrangler solo sube el mapa por defecto si el Worker tiene `observability`
activado, y aquí lo está (`wrangler.jsonc`), así que `false` sigue haciendo falta.

**Builds de las otras ramas: hay que desactivarlos** (Settings → Build → Branch
control → desmarcar "Enable Preview Builds"). Un Worker creado desde el 22 sept
2026 compila las ramas que no son `main` como Worker Previews (`npx wrangler
preview`), que exige un bloque `previews` en `wrangler.jsonc`. Mientras sigan
activos, el check "Workers Builds: pronosticos-bot" de cada PR sale en rojo
aunque producción despliegue bien: no es un fallo de la PR. No se añade el
bloque a propósito: cada rama tendría una URL pública propia, sin la base ni los
secretos (la página saldría rota), y el proyecto evita URLs de más
(`preview_urls: false`). Los checks de las PR salen de GitHub Actions (ver
"Pruebas automáticas" en `docs/pruebas.md`).

**Ojo al comprobar un despliegue por GitHub** (20 nov 2026): después de fusionar, la
rama de trabajo se vuelve a poner en `main` y se empuja; ese push lanza una build de
Preview del mismo commit, que falla y deja su check rojo **en el commit de `main`**. La
lista de checks de un commit enseña por defecto solo el último de cada nombre, así que
parece que falló el despliegue. Para verlos todos: `gh api
repos/alvarocornejo2010-sketch/pronosticos-bot/commits/<sha>/check-runs?filter=all`. El
de producción es el primero (empezó al fusionar) y tiene que acabar en `success`; el rojo
de un minuto después es el de la rama.

Secretos, en el panel (Settings → Variables and Secrets, tipo Secret):
`FOOTBALL_DATA_TOKEN` y `UPDATE_SECRET`, los mismos valores que en Render →
Environment, y las dos claves de Turnstile (`TURNSTILE_SITEKEY` y
`TURNSTILE_SECRET`, ver "Cuentas" en `docs/cuentas.md`). Sin el token, la web lo dice ("Falta el secreto
FOOTBALL_DATA_TOKEN...") y en cuanto se pone, el siguiente minuto arranca.

Para ver qué pasa: Workers & Pages → `pronosticos-bot` → Deployments (qué
versión está viva) y Logs (cada pasada escribe una línea con lo que hizo:
`{"tarea":"actualizar","estado":...,"peticiones":6,"kb":180,"muertes":0}`).
`muertes` mayor que 0 quiere decir que alguna pasada se pasó de CPU.

**Render y Cloudflare no pueden ir los dos a la vez**: usan el mismo token y
juntos se pasarían de 10 peticiones por minuto. Render está suspendido desde el
18 oct 2026 y no va a volver. Desde dic 2026 `app.py` ya no tiene ni planificador ni
`REDIRIGIR_A` (la variable que mandaba cada petición a la misma ruta de Cloudflare, 302):
reanudado tal cual, Render no se llenaría solo ni llevaría a la web nueva.

## Render: cómo se despliega

**Suspendido desde el 18 oct 2026**: un push a `main` ya no despliega nada ahí
y la dirección de Render no responde, y no va a volver. Lo que sigue es cómo
funcionaba, para la historia: desde dic 2026 `app.py` es solo una capa de Flask encima de
`datos.py`, sin planificador ni `/actualizar` (ver "Arquitectura" en `docs/arquitectura.md`).

Configuración del servicio `pronosticos-bot` (`srv-da749a2d0e5s73d8iuvg`),
consultada en la API de Render (sept 2026):

```
autoDeploy: yes    autoDeployTrigger: commit    branch: main    rootDir: (vacío)
```

**Un push a `main` despliega solo**, normalmente en menos de un minuto.
**Un push a cualquier otra rama no despliega nada**: si el trabajo está en una
rama con su pull request abierta, hay que mergear a `main` primero. La pestaña
Events del panel no sirve para saber si el auto-deploy funciona: ahí los
deploys manuales se leen fácil y los automáticos pasan desapercibidos.

Cómo comprobarlo en 5 segundos: Render → Events, comparar el hash del último
"Deploy live" con `git log --oneline -1 main`. Si no coinciden, mira primero en
qué rama está tu commit.

Después de cada deploy el disco arranca vacío y la web se llena sola en unos
minutos (ver "Efecto secundario de cada deploy" en `docs/arquitectura.md`). Para rehacer una pasada a
mano se usaba `/actualizar?token=...&forzar=1` con el valor de `UPDATE_SECRET` (Render →
Environment), quitado en dic 2026.
