# El modelo

Parte del contexto de `pronosticos-bot`; el índice está en `CLAUDE.md`.

## El modelo (modelo 7, nov 2026)

**Fuerzas: un filtro de Kalman con los goles y los tiros a puerta** (`ajustar_fuerzas`,
`obtener_fuerzas_liga`). Cada equipo tiene un ataque y una defensa (1 = equipo medio de su
liga) y los goles esperados de un partido son media de la liga (en casa o fuera,
`obtener_promedio_liga`) × ataque propio × defensa del rival. El filtro recorre TODOS los
partidos de liga de la temporada de antes de la anterior (desde el modelo 7, ver más abajo),
de la anterior y lo jugado de esta, en orden, cada uno con la media de goles de su temporada,
y sigue el logaritmo de cada fuerza con su varianza (lo poco o mucho que se sabe de ella):

- la varianza crece `KALMAN_DERIVA` (5e-5) por cada día sin jugar, y `KALMAN_TEMPORADA`
  (0.01) al empezar cada temporada: la fuerza de un equipo cambia con el tiempo;
- de cada partido se observa, de cada lado, **la mitad de sus goles y la mitad de lo que
  valen sus tiros a puerta** (`PESO_TIROS` = 0.5: sus tiros a puerta por los goles que da
  cada uno en esa liga la temporada anterior, en casa y fuera). Los tiros a puerta tienen
  mucho menos azar que los goles. Un partido sin tiros cuenta solo con sus goles;
- ataque y defensa se corrigen con lo observado menos lo esperado, cada uno en proporción
  a su varianza (un paso de Newton de la verosimilitud de Poisson, con la varianza de las
  dos fuerzas que intervienen: la del ataque de uno y la de la defensa del otro), y su
  varianza baja;
- un equipo de las temporadas pasadas parte de 1 con varianza `KALMAN_INICIO` (0.08); uno
  que no estaba la anterior (ni la de antes), de `prior_recien_llegado` (ver "Recién
  llegados") con `KALMAN_NUEVO` (0.06), que sabe más: el prior de un ascendido acierta
  bastante;
- al final, cada fuerza se eleva a 1 + (`EXPONENTE_FUERZAS` − 1) × la parte de los
  partidos que traen tiros (1.2 con todos, 1 sin ninguno). Con tiros, el filtro quedaba
  corto de confianza (sus favoritos del 70-80 % ganaban el 79 %); sin ellos, no.

**La temporada de antes de la anterior** (modelo 7, `obtener_previa2_liga`, en `partidos_liga`
`PD:previa2`): una petición más por liga y otro CSV de tiros, que se bajan una vez (ya no
cambian: se vuelven a pedir cada 30 días, como la anterior). Con más historia, el filtro llega
mucho mejor al principio de cada temporada. Los goles por tiro a puerta siguen siendo los de la
anterior. Si la API no la da (el plan gratis de football-data.org solo deja las últimas
temporadas: en sept 2026, de 2023 en adelante) o trae menos de 100 partidos, se apunta el
fallo, se vuelve a pedir al día siguiente (`DIAS_REINTENTO_PREVIA2`) y el filtro empieza en la
anterior; con los parámetros del modelo 7, eso también gana al modelo 6 (-0.0006 de Brier en la
prueba, -3.2 se). Sin la anterior, ni se pide. Los recién llegados de la anterior parten de 1,
como siempre (con su prior de ascendido daba lo mismo: +0.6 se). `/api/ligas` dice con cuántos
partidos se ajustó cada liga (`partidos_fuerzas`): unos 950 en una liga de 20 equipos a mitad
de temporada; unos 570 si falta la de antes.

**La media de la liga** (`obtener_promedio_liga`): lo jugado de esta temporada anclado en la
anterior con `K_LIGA` partidos de pseudo-cuenta, 200 desde el modelo 7 (antes 50): a mitad de
temporada la anterior aún pesa la mitad. Con las fuerzas del modelo 6, de 50 a 200: -0.00026 de
Brier en el ajuste y -0.00053 en la prueba (-2.0 y -3.0 se); de 150 a 300, lo mismo (con el
modelo 5 no se distinguía, ver más abajo). La de la Champions, igual (ver "Champions" en `docs/champions.md`).

Encima, el 1X2 lleva la corrección de Dixon-Coles de los marcadores bajos (`RHO_EMPATES` =
-0.05) y los mercados de goles acercan el total de goles a la media con `ENCOGER_TOTAL` = 0.6
y bajan un poco el 0 de cada equipo (`MENOS_CEROS` = 0.02; ver "Mercados de goles" en `docs/mercados-de-goles.md`). Con los
modelos 6 y 7 se volvieron a buscar los tres y siguen siendo los mejores en el ajuste (con el
7, rho de -0.06 a -0.08 gana 0.00004 de Brier, -1.3 se: no compensa cambiarlo).

**Los tiros a puerta** salen de football-data.co.uk (gratis, sin cuenta), que publica un
CSV de resultados por liga y temporada (`/mmz4281/2627/E0.csv`) con los tiros a puerta de
cada partido (`HST`, `AST`) y lo pone al día un par de veces por semana. Trae 8 de las 9
ligas (`DIVISION_TIROS`); el Brasileirão no. `obtener_tiros_liga` baja el de la temporada en
curso cada 12 h y el de la anterior cada 30 días (un fallo se reintenta a las 6 h) y lo
guarda en la sección `tiros` de la caché; `filas_tiros` lo lee (por el nombre de cada
columna; fechas dd/mm/aaaa o dd/mm/aa) y `casar_tiros` lo casa con las listas de
football-data.org, que llaman a los equipos de otra forma ("Man United", "Manchester United
FC"): cada equipo toma el nombre que le dan los partidos que solo pueden ser uno (el mismo
marcador el mismo día, o uno antes o después) y cada partido, la fila del mismo cruce y
marcador más cercana a menos de 4 días. Los nombres del CSV pasan a minúsculas, letras y
números (`clave_tiros`): football-data.co.uk escribe a veces un equipo de dos formas en la
misma temporada ("Nott'm Forest" y "Nottm Forest"). `/api/ligas` dice, por liga, con
cuántos partidos se ajustó con tiros, el exponente y si falló la última descarga.

**Si football-data.co.uk falla**, el modelo sigue: los partidos sin tiros cuentan con sus
goles y el exponente baja solo. Medido: sin los tiros de la temporada en curso, +9.13 % en
la prueba (-4.0 se frente al modelo 5); sin ninguno, igual que el modelo 5. Su retraso normal
(los tiros de los últimos días aún no publicados) no cuesta nada (4 días de retraso: igual).
**Sus condiciones** (su página `data.php`, vista el 5 nov 2026 en un buscador: la red de la
sesión no llega a ese dominio): los CSV gratis son «for private individuals only, NOT
commerical or data training products using automated bots/scrapers/AI» y se dan «for the
purposes of league match prediction only»; para uso comercial remiten a una API de pago. El
dueño del proyecto decidió usarlos (nov 2026): la web es gratis, no es comercial, no entrena
nada, predice partidos de liga y del CSV no enseña nada, solo sus pronósticos. Pocas descargas
(dos CSV por liga, cada 12 h el de la temporada en curso). Se les cita en el pie del tablero
de Ligas ("tiros a puerta de football-data.co.uk") y en la política de privacidad. Si algún
día se oponen o cambian las condiciones: `TIROS_BASE` vacío y el modelo sigue solo con goles.

**Recién llegados** (`prior_recien_llegado`, oct 2026). Un equipo que no estaba
en la liga la temporada anterior parte de:
- un ascendido: ataque `ATAQUE_RECIEN_LLEGADO` (0.8) y defensa 1, salvo en la
  Premier, donde el que sube de la Championship encaja más
  (`DEFENSA_RECIEN_LLEGADO` = {PL: 1.1}; con los modelos 5 y 6, 1.3: ver "Lo probado para el
  modelo 7");
- uno que baja de la liga de arriba (`LIGA_DE_ARRIBA` = {ELC: PL}, los de la
  Premier a la Championship): ataque 1.2 y defensa 0.85 (`ATAQUE_DESCENDIDO`,
  `DEFENSA_DESCENDIDO`): son de los fuertes de su nueva liga. Para saber quién
  baja, `obtener_fuerzas_liga` mira los equipos de la temporada anterior de la
  Premier, que ya están en `partidos_liga` (`PL:previa`): cero peticiones más.

Medido con `afinar_liga.py descensos` (con el modelo 5), eligiendo en las temporadas de
ajuste:
en su primera temporada en la Championship los que bajan marcan un 12% más que
el medio y encajan un 13% menos (21 equipos; en prueba, 19% y 22%), y con su
prior la Championship gana -0.0016 de Brier en ajuste y en prueba (-2.2 y -1.9
se). Las combinaciones de ataque y defensa con la misma fuerza neta (1.4 y 1.0,
1.3 y 0.95...) dan casi lo mismo; se queda la del reparto medido. Los que suben
a la Premier encajan un 13% más que el medio (ajuste; en prueba, un 28%): con
defensa 1.3, la Premier gana -0.0008 en ajuste y -0.0011 en prueba (-1.6 y
-1.7 se). En las demás ligas una defensa peor para el ascendido no se distingue
de 1 en el ajuste (1.1: -0.0001, -0.8 se), así que no se pone. La fuerza del que
sube en la Championship apenas anticipa la que tendrá en la Premier
(correlación 0.1-0.2): no se usa. Con el modelo 6 (nov 2026) siguen siendo los mejores:
ataque 0.7-0.75 del ascendido, descendido 1.1/0.9 o 1.3/0.8, o defensa del ascendido a la
Premier de 1.15 o 1.45, mueven el Brier del ajuste menos de 0.0001.

Las listas de partidos salen de lo que ya se bajaba para las medias de liga:
`obtener_prior_liga` (la temporada anterior, una petición al mes) y
`obtener_promedio_liga` (lo jugado de esta, cada `HORAS_VALIDEZ_LIGA` = 12 h)
guardan los partidos compactos (`partidos_compactos`: día, local, visita,
goles) en `partidos_liga`. Ya no hay una petición por equipo
(`/teams/{id}/matches`): llenar la semana cuesta ~45 peticiones en vez de ~220,
y la fuerza se actualiza cada 12 h en vez de cada 3 días. Los tiros no van en esas
listas: se casan al ajustar las fuerzas, y la versión de las fuerzas guardadas lleva
cuándo se bajó cada CSV, así que unos tiros nuevos las rehacen.

**Solo partidos de liga** (`solo_liga`/`soloLiga`, modelo 3, oct 2026). La media,
las listas de `partidos_liga` y las temporadas de la validación cuentan solo los
partidos con `stage` `REGULAR_SEASON` (o sin `stage`). Sin esto, los playoffs de
ascenso de la Championship se colaban: 557 partidos en la temporada 2025/26 en
vez de 552. `afinar_liga.py` ya los quitaba, así que ahora producción mide lo
mismo que se afinó. Si el filtro dejara menos de la mitad (la API marcara la fase
de otra forma), se quedan todos. La Champions no pasa por el filtro. Las listas
llevan `formato` (`FORMATO_LISTAS` = 2) y las de antes se vuelven a bajar. Las
temporadas de la validación van con otro nombre: en D1, `temporada:liga:PD:2025`
(las `temporada:PD:2025` de antes ya no se leen); en disco,
`validacion_cache/PD_2025_liga.json`.

**El modelo 5** (oct a nov 2026), para comparar: el ataque y la defensa de cada equipo con
los goles de las dos temporadas, cada partido pesado `FACTOR_DIARIO`^días (0.998: a los 347
días, la mitad), encogidos hacia su prior con pseudo-goles (6 de ataque y 8 de defensa) y
ajustados hasta que nada cambiaba (`ataque = (goles marcados + k·a0) / (goles que habría
marcado un equipo medio contra esas mismas defensas + k)`, unas 13 vueltas). Sigue en
`afinar_liga.py` (`_fuerzas_np`, `MODELO5`) como referencia. Frente al de antes de oct 2026
(los últimos 20 partidos de cada equipo, casa y fuera por separado, sin mirar al rival)
había subido el skill de la prueba de +6.1 % a +8.9 % (-13.6 se).

**Medido con `afinar_liga.py`** (nov 2026): resultados de openfootball de 8 ligas (las cinco
grandes desde 2010/11-2014/15, Países Bajos y Portugal desde 2018/19, la Championship con
huecos) más el Brasileirão (2020 y 2026), 102 temporadas y 35.586 partidos, cada uno
predicho solo con lo jugado en días anteriores, como `validacion.py`, y los tiros a puerta
de football-data.co.uk casados con el 99 % de ellos. Los parámetros se eligieron mirando
solo las temporadas hasta 2020/21 y se juzgan en las de 2021/22 a 2025/26, que no se usaron
para elegir nada. Skill del 1X2 frente a "equipo medio", el `modelo.py` de verdad, con la media de
liga del modelo 7 (K_LIGA 200) en la base de todos: por eso los modelos 5 y 6 salen unas décimas
por debajo de lo que decía este archivo con la base de antes (K_LIGA 50):

```
                          partidos   modelo 5   modelo 6   modelo 7   7 frente al 6 (Brier)
ajuste (hasta 2020/21)     20.133     +8.19%     +8.67%     +8.79%    -0.0008 ± 0.0002 (-3.3 se)
prueba (2021/22-2025/26)   14.706     +8.77%     +9.40%     +9.59%    -0.0012 ± 0.0003 (-3.7 se)
2026/27 hasta septiembre      747     +7.11%     +7.24%     +7.39%    -0.0009 ± 0.0018 (-0.5 se)
```

El modelo 7 es mejor en las 16 temporadas y en 7 de las 8 ligas con tiros de la prueba (en la
Eredivisie, -0.12 puntos, +0.6 se); en el Brasileirão, de +2.75 a +2.90 % (-1.1 se). Lo que más
gana es el principio de la temporada: en su primer cuarto, -0.0034 de Brier (-3.5 se); en el
resto, -0.0005 (-1.7 se). LogLoss -0.0019 en la prueba (-4.0 se); el marcador exacto, -3.9 se;
más de 2.5 de +1.77 % a +1.87 % (-1.9 se) y ambos marcan de +1.03 % a +1.06 % (-0.6 se).
Empates: 24.5 % predichos frente a 25.3 %. El 6 frente al 5 (con la base de antes): mejor en las
8 ligas con tiros (de -2.0 a -5.0 se cada una en la prueba) y en las 16 temporadas; en el
Brasileirão, sin tiros, igual. La 2026/27 casi no gana porque el espejo de football-data con que
se mide acaba el 3 sept 2026: casi no tiene sus tiros (lo que muestra, de paso, que sin tiros no
pierde).

**Frente a las casas** (las cuotas de bet365 del mismo espejo, sin su margen, en los
partidos que las tienen): en la prueba bet365 saca +10.85 %, el modelo 5 +8.78 %, el 6 +9.40 %
y el 7 +9.59 %; en el ajuste, +10.02, +8.31, +8.79 y +8.91. Lo que queda es lo que las casas
saben y la web no (alineaciones, lesiones, el dinero que se apuesta).

**Las tres ideas de nov 2026** (el dueño pidió probarlas todas; cada una elegida en el
ajuste y juzgada en la prueba):
1. **Tiros a puerta**, con el ajuste del modelo 5: el 40 % de tiros y los pseudo-goles
   a 2 y 3 daban +9.18 % en la prueba (-6.1 se). Tiros totales: nada (peso 0); córners:
   +0.03 puntos, no compensa otra columna; mezclas distintas para el ataque y la defensa:
   +0.02. Con el ajuste del modelo 5, los parámetros con tiros sin tiros salen peores que
   el modelo 5 (+3.6 se), y cualquier regla de umbral para cambiar de parámetros perdía algo
   si faltaban los tiros de la temporada.
2. **Kalman** en vez del peso por antigüedad: solo con goles, +9.05 % en la prueba (-4.1 se
   frente al modelo 5); con tiros, +9.39 % (-4.7 se frente a los tiros del punto 1), y sin
   el problema del punto anterior. Decir al filtro que lo observado con tiros varía menos
   que un Poisson (un factor de dispersión) no ayudó: lo que faltaba era confianza al final,
   y eso lo da `EXPONENTE_FUERZAS`. La búsqueda deja una meseta: exponente 1.15 o 1.2, varianza
   de partida de 0.12 a 0.32, dan lo mismo (±0.00005 de Brier); se quedan los redondos.
3. **Otra distribución de goles** (COM-Poisson, con su propia dispersión y la misma media):
   en los mercados de goles, nada claro (el marcador -1.1 se en el ajuste) y peor más de
   2.5 y ambos marcan, así que se quedan `ENCOGER_TOTAL` y `MENOS_CEROS`. En el 1X2, con
   ν = 1.4 ganaba -0.00057 (-3.2 se), pero era afilar las probabilidades: separar los goles
   esperados de la media con un exponente 1.1 daba lo mismo (-0.3 se entre los dos), y eso
   es `EXPONENTE_FUERZAS`, ya en las fuerzas, que cuadra con todo lo demás (tabla, Champions,
   página del equipo).

**Lo probado para el modelo 7** (nov 2026: el dueño pidió afinar todos los modelos y buscar
formas nuevas de acertar más; cada idea, elegida en el ajuste y juzgada en la prueba, con una
gemela del filtro con opciones nuevas, fuera del repo):
1. **Más historia en el filtro:** una temporada más antes de la anterior, -0.00043 de Brier en
   el ajuste y -0.00058 en la prueba (sobre K_LIGA 200, -2.1 se las dos); dos o tres más, lo
   mismo en el ajuste (0.59145, 0.59146 y 0.59150, tras buscar todo de nuevo) y algo mejor en la
   prueba. Se queda una: la da el plan gratis y la validación de la app también la puede bajar.
2. **K_LIGA** de 50 a 200 (ver arriba).
3. **Los parámetros del filtro, buscados otra vez** con eso: `KALMAN_TEMPORADA` 0.01,
      `KALMAN_INICIO` 0.08 y `EXPONENTE_FUERZAS` 1.2 (una meseta: de 0.08 a 0.16 y de 1.15 a 1.2
   se mueven menos de 0.00006); `KALMAN_DERIVA`, `KALMAN_NUEVO`, `PESO_TIROS` y
   `ATAQUE_RECIEN_LLEGADO` siguen igual. Y los priors (`afinar_liga.py descensos`): el de los
   que bajan a la Championship sigue (1.2 y 0.85, en una meseta), pero la defensa de partida
   del ascendido a la Premier pasa de 1.3 a 1.1 (`DEFENSA_RECIEN_LLEGADO`): con el modelo 7,
   1.3 ya no gana a 1 (0.0000 en el ajuste, +0.0008 en la prueba) y lo mejor del ajuste es 1.1
   o 1.2 (-0.0002), cerca de lo que encajan de verdad (un 13 % más que el medio).
4. **Descartado:** que las fuerzas vuelvan algo hacia la media al empezar la temporada (peor:
   +2.2 se con un 10 %); deriva y varianza de partida distintas para el ataque y la defensa
   (nada, ±1.5 se); inflar los empates (nada); otro rho (nada); pesar menos los partidos con
   alguna roja (football-data.co.uk las trae: con 0.85, -1.3 se en el ajuste; no compensa leer
   otra columna).
5. **El Elo de clubelo.com** (los del espejo de football-data.co.uk: comprobado que son los de
   antes de cada partido): pasado a 1X2 con un logit ordenado por liga y mezclado con el modelo
   (p ∝ p_modelo^0.7 × p_elo^0.3, elegido en el ajuste), gana -0.0013 de Brier en la prueba
   sobre el modelo 7 (-5.5 se; -0.0007 en el ajuste, -3.7 se), unos 0.2 puntos de skill, en
   todas las ligas y sobre todo al principio de la temporada. Es lo que más gana de todo lo
   probado: clubelo sabe lo que la web no (copas, Europa, la segunda división de los ascendidos,
   años de historia). Un Elo propio con los mismos partidos de la web da un tercio de eso (con
   el modelo 6, -1.9 se en el ajuste): no se pone. Lo de clubelo, pendiente de que el dueño
   decida (ver "Pendiente" en `docs/pendiente.md`).
6. **Las cuotas de las casas:** solas, +10.95 % en la prueba (con la base de antes); mezcladas
   con el modelo, siempre peor que ellas solas: el modelo no les añade nada. Usarlas sería
   copiar a las casas, no pronosticar, y la cuota justa de la web dejaría de servir para
   compararse con ellas: no se ponen.

Probado y descartado con el modelo 5 (diferencias de ±0.0003 o peor en el ajuste): pesar
menos la temporada anterior aparte del peso por días, la media de liga pesada como
los partidos, normalizar las fuerzas a media 1, recortar goleadas a 4 o 5
goles, K_LIGA 20 o 200, y acercar los goles esperados del 1X2 a la media (beta
1.05: -0.0001). Y en oct 2026:
- **Ventaja de campo propia de cada equipo**: un multiplicador de lo que marca
  en casa y otro de lo que encaja en casa, encogidos hacia la ventaja de su liga.
  Con 5 a 40 goles de pseudo-cuenta empeora (+0.0043 a +0.0003 de Brier en el
  ajuste); con 80 o 160 no se distingue de no tenerla (±0.00002). Lo que parece
  ventaja de campo propia es ruido.
- **Lo que rinde cada equipo en la Champions, en su fuerza de liga**: lo que
  marcó y encajó en la Champions frente a lo que daba su fuerza de liga,
  encogido, aplicado a sus partidos de liga. Criba con las cuatro Champions de
  `afinar_champions.py` (2022/23 a 2025/26): con el encogimiento más fuerte,
  -0.0003 a -0.0005 de Brier en los partidos de liga de equipos con Champions
  (-2.2 a -2.5 se, sin temporadas aparte para elegir), unas -0.0002 en toda la
  liga. No compensa: el Worker tendría que cargar la Champions y las fuerzas de
  otras ligas para cada partido de liga. Las copas nacionales no están en el
  plan free.

Ojo con openfootball: cambió la forma de escribir los nombres en 2020/21 (las
cinco grandes y la Championship: "Arsenal" a "Arsenal FC") y en 2023/24
(Francia, Países Bajos y Portugal: "PSV Eindhoven" a "PSV"). Sin casarlos
(`mapa_nombres`), media liga contaba como recién ascendida esas temporadas; el
modelo de antes también lo sufría en la tabla de "Validación" (`docs/validacion.md`) de antes de oct
2026 (por eso la Ligue 1 2023/24 salía en +2.3%). Los 0-0 de 2025/26 en
adelante vienen como `[0, 0]` en vez de `{"ft": [0, 0]}`. Y fecha en julio de 2019 los
partidos de la vuelta de 2019/20 (julio de 2020, tras el parón): para casarlos con
football-data, lo que no casa a menos de 4 días toma la fila más cercana aún sin usar.

**Mismos números en el Worker**: `ajustarFuerzas` en `worker/modelo.js` hace las
mismas operaciones en el mismo orden, y `test_paridad.py` lo comprueba sin tolerancia en
300 ligas al azar, con tiros y sin ellos. El filtro encadena cientos de exponenciales, y
`math.exp` y `Math.exp` pueden diferir en el último bit: por eso usa `exp_exacto` y
`log_exacto` (`expExacto`, `logExacto`), escritas con sumas, productos y divisiones (Taylor
tras quitar las potencias de 2, que se multiplican de una en una), con un error de 2e-16
como las de la biblioteca y el mismo double en los dos lenguajes. El filtro es mucho más
barato que el ajuste de antes (una pasada por los partidos, sin vueltas): unos pocos
cientos de microsegundos por liga.

## Afinado del modelo en sept 2026: por qué entonces no se cambió nada

En sept 2026 solo se podían bajar LaLiga 2023 y 2024 (760 partidos; 2021 y 2022
dan 403 en el plan free), y con eso ninguna configuración se distinguía de otra:
la que ganaba en una temporada perdía al validarla en la otra, y el mínimo de
LogLoss de las dos juntas ganaba por 0.0021 ± 0.0029. Por eso entonces no se
tocaron la corrección de empates ni el prior de los ascendidos, aunque los dos
efectos se veían. Con los 35.586 partidos de openfootball se reabrieron y los dos
salieron reales: `RHO_EMPATES` = -0.05 y `ATAQUE_RECIEN_LLEGADO` = 0.8, elegidos
en las temporadas de ajuste y confirmados en las de prueba (ver "El modelo"). De
ahí la regla de "Convenciones" (`CLAUDE.md`): elegir con unas temporadas y juzgar con otras.
