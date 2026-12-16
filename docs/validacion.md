# Validación

Parte del contexto de `pronosticos-bot`; el índice está en `CLAUDE.md`.

**Por liga** (`afinar_liga.py`, nov 2026, temporadas de prueba 2021/22 a 2025/26, cada
partido solo con lo de antes): skill del 1X2 frente a la base "equipo medio" (con la media de
liga del modelo 7), el modelo 6 y el 7, y el test pareado de Brier entre los dos en errores
estándar (se):

```
Liga            partidos   modelo 6   modelo 7
LaLiga            1.890     +9.11%     +9.48%   (-3.0 se)
Premier           1.900    +10.42%    +10.57%   (-0.9 se)
Bundesliga        1.530     +8.65%     +8.77%   (-0.6 se)
Serie A           1.890    +10.88%    +11.18%   (-2.5 se)
Ligue 1           1.677     +8.06%     +8.41%   (-2.0 se)
Eredivisie        1.529    +12.90%    +12.78%   (+0.6 se)
Primeira Liga     1.530    +16.62%    +16.92%   (-2.8 se)
Championship      2.760     +3.16%     +3.23%   (-0.7 se)
Brasileirão         657     +2.75%     +2.90%   (-1.1 se)   (2020 y 2026; sin tiros)
```

Con el modelo de antes de oct 2026 (los últimos 20 partidos de cada equipo) la prueba
daba de +0.7 % (Championship) a +12.0 % (Primeira).

- **La Championship y el Brasileirão siguen siendo los que menos aportan.** Son
  las ligas más igualadas (desviación típica de puntos por partido entre
  equipos ~0.35, frente a 0.45-0.58 de las demás), y el skill va en la misma
  dirección que la igualdad: las más desiguales (Eredivisie, Primeira) son las
  más previsibles. La Championship ya gana a la base (+3.2%; con el modelo de antes de
  oct 2026, +0.7%; los descendidos de la Premier con su propio prior suman 0.2 de eso).
- **El Brasileirão no se puede medir bien con estos datos:** openfootball solo
  tiene 2019, 2020, 2025 y 2026. La validación de la app (`/api/validacion`) lo
  mide con la temporada completa y la anterior de football-data.
- En la Championship se quitan los playoffs de ascenso: no son liga, y
  openfootball los escribe de tres formas distintas según la temporada (solo
  vale `round` con "Matchday"). En la app, desde el modelo 3, también
  (`solo_liga`, ver "El modelo" en `docs/modelo.md`).

`validacion.py` corre ese mismo backtest walk-forward con el modelo que se publica
(`validacion.correr_validacion()`, resultado en `validacion.json`, que sirve `/api/validacion`;
en Cloudflare lo hace `worker/validacion.js`, lanzado por su cron o por `/validar` (con el secreto en la cabecera)): importa
`ajustar_fuerzas`, `calcular_xg_partido`, `calcular_poisson` y
`mercados_de_goles` de `modelo` (y las descargas, de `datos`) en vez de reimplementarlos, para no validar una
copia desincronizada del modelo desplegado. Recorre la temporada día a día: las
fuerzas de cada día salen del filtro con las dos temporadas de antes (la de antes de la
anterior si la API la da, como en producción) y lo jugado en días anteriores, con los tiros a
puerta de esas temporadas (`_con_tiros`, como en producción; el CSV de cada una se baja
una vez y queda en `validacion_cache/PD_2025_tiros.json`).
Además del 1X2 mide más de 2.5 y ambos marcan (`mercados` en el resultado) contra
la misma base "equipo medio". Cuesta 3
peticiones por liga y solo la primera vez — las temporadas terminadas no cambian,
así que quedan cacheadas en disco.

**La Champions** (oct 2026, `validar_champions` y `ValidacionChampions`): sus dos
temporadas se bajan antes que las ligas (todos los partidos, con los goles a los 90
minutos, `goles_90`), y cada liga, al recorrer su temporada, apunta la fuerza de sus
equipos de Champions antes de cada día de Champions (`fotos`: la de `fuerza_equipo` con
lo jugado hasta el día anterior; los días después del último de liga, con la temporada
entera). Luego se recorre la Champions día a día como `fuerzas_champions` en producción:
esa fuerza atenuada, el nivel de la liga en la que jugó cada equipo esa temporada (la
primera en el orden de `LIGAS`; uno de fuera del plan cuenta como `FACTOR_OTRA_LIGA`), su
historial de Champions (el de la temporada anterior y el de esta hasta el día anterior) y
la media de la Champions anclada en la anterior. Una liga sin temporada deja a sus equipos
con fuerza 1. Sale con la misma forma que una liga (`ligas.CL` y `resumen.CL`). En el Worker
no cuesta CPU de más: las fotos se apuntan en los pasos de cada liga (sin ajustes nuevos,
salvo uno al final de la liga si quedan días de Champions después) y la Champions va de
15 en 15 partidos, sin ajustar nada. `FORMATO_VALIDACION` (2, `worker/config.js`): una
validación de otro formato se repite como una de otro modelo, para que la de producción,
sin la Champions, se rehaga sola. `test_paridad.py` compara la Champions de los dos lados,
también por tramos guardando y retomando.
