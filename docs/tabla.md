# Tabla y proyección (oct 2026)

Parte del contexto de `pronosticos-bot`; el índice está en `CLAUDE.md`.

En cada liga, una tarjeta "Tabla" en la tira de días (justo después de "Todas")
lleva a `#/liga/PD/tabla`: la clasificación de football-data y, por equipo, sus
puntos al final de la temporada (de media) y en cuántas de las temporadas
simuladas acaba campeón, entre los cuatro primeros (en la Championship, en el
ascenso directo, los dos primeros) y en el descenso directo. Para la Champions no
hay (es un torneo).

- **El servidor** (`worker/tablas.js`) baja, por liga, la tabla
  (`/competitions/PD/standings`, unos KB) cada 12 h y lo que falta de la temporada
  (`/matches?status=SCHEDULED,TIMED,POSTPONED`, una respuesta grande) cada 24 h,
  y monta el documento `tabla:PD`: la tabla y cada partido que falta con sus goles
  esperados, de `calcularXgPartido` con las mismas fuerzas y la misma media de liga
  que los partidos de la semana (`tablas.py` comprueba que coinciden). Entra lo que
  falta y no había empezado 2 h 30 antes de bajar la tabla (lo que estaba en juego
  no está en ella), y los aplazados; los playoffs no (`soloLiga`). Es lo menos
  urgente: va en un paso propio del cron, `tablas`, solo en los minutos en que no
  toca ni actualizar ni validar y con la web al día, una liga y una petición por
  minuto (`tocaTablas`, `pasoTablas`; lo lee del documento `tablas_resumen`, uno
  más en los que el planificador lee cada minuto). Una tabla que falla no se vuelve
  a pedir hasta pasada una hora. Unas 27 peticiones al día. Desde cero, unos 18
  minutos libres para las 9 ligas.
- **La web** la simula (`simularPorTandas`, sección TABLA de `app.js`): 4.000
  temporadas, cada partido con dos Poisson de sus goles esperados, de 500 en 500
  para que la página responda (en un móvil, menos de medio segundo con 300
  partidos). Semilla fija (mulberry32 con la liga y las fechas de la tabla): los
  mismos datos dan los mismos números en cada visita. En empate a puntos cuenta la
  diferencia de goles y luego los goles a favor; algunas ligas desempatan antes por
  los enfrentamientos directos (lo dice la nota). Las zonas, en `ZONAS`
  (`worker/config.js`, reglas de 2025/26): bajan 3 en LaLiga, la Premier, la Serie A
  y la Championship, 2 directos en la Bundesliga, la Ligue 1, la Eredivisie y la
  Primeira (el 16 juega la promoción, no cuenta) y 4 en el Brasileirão. **Si cambia
  el reglamento de una liga, cambiarlas ahí.**
- Los % van en la escala de probabilidad de la web (oro), "<1" por debajo de 1 y
  "—" si no pasa nunca. Con el panel central estrecho, sin PJ ni DG y con las
  cabeceras abreviadas. Es una `<table>` de verdad, con `caption` y títulos de
  columna con su explicación (`abbr`).
- **Lo que no sabe:** cada equipo juega lo que le queda como dicen sus fuerzas de
  hoy, sin que cambien por el camino, y los desempates por enfrentamientos directos y
  las sanciones de puntos no entran.
- **Medida** (`python afinar_liga.py tabla`, oct 2026; con el modelo 7, nov 2026): 87
  temporadas completas de openfootball cortadas al 25, 50 y 75 % jugado, simuladas desde ahí
  como la web (las fuerzas y la media de liga del día del corte, 4.000 veces) y comparadas con
  cómo acabaron. Las zonas que enseña la web cuadran: de lo que daba entre un 10 y un 30 %
  pasó el 18.2 % (daba 18.5 de media), de 30 a 50, el 39.4 (39.3), de 50 a 70, el 58.9
  (59.9), de 70 a 90, el 78.1 (80.4) y de 90 a 99, el 95.8 (95.3). Lo más flojo: un descenso
  que daba entre 70 y 90 % pasó el 76.3 % (198 casos; con el modelo 6, el 71.9). Los puntos
  finales se desvían de la columna Proy. 6.4 de media con un cuarto de temporada jugado, 4.7 a
  la mitad y 3.2 con tres cuartos, sin sesgo; caen en el 10-90 % de las simulaciones el 74, 79
  y 81 % de las veces (con el modelo 6, 71, 77 y 80): con la temporada de más en el filtro, el
  principio ya casi no sale seguro de más. Se probó a mover la fuerza de cada equipo al azar
  en cada temporada simulada (lognormal, sigma de 0.03 a 0.15): con el modelo 6 ayudaba algo en
  el ajuste (0.08: -2.3 se en la log loss de las zonas) y nada en la prueba; con el 7, nada en
  ninguna (de -1.6 a +1.5 se). No se pone: la proyección se queda como estaba.
  La nota de la tabla en la web lo dice.
- Se cuenta en las visitas (`tabla`, por liga): "Tablas que más se abren".
