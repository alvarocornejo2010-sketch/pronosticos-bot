# Porra contra el modelo (nov 2026)

Parte del contexto de `pronosticos-bot`; el índice está en `CLAUDE.md`.

Un juego gratis, sin dinero ni premios: con la cuenta abierta, cada uno elige 1, X o 2 en los
partidos que aún no han empezado y luego ve en cuántos acertó frente a la web en esos mismos
partidos. Lo que elige cada uno solo lo ve él; desde el 3 nov 2026 hay una clasificación, en la que
sale solo quien elige un apodo (ver más abajo).

- **En la web** (sección PORRA de `app.js`): en el detalle de cada partido por jugar, "Tu
  pronóstico", tres botones (1 con el local, X empate, 2 con el visitante; con el panel central de
  menos de 560px, uno debajo de otro: en tres columnas el 3 nov no cabía "Real Madrid" a 390px); tocar
  el elegido lo quita. Se ve en el acto y, si el servidor no lo acepta, vuelve atrás y lo dice. Sin cuenta,
  una invitación a entrar o crearla. `#/porra` ("Tu porra", también en el tablero de Ligas con la
  cuenta abierta): lo sumado ("Acertaste 7 de 12; la web, en esos mismos, 6"), los partidos por
  jugar ya elegidos ("Por jugar", las filas de siempre) y los ya jugados, con su propia cabecera ("Ya
  jugados": si no, la de "Por jugar" se quedaba pegada encima) y la fila del tablero Resultados
  (`htmlFilaResultado`, con lo que eligió y lo que dijo la web, cada cosa en su línea: en una sola
  se cortaba en el móvil; y si los dos nombres no caben, el visitante baja a otra línea, en esa fila
  en todas partes: "Sassu… 2–4 Fiorent…" no decía quién jugó). Lo elegido se marca en la fila de cada partido, en todas las vistas, con
  un recuadro blanco en su casilla (`.c-p.mia`; el blanco marca lo elegido), y su etiqueta lo dice.
  Se pide al entrar y cada 10 minutos con la vista abierta.
- **En el Worker** (`worker/porra.js`, rutas en `cuentas.js`): `GET /api/cuenta/porra` da lo
  elegido en los partidos por jugar, lo sumado y los 30 últimos jugados; `POST` con `{id, signo}`
  (null lo quita) guarda o cambia una fila de la tabla `porra` (cuenta, partido, signo, cuándo).
  Solo se puede elegir en un partido que aún está en la ventana, no ha empezado y tiene el
  pronóstico de la web publicado (si no, no hay con qué comparar); cada elección cuenta en el
  tope de escrituras de las cuentas (`MAX_ESCRITURAS_CUENTAS_DIA`). La web juega con su favorito
  (`favoritoDe`: el mayor, y si empatan, el primero), y solo cuentan los partidos con el
  pronóstico publicado antes de empezar (`resultados.contado`), los del registro en vivo. Lo
  sumado se cuenta al pedirlo, con lo que ya hay en `resultados`: cero peticiones a la API y
  nada en el cron.
- **Datos:** la descarga de "Mi cuenta" lleva lo elegido (`porra`) y borrar la cuenta lo borra.
  La política de privacidad lo dice. En el panel de visitas, cuántas cuentas juegan y cuántos
  partidos se eligieron en la semana.
- **La clasificación** (nov 2026, `#/porra`, también sin cuenta): quien quiere sale con un **apodo**
  (tabla `apodos`: cuenta, el apodo como lo escribió, su clave y desde cuándo; `POST /api/cuenta/apodo`
  con `{apodo}`, null lo quita). El apodo no es el usuario: el usuario sirve para entrar y no se enseña
  a nadie (enseñarlo dejaría a cualquiera bloquear esa cuenta probando contraseñas), así que uno igual
  a su usuario no vale. De 3 a 20 letras (con tildes y ñ), números, espacios, punto o guion; su clave
  (sin tildes, mayúsculas ni signos, `claveApodo`) no se repite entre cuentas (índice único
  `apodos_por_clave`; repetido da 409) y no puede llevar unos pocos insultos ni hacerse pasar por la web
  (`PROHIBIDOS`, en `porra.js`). Para quitar uno a mano: `DELETE FROM apodos WHERE clave = '...'` en D1.
  `GET /api/porra/clasificacion?periodo=semana|pasada|siempre` (pública, con ETag) cuenta en D1, con una
  consulta, los partidos terminados de cada uno con apodo (solo `contado`) en el periodo: jugados, sus
  aciertos y los de la web en esos mismos (su favorito, en SQL como `favoritoDe`; `porra.py` comprueba que
  coincide con lo sumado de Tu porra), por aciertos y, con los mismos, menos partidos jugados (comparten
  puesto si empatan en las dos cosas). Los 100 primeros. Las semanas, de lunes a domingo en hora de Lima.
  Contarla lee todas las elecciones del periodo, así que se guarda en el documento
  `clasificacion:<periodo>` `MINUTOS_CLASIFICACION` (10) minutos: pedirla es leer una fila. Poner,
  cambiar o quitar un apodo la tira, para verse al momento. La web la pide al abrir `#/porra` y cada 10
  minutos con la vista abierta; marca la fila propia ("(tú)"), con el apodo entero (en dos líneas si
  hace falta) y, debajo, el formulario del apodo (uno que no se acepta, repetido por ejemplo, se queda en el
  campo con el error, para corregirlo). Un lunes,
  "Esta semana" aún no tiene nada: si nadie eligió periodo, sale la "Semana pasada". Sin cuenta, `#/porra` ("La
  porra") enseña la invitación y la clasificación, y el detalle de cada partido enlaza con ella. La
  descarga de datos lleva el apodo y borrar la cuenta lo borra; la política de privacidad dice que el
  apodo y los aciertos los ve cualquiera. En el panel de visitas, cuántos salen. En Render,
  `/api/porra/clasificacion` responde `no_disponible`.
- **Que se sepa que existe** (4 nov 2026: una sola cuenta jugaba y nadie salía en la clasificación;
  sin cuenta, la porra solo aparecía en el detalle de un partido). En el tablero de Ligas, "La porra"
  ("Juega contra la web") también sin cuenta (con ella, "Tu porra", como antes), y en la tira de ligas
  del móvil, después de Mis equipos (`filaPorra`, `chipPorra`). En Panorama, después de Los más claros,
  el tablero **La porra** (`htmlTableroPorra`): qué es, lo suyo con la cuenta abierta, los tres
  primeros de la clasificación (esta semana; sin nadie, la pasada, y si no, desde siempre: la misma
  tabla de `#/porra`, `htmlTablaClasif`) y el enlace a `#/porra`. Lo pide al pintar Panorama, como
  mucho una vez cada 10 minutos por periodo, con ETag (en el servidor, leer una fila). **Compartir**
  en Tu porra y en la invitación sin cuenta (`compartirPorra`): "En la porra contra la web acerté 7 de
  12; la web, 6. ¿Le ganas?" (o la invitación, sin partidos terminados) y el enlace a **`/porra`**,
  la web con su tarjeta ("La porra: juega contra la web") y su texto ya escrito (`paginaPorra` y
  `textosPorra` en `porra.js`): qué es y la clasificación, los 10 primeros de la primera que tenga a
  alguien, con los apodos escapados; en el sitemap. En las visitas, las llegadas por `/porra` van con
  las demás (`enlace`, `porra`) y las veces que se pulsa su Compartir, aparte (`compartir_porra`).
