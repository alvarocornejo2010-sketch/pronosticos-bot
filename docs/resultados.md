# Historial de aciertos (oct 2026)

Parte del contexto de `pronosticos-bot`; el índice está en `CLAUDE.md`.

`#/resultados`: lo que dijo la web de cada partido, antes de empezar, contra lo que pasó, semana
a semana (de lunes a domingo, en hora de Lima). Antes solo se veían los 8 últimos (el tablero
Resultados); ahora todos, para quien quiera comprobar si la web acierta. Se llega desde ese
tablero ("Todos los resultados, semana a semana") y se comparte con `/resultados`.

- **Arriba, la semana:** en cuántos acertó el favorito frente a lo que esperaban sus propias
  probabilidades, en total y por tramo de confianza (claros, intermedios y reñidos, con el
  entero que enseña la web, como Últimos 7 días: `htmlCifraTramos` y `htmlFilaSem` son las
  mismas), y por liga; y los enlaces a la semana anterior y a la siguiente. Debajo, cada día con
  sus partidos, con la fila del tablero Resultados (`htmlFilaResultado`, con la hora en vez de la
  fecha): la casilla es lo que le dio a lo que pasó. Sin la cabecera de columnas de la tabla ni el
  orden Hora / Claros / Reñidos (`sinCabecera`, `sinOrden`): no van con nada de lo que enseña.
- **`/api/resultados`** (`worker/resultados.js`) da la última semana con resultados (o la anterior,
  si la última lleva menos de 10, `MIN_PARTIDOS_SEMANA`, y la anterior más: un lunes, la semana nueva
  tenía un partido y salía un "0 %" enorme que no decía nada; la nueva sigue a un clic), y
  `?semana=2026-10-26` cualquier otra (un día cualquiera lleva a su lunes); una sin resultados o
  mal escrita da 404 (`no_encontrado`, con la primera y la última que hay). Lleva los partidos
  (los campos del registro, `entradaDe`, más el id de cada equipo), lo sumado (`resumirSemana`:
  `[partidos, aciertos, esperados]` en total, por tramo y por liga; el favorito, el de la web,
  `favoritoDe`) y las semanas vecinas. Se monta en cada petición con dos consultas por el índice
  `resultados_por_fecha` (si falta, el "no such index" vuelve a pasar el `ESQUEMA`): la primera
  y la última semana (un salto del índice cada una) y los partidos de la pedida (unos 150 en una
  semana con todas las ligas). Menos de 1 ms de CPU, con ETag y 304. Solo cuenta lo publicado
  antes de empezar (`contado`), como el registro en vivo.
- **`/resultados` y `/resultados/2026-10-26`** son la web con su tarjeta ("Resultados: lo que
  dijo la web y lo que pasó", con lo sumado en la descripción) y su texto ya escrito
  (`textosResultados`): lo sumado, por tramo y por liga, cada día con sus partidos (enlazados a
  `/partido/123`) y las semanas vecinas. Entran en el sitemap y en IndexNow (ver "Buscadores" en `docs/buscadores.md`).
  Una semana sin resultados da la tarjeta de siempre, con `noindex`.
- **En Render** no existe (no hay registro): `/api/resultados` responde `no_disponible` y la web
  lo dice.
