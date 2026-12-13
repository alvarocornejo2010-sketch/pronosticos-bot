# Herramientas de afinado

Parte del contexto de `pronosticos-bot`; el índice está en `CLAUDE.md`.

- `afinar_liga.py` (oct 2026; nov 2026, modelos 6 y 7) mide el modelo de liga de `modelo.py`
  frente a los modelos 6 y 5 y a bet365, por liga y por temporada, con test pareado de Brier y
  LogLoss (~1 min; todos frente a la misma base, la media de liga de `modelo.py` y `datos.py`), y con `afinar`
  busca los parámetros del filtro (y `K_LIGA`) en las temporadas de ajuste y los juzga en las de
  prueba (y luego `RHO_EMPATES`, `ENCOGER_TOTAL` y `MENOS_CEROS`); con
  `tabla`, la proyección de la tabla a mitad de temporadas pasadas (ver "Tabla y
  proyección" en `docs/tabla.md`); con `descensos`, de dónde parten los recién llegados (los que bajan de la
  Premier a la Championship y los que suben a cada liga, con su fuerza de verdad en su
  primera temporada). Baja ~120 ficheros de openfootball (sin token) a `openfootball_cache/`
  y casa los nombres entre temporadas, y los tiros a puerta y las cuotas de football-data.co.uk
  de un espejo en GitHub (xgabora/Club-Football-Match-Data-2000-2025, 45 MB, a
  `footballdata_cache/`), casados con openfootball por el cruce y el marcador (`_casar`, el
  99 % de los partidos). La evaluación usa las funciones de `modelo.py` y el recorrido de
  `validacion.py`; la búsqueda, una gemela incremental del mismo filtro (`_kalman`, que
  recorre cada temporada una vez), y al final comprueba que da lo mismo (0.00 de diferencia
  en 35.586 partidos). Los modelos 6 (`MODELO6`, con la gemela) y 5 (`_fuerzas_np`, `MODELO5`)
  viven aquí para comparar.
  Sustituye a `backtest.py`, `afinar.py` y `afinar_goles.py`, que medían el
  modelo de antes con LaLiga sola (y los dos primeros necesitaban el token).
- `afinar_champions.py` estima `FACTOR_LIGA`, `FACTOR_OTRA_LIGA`,
  `EXPONENTE_FUERZA_CHAMPIONS`, `ESCALA_CHAMPIONS` y `K_HISTORIAL_CHAMPIONS` con
  cuatro Champions (2022/23 a 2025/26, del repositorio `champions-league` de
  openfootball, en formato de texto) y las ligas nacionales de football.json, y
  compara modelos con validación cruzada y dejando fuera una temporada entera.
  Usa las funciones de `datos.py` y `modelo.py` (`historial_champions`, `calcular_xg_champions`),
  no una copia. Tampoco necesita token. Tarda ~1 minuto. Con `goles`, sus mercados de goles
  (ver "Mercados de goles" en `docs/mercados-de-goles.md`), en unos segundos.
