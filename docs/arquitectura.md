# Arquitectura

Parte del contexto de `pronosticos-bot`; el índice está en `CLAUDE.md`.

Lo que sigue describe `app.py`. El Worker hace lo mismo con otro ritmo y otro
almacén: ver "Cloudflare: cómo funciona" en `docs/cloudflare.md`.

**Actualización reanudable por presupuesto.** Cada pasada gasta como mucho
`PRESUPUESTO_REQUESTS` (40). Al agotarse, el estado queda en `parcial` y la
siguiente pasada continúa por los partidos más cercanos. Las predicciones se
conservan 24h. `MIN_MINUTOS_ACTUALIZACION` no aplica cuando el estado es
`parcial`: continuar no es rehacer trabajo.

**Planificador interno** (sustituyó a cron-job.org). Hilos que arrancan al
importar el módulo:

- keep-alive cada 9 min: pide `/salud` a sí mismo vía `RENDER_EXTERNAL_URL`.
  Render free duerme el servicio tras 15 min sin peticiones entrantes, y un hilo
  de fondo no cuenta como tráfico.
- actualizador cada 5 min: decide si toca actualizar y ejecuta. También lanza la
  validación la primera vez, pero solo cuando el calendario ya está `listo`:
  llenar la web es más urgente que medir el modelo y las dos cosas compiten por
  las mismas 10 peticiones/minuto.

En local viene desactivado por defecto (solo se activa si detecta
`RENDER_EXTERNAL_URL`), para que `afinar_liga.py`/`afinar_champions.py` puedan importar
`app.py` sin gastar cuota de la API.

**Coste:** el plan free da ~750h de instancia/mes por workspace (el mes tiene
~730h). Con el keep-alive el servicio va 24/7 y las consume casi todas. Cabe si
`pronosticos-bot` es el único servicio del workspace — un segundo servicio free
suspendería a ambos.

**Endpoints:** `/` (web), `/api/estado`, `/api/ligas` (qué ancla y qué media usa
cada liga, con cuántos partidos de hasta tres temporadas se ajustaron sus fuerzas
(`partidos_fuerzas`) y, en las 8 con tiros a puerta, con cuántos de ellos con tiros, el
exponente de sus fuerzas y si falló la última descarga del CSV), `/salud` (en Cloudflare, también las
pasadas muertas y los CSV de tiros que fallan: ver "Pruebas automáticas" en `docs/pruebas.md`, `vigilancia.yml`), `/actualizar?token=...&forzar=1`,
`/validar?token=...[&temporada=N]` (lanza el backtest), `/api/validacion` (su
resultado), `/api/registro` (el registro en vivo; en Render responde
`no_disponible`) y `/api/contar` (POST: los avisos de visita de la web; en Render
no hace nada). Solo en Cloudflare: `/visitas?token=...`, el panel de visitas, y
`/api/visitas?token=...`, lo mismo en JSON (ver "Visitas" en `docs/visitas.md`). Y `/partido/123`, la
web con la tarjeta de ese partido para compartir (en Render, la web sin tarjeta;
ver "Compartir y favoritos" en `docs/compartir.md`), y `/robots.txt` y `/sitemap.xml` para los buscadores
(ver "Instalable y buscadores" en `docs/buscadores.md`). Y las cuentas: `/api/cuenta` (la de la sesión;
en Render, `disponible: false`) y, solo en Cloudflare, `/api/cuenta/crear`,
`/entrar`, `/equipo`, `/contrasena`, `/correo`, `/usuario`, `/salir`, `/borrar` (POST),
`/datos` (ver "Cuentas" en `docs/cuentas.md`), `/porra` (GET y POST) y `/apodo` (POST), y `/api/porra/clasificacion` y `/porra`, la web con la tarjeta de la porra y su texto (en Render, la web sin ellos; ver "Porra contra el modelo" en `docs/porra.md`). Y `/api/tabla/PD`, la tabla de una liga y lo que le falta
de temporada (en Render, `no_disponible`; ver "Tabla y proyección" en `docs/tabla.md`). Y los avisos de
Mis equipos: `/api/avisos` (la clave pública VAPID; en Render, `disponible: false`) y,
solo en Cloudflare, `/api/avisos/alta` y `/api/avisos/baja` (POST; ver "Avisos de Mis
equipos" en `docs/avisos.md`). Y `/api/previa/123`, el cara a cara y la forma en casa / fuera de un partido (en Render,
`no_disponible`; ver "Cara a cara y forma" en `docs/equipos.md`). Y `/api/equipo/86`, la página de un equipo (en Render, `no_disponible`), y
`/equipo/86`, la web con su tarjeta (en Render, la web sin tarjeta; ver "Página de cada
equipo" en `docs/equipos.md`). Y el calendario de Mis equipos, solo en Cloudflare: `/api/calendario` (POST) y
`/calendario/<clave>.ics` (ver "Calendario de Mis equipos" en `docs/calendario.md`). Y `/privacidad`, la política
de privacidad (ver "Privacidad" en `docs/privacidad.md`). Y `/liga/PD`, la web con la tarjeta y el texto de una liga
(en Render, la web sin ellos; ver "Buscadores" en `docs/buscadores.md`), y `/0929ae0a00d11dc89eade75a541f841f.txt`, la
clave de IndexNow (un archivo de `public/`). Y el historial de aciertos: `/api/resultados[?semana=
2026-10-26]` (en Render, `no_disponible`) y `/resultados[/2026-10-26]`, la web con su tarjeta y su
texto (en Render, la web sin ellos; ver "Historial de aciertos" en `docs/resultados.md`).

**Efecto secundario de cada deploy:** el disco de Render free es efímero, cada
deploy borra `cache.json` y `data.json`. La web dice "Todavía no hay datos"
hasta la primera actualización, que el planificador lanza sola unos 20 s
después de arrancar y que paga el coste completo de API porque la caché está
vacía. Desde nov 2026 (modelo 7) eso son unas 55 peticiones: por liga, su calendario,
la temporada anterior, la de antes y lo jugado de esta (de ahí salen las fuerzas de
todos sus equipos), y para la Champions lo mismo (sin la de antes) más la liga de los
equipos que no salen en ningún calendario. Dos pasadas de 40: la web se llena en unos
10 minutos (antes eran ~220 peticiones, dos por equipo, y ~55 minutos). Más los 24 CSV de
los tiros a puerta (tres por liga, de football-data.co.uk), que no gastan peticiones de la API.
`/actualizar?token=...&forzar=1` no acelera
esto: sirve para rehacer una pasada antes de `MIN_MINUTOS_ACTUALIZACION`
(25 min) y para volver a bajar el calendario ignorando la caché.

En Cloudflare no pasa: D1 sobrevive a los despliegues y la web solo arranca
vacía la primera vez (unos 40 min hasta llenarse). La web sabe en cuál de los
dos está (`plataforma: "cloudflare"` en `/api/estado`) y explica cada caso.
