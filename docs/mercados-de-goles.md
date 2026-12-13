# Mercados de goles — `ENCOGER_TOTAL = 0.6` (modelo 4) y `MENOS_CEROS = 0.02` (modelo 5, oct 2026)

Parte del contexto de `pronosticos-bot`; el índice está en `CLAUDE.md`.

Más/menos, ambos marcan, porterías a cero, cómo gana (por 2 o más y sin recibir
gol) y marcadores salen de `mercados_de_goles`, no de `calcular_poisson`: todos de
una misma rejilla de marcadores, así que no se contradicen entre sí. El 1X2 no
cambió ni en el código. La rejilla usa el **total** de goles esperados acercado a
la media de la liga, en lineal, y el reparto entre los dos equipos del 1X2:

```
total' = media + 0.6 · (xg_local + xg_visita − media)      (media = avg_local + avg_visita)
goles de cada equipo = sus goles esperados · total' / (xg_local + xg_visita)
```

Por qué: con los goles esperados tal cual, el modelo exagera cuántos goles habrá.
Donde daba 27% de "más de 2.5" pasó un 42%, y donde daba 74% pasó un 62%: el orden
lo acierta, la magnitud no. Pero no exagera quién los marca: los mercados que
dependen del reparto (porterías a cero, por cuánto gana) salían mejor con los
goles esperados tal cual. Acercar solo el total arregla lo uno sin estropear lo
otro.

**Elegido como manda la regla** (`afinar_liga.py`, 35.586 partidos): t de 0.3 a 1.0
en las temporadas de ajuste por la log loss del marcador exacto (resume toda la
rejilla): 0.6. Juzgado en las de prueba frente al modelo 3 (que acercaba cada
equipo por separado en escala logarítmica, `media · (xg/media)^0.5`), diferencia
de Brier por partido y test pareado:

```
mercado            modelo 3 -> 4 (skill, prueba)   diferencia
más de 1.5         +0.61% -> +0.71%                -0.00017 (-2.7 se)
más de 2.5         +1.17% -> +1.48%                -0.00077 (-6.1 se)
más de 3.5         +1.13% -> +1.40%                -0.00058 (-4.3 se)
ambos marcan       +0.70% -> +0.68%                +0.00006 (+0.2 se)
portería a cero L  +3.71% -> +4.70%                -0.00207 (-5.4 se)
portería a cero V  +3.96% -> +5.23%                -0.00223 (-6.9 se)
marcador (log loss)                                -0.02785 (-15.3 se)
gana por 2+ L / V  +10.80% / +8.87%   (nuevos)
sin recibir gol    +6.15% / +6.22%    (nuevos)
```

Mejor más de 2.5 en las seis temporadas de prueba. La rejilla del 1X2 con este
total no mejora el 1X2 (+0.8 se en la prueba), así que el 1X2 sigue con los goles
esperados tal cual. Se probaron también, en las mismas temporadas: acercar cada
equipo por separado en lineal (0.6: igual en el total, peor en ambos marcan, +4.1
se) y elegir una rejilla por mercado (lineal para el total, logarítmica para ambos
marcan, sin acercar para las porterías): ganaba un poco en ambos marcan, pero con
números que se contradicen a la vista (en el 7% de los partidos "ambos marcan: no"
salía por debajo de la portería a cero de uno de los dos). La de ahora gana a las
dos o empata en todos los mercados.

**Cómo gana** (oct 2026): "gana por 2 o más" (`prob_gana2_local`/`_visita`) y "gana
sin recibir gol" (`prob_gana_cero_local`/`_visita`), de la misma rejilla. Se
predicen casi tan bien como el 1X2 (dependen de quién es mejor, no de cuántos goles
habrá). La web no los deja pasar del entero con que gana ese equipo en la tabla:
salen de otra rejilla que el 1X2 y en 35.000 partidos no pasaba ni una vez, pero
así no se contradicen nunca.

**El 0 de cada equipo, algo más bajo: `MENOS_CEROS = 0.02` (modelo 5, oct 2026).** Con
el modelo 4 las porterías a cero salían altas (31.1% predicho frente a 30.1% real en la
prueba, y 24.1 frente a 22.7) y ambos marcan bajo (52.1 frente a 53.6): en todo caso,
demasiados partidos en que un equipo no marca. En la rejilla de los mercados de goles,
la probabilidad de que cada equipo marque 0 baja un 2% y lo que pierde se reparte entre
1, 2, 3... goles en proporción (`_menos_ceros` y `menosCeros`). Elegido en las temporadas
de ajuste por la log loss del marcador exacto (de 0 a 0.12: el mínimo, plano entre 0.02 y
0.025; -0.00026, -1.9 se) y juzgado en las de prueba frente al modelo 4:

```
mercado            diferencia de Brier (prueba)    predicho con 5 (real)
marcador (log loss)   -0.00056 (-3.7 se)
más de 2.5            -0.00009 (-2.3 se)          51.9 (52.5)
ambos marcan          -0.00021 (-3.1 se)          52.9 (53.6)
portería a cero L/V   -0.00012 / -0.00011 (-2.3 / -2.8 se)   30.5 (30.1) / 23.6 (22.7)
más de 1.5 y 3.5, gana por 2+ y sin recibir gol: iguales o algo mejor (de +0.1 a -2.1 se)
```

Mejor en 12 de las 16 temporadas y en las 8 ligas de la prueba. Es poco: un décimo de
lo que ganó `ENCOGER_TOTAL`, y el sesgo no se va del todo. Probado también y peor en el
ajuste: otra corrección de Dixon-Coles para los mercados de goles (rho de -0.15 a +0.10,
lo mejor es el -0.05 del 1X2), subir el total de goles un 1-4%, bajar el 0 sin cambiar la
media de goles de cada equipo y bajarlo solo al local o solo al visitante. `goles_total`
sigue siendo la suma de los goles esperados acercados, sin este cambio (~1% menos que la
media de la rejilla). `python afinar_liga.py afinar` repite la búsqueda.

**En la Champions** (`python afinar_champions.py goles`, oct 2026): la misma rejilla, con los
mismos `ENCOGER_TOTAL` y `MENOS_CEROS`, medida en las cuatro Champions de openfootball (628
partidos, con los goles esperados de la fórmula y las constantes de `modelo.py`). Frente a la base
"equipo medio": más de 1.5 +1.3 %, más de 2.5 +3.1 %, más de 3.5 +2.4 %, ambos marcan +2.2 %,
porterías a cero +7.2 / +5.5 %, gana por 2 o más +18.8 / +15.7 %, gana sin recibir gol +7.5 /
+6.2 % y el marcador -0.22 de log loss (-7.9 se): algo mejor que en las ligas, porque en la
Champions los niveles están más separados. Los dos valores sirven: elegidos dejando fuera una
temporada entera cada vez (t de 0.3 a 1.0 y z de -0.06 a 0.06; negativo es más ceros, y es
lo que eligen las cuatro veces), juzgados en la que queda fuera no ganan a los de las ligas
(-0.0002 ± 0.0033 de log loss del marcador, -0.1 se), y los goles esperados tal cual tampoco
(+0.2 se). Lo que más se desvía: ambos marcan da 57.8 % y pasó un 53.7 %, y la portería a cero del
local da 27.7 y pasó 31.7 (unos 2 se cada uno, con 628 partidos). Ojo: la escala y los niveles
de la Champions se ajustaron con estos mismos partidos, así que estos skills son algo
optimistas; la validación de la app mide la temporada terminada con los datos de
football-data (fila UCL de Fiabilidad medida y la nota de goles de cada partido de Champions). Con el modelo 6 (nov 2026), casi igual: más de 2.5 +2.9 %, ambos marcan +2.6 %, porterías a
cero +7.9 / +5.6 %, gana por 2 o más +19.1 / +15.6 % y el marcador -0.22 de log loss (-8.1 se);
elegidos dejando fuera una temporada, `ENCOGER_TOTAL` y `MENOS_CEROS` propios no ganan a los de las
ligas (-0.7 se). Con el modelo 7, más de 2.5 +3.3 %, ambos marcan +2.0 %, porterías a cero +7.8 /
+5.6 %, gana por 2 o más +19.5 / +15.8 % y el marcador -0.23 de log loss (-8.0 se); propios,
tampoco ganan (-0.6 se). En las ligas, con el modelo 7: más de 2.5 de +1.77 a +1.87 % frente
al modelo 6 (-1.9 se), ambos marcan de +1.03 a +1.06 % (-0.6 se) y el marcador -3.9 se.

**Lo que queda:** la ganancia en el total sigue siendo pequeña frente al ~9% del 1X2: con
solo goles marcados y encajados, cuántos goles habrá apenas se predice mejor que con
la media de la liga. La web lo dice en el detalle de cada partido y en el panel
Fiabilidad. No vender esos números como el 1X2.

Historia: hasta oct 2026 (modelos 1 a 3), cada equipo por separado en escala
logarítmica (`ENCOGER_GOLES`): 0.3 con el modelo de antes (+0.46% en más de 2.5 y
+0.23% en ambos marcan, en la prueba) y 0.5 con las fuerzas ajustadas por rival.

**Mismos números en el Worker:** los tres marcadores más probables se eligen igual
en los dos lados (`_tres_mejores` y `mercadosDeGoles`). Con el total acercado y el
reparto intacto, dos equipos con goles esperados en una proporción exacta (1.00 y
2.00) dan marcadores con la misma probabilidad, que Python y JavaScript calculan
con una diferencia en el último bit; por debajo de 1e-9 (relativo) cuentan como
empate, y va primero el que deja al visitante con menos goles (el 1-0 antes que el
0-1). Sin eso `test_paridad.py` daba 16 marcadores cambiados de sitio.
