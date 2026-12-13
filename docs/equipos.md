# Equipos y partidos

Parte del contexto de `pronosticos-bot`; el índice está en `CLAUDE.md`.

## Página de cada equipo (oct 2026)

Cada equipo tiene su página, `#/equipo/86` (el id de football-data). Se llega desde su
nombre en el detalle de un partido y en la tabla de su liga, y se comparte con
`/equipo/86`, que lleva su tarjeta (título "Real Madrid: próximos partidos y
pronóstico", su liga, su puesto y su próximo partido con el 1X2) y entra en el sitemap
(todos los equipos de las tablas): es lo que Google puede encontrar por el nombre de un
equipo. Para enlazarla, cada ficha lleva `local_id` y `visita_id` (`fichaBase` y
`_ficha_base`, en los dos lados: `/api/estado` sigue igual en Flask y en el Worker). Las
predicciones de antes se ponen al día solas: la base cambia y la ficha se rehace sin
recalcular, con la siguiente descarga de su calendario.

- **Arriba, su ficha:** escudo, liga, puesto, puntos y su balance, su forma ("Últimos de
  liga": los 5 últimos, G/E/P con el marcador; en tinta, no en colores de estado), Seguir
  y Compartir. La pestaña del navegador lleva el mismo título que su tarjeta. Debajo, "En la tabla": cuántas temporadas simuladas acaba en cada zona de
  su liga y sus puntos medios, con la simulación de la tabla (`simularPorTandas`, la
  misma semilla: los mismos números que en `#/liga/PD/tabla`), y "Cómo juega": cuánto
  marca y cuánto encaja frente a un equipo medio de su liga contra los mismos rivales
  (sus fuerzas del modelo, `fuerzaEquipo`, en %) y su puesto en las dos cosas.
- **Luego, sus próximos partidos** de la ventana, por su nombre (como Mis equipos), con
  las filas de siempre: se abren ahí mismo. Su cabecera no se queda fija (`.grupo.quieto`): se
  quedaba encima de "Lo que dijo la web". La página va sin la cabecera de columnas de la tabla.
- **Al final, lo que dijo la web** de sus últimos 6 partidos con resultado (de todas las
  competiciones; solo lo publicado antes de empezar, `contado`), con la fila del tablero
  Resultados (`htmlFilaResultado`): la casilla es lo que le dio a lo que pasó.
- **`/api/equipo/86`** (`worker/equipos.js`) se monta en cada petición, sin pedir nada a
  la API: la tabla de su liga (la que la contiene, buscada con `json_each` en los
  documentos `tabla:*`), sus fuerzas (`fuerzas`), lo jugado de esta temporada
  (`partidos_liga` `PD:actual`) y sus predicciones con resultado, por su nombre, con los
  dos índices. Menos de 1 ms de CPU y unas pocas filas leídas, con ETag y 304. Uno que no
  existe da 404. Un equipo que no está en ninguna tabla (de la Champions, de una liga
  fuera del plan) sale con su nombre del calendario y sin tabla ni fuerza.
- **Lo que no sabe:** la forma es solo de liga y de esta temporada (en las primeras
  jornadas, menos de 5); el puesto de su ataque y su defensa es entre los equipos de la
  tabla de hoy. En Render no hay tabla, fuerza ni registro: la página enseña solo sus
  partidos.

## Cara a cara y forma (dic 2026)

Dos bloques más en el detalle de cada partido, después de los mercados y antes de "Cómo se
calculó": **Forma en casa / fuera** (los 5 últimos partidos de liga del local en casa y de la
visita fuera, G/E/P con el marcador, con `htmlFormaEquipo`) y **Cara a cara** (los 6 últimos
enfrentamientos de liga entre los dos, en cualquier campo, con la fecha, quién jugó de local y
el marcador, y el resumen G-E-P del local de hoy).

- **`/api/previa/123`** (`worker/previa.js`) se monta en cada petición con lo que ya hay en D1,
  sin pedir nada a la API: el partido (`partidos`), las listas compactas de su liga de las tres
  temporadas del modelo (`partidos_liga` `PD:previa2`, `PD:previa` y `PD:actual`, solo las de
  `FORMATO_LISTAS`) y la tabla de esa liga (`tabla:PD`) para los nombres de los rivales. Unos
  30 KB de JSON, menos de 1 ms de CPU, con ETag y 304. Un partido que no está en la ventana da
  404. **No va en `/api/estado`** (ya pesa ~100 KB): la web lo pide solo al abrir el detalle,
  como mucho una vez cada 10 minutos por partido (`previas` y `cargarPrevia` en `app.js`).
- **En la Champions** la liga de cada equipo sale de las tablas (como en `equipos.js`): la forma
  de cada uno es la de su liga, y cara a cara solo si los dos son de la misma. Un equipo que no
  está en ninguna tabla se queda sin forma. Un bloque sin datos no se pinta.
- **Lo que no sabe:** solo partidos de liga, y solo los de las tres temporadas que guarda D1
  (sin la de antes de la anterior si la API no la da). Un rival que ya no está en la tabla de hoy
  (un descendido) sale sin nombre ("su rival").
- Lo prueban `pruebas/previa.py` (recalcula todo leyendo las listas de la D1 local) e
  `interfaz.mjs` (los bloques salen si hay datos y no si no). En Render, `no_disponible` y la web
  no enseña los bloques.
