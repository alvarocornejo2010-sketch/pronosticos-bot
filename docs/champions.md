# Champions: cómo se predice (oct 2026; reajustada con los modelos 6 y 7, nov 2026)

Parte del contexto de `pronosticos-bot`; el índice está en `CLAUDE.md`.

El modelo de liga no sirve para la Champions: mide a cada equipo con sus
partidos en la misma competición, y en la Champions son 4 en casa y 4 fuera
contra rivales de niveles muy distintos; su "media de liga" mezcla al Bayern con
el campeón de Kazajistán. Por eso la Champions va en `TORNEOS` y no en `LIGAS`,
con su propio cálculo, que junta tres cosas:

- **Su liga nacional** (`fuerzas_champions`): sus fuerzas de liga, las mismas
  de sus partidos de liga (`obtener_fuerzas_liga`), sin una sola petición más.
  Se elevan a `EXPONENTE_FUERZA_CHAMPIONS` (0.80): los grandes arrasan en su
  liga y su fuerza nacional tomada tal cual exagera. Con las fuerzas del modelo 6 salía
  0.77 y con las del 5, 0.82 (las del 6 y el 7 salen más separadas: `EXPONENTE_FUERZAS`),
  y con las de antes (sin ajustar por rival ni encoger), 0.39.
- **El nivel de su liga** (`FACTOR_LIGA`): PL 1.27, FL1 1.07, BL1 1.05, PD 1.05,
  SA 1.01, PPL 0.83, DED 0.69, y 0.89 para un equipo de una liga fuera del plan
  (`FACTOR_OTRA_LIGA`), que cuenta como un equipo medio de ese nivel.
- **Su historial en la Champions** (`historial_champions`): lo que marcó y
  encajó en sus partidos de Champions de esta temporada y la anterior, frente a
  lo esperado de un equipo de su nivel de liga contra esos mismos rivales
  (media de la Champions × escala × nivel propio / nivel del rival). Se encoge
  hacia 1 con `K_HISTORIAL_CHAMPIONS` (75 goles de pseudo-cuenta,
  `multiplicadores_historial`): con 16 partidos de Champions su historial pesa
  algo menos de un cuarto, y sin partidos queda como estaba. Las dos temporadas
  pesan igual (medido: la anterior aporta tanto como la actual).
  Los partidos salen de lo que ya se baja para la media (`historial` en la
  entrada de la Champions de `ligas` y de `priors`); solo cuesta alguna
  petición la liga de un rival de la temporada pasada que no esté en caché
  (`liga_domestica`, guardada 30 días): unas pocas al mes.
- Goles esperados (`calcular_xg_champions`): media de la Champions (anclada en la
  anterior con `K_LIGA`, como una liga) × `ESCALA_CHAMPIONS` (0.92, 0.91) × ataque propio × defensa rival × nivel propio
  / nivel rival × historial de ataque propio × historial de defensa rival.
  Luego, el mismo `calcular_poisson` y `mercados_de_goles` que en liga.
- Los goles de la Champions se cuentan a los 90 minutos (`goles_90`): con
  prórroga o penaltis, `fullTime` es el resultado final (en la v4, con la
  tanda sumada) y manda `regularTime`. Afecta a la media y al historial; en
  liga no cambia nada.
- De qué liga es cada equipo (`liga_domestica`): primero, gratis, en los
  calendarios de liga ya descargados; si no sale, una petición a `/teams/{id}`
  (`runningCompetitions`). Se guarda 30 días en la caché (`liga_equipo`).
- Los cruces de eliminatoria aún sin decidir (equipo sin id) no se pintan.

Medido con `afinar_champions.py` sobre cuatro Champions (2022/23 a 2025/26, 628
partidos con resultado, de openfootball; las ligas nacionales de 2020/21 a
2025/26), cada partido predicho solo con lo anterior a su fecha. Skill del 1X2
frente a "equipo medio", dejando fuera una temporada entera cada vez (con 5
bloques al azar sale casi igual):

```
                                                                      fuerza de liga   fuerza de liga   fuerza de liga   fuerza de liga
                                   de antes         modelo 5         modelo 6         modelo 7 (nov 2026)
solo nivel de liga                  +7.4%            +7.4%            +7.4%            +7.4%  (-3.8 se)
liga nacional atenuada + nivel     +10.2%           +12.3%           +12.7%           +13.1%  (-6.2 se)
+ historial en la Champions        +12.3%           +13.1%           +13.3%           +13.6%  (-6.4 se)   <- la app
```

(El modelo 7, con su propia base: la media de la Champions anclada con K_LIGA 200, que también
acierta más; frente a esa misma base, el 6 da +13.1 % con historial.)

Con el modelo 6 (las fuerzas de liga con tiros a puerta y Kalman) sube algo, y las
constantes se movieron (dos vueltas hasta que no se mueven): el exponente de 0.82 a 0.77,
K de 54 a 66, la escala del visitante de 0.89 a 0.90 y los niveles 0.02 como mucho. Con el
modelo 7 (una temporada más en el filtro y K_LIGA 200), otra vez: dejando fuera una temporada,
Brier de 0.5414 a 0.5384 (-0.0030 ± 0.0012, -2.4 se), mejor en las cuatro; las constantes, en dos
vueltas: el exponente de 0.77 a 0.80, K de 66 a 75, la escala de (0.90, 0.90) a (0.92, 0.91) y
los niveles 0.02 como mucho. La media de la Champions anclada con K 200 acierta más que con 50
(Brier 0.5381 frente a 0.5393), así que va con el mismo `K_LIGA`. Con todo eso, la fórmula de
`modelo.py` da el Brier del ajuste (0.5293 frente a 0.5292 en la muestra).

Con la fuerza de liga del modelo 5, mejor medida que la de antes, la liga sola ya daba
casi lo que daban liga e historial juntos, y el historial aportaba menos (-0.0049 ±
0.0024 de Brier, -2.1 se; antes -3.6 se; con el modelo 6, -0.0034 ± 0.0020, -1.7 se; con
el 7, -0.0030 ± 0.0019, -1.6 se). Se queda: gana en las cuatro temporadas. Los parámetros salen
estables: exponente entre 0.71 y 0.87, K entre 57 y 116 en los nueve ajustes (con el modelo 7). En un estudio previo con los mismos partidos (y la fuerza de
antes) se probaron otras dos formas de medir el historial: frente a la media de
la Champions sin mirar a los rivales y frente a lo que decía el modelo
completo; la elegida les ganaba por unos 2 se. La fórmula de producción
reproduce la del estudio (Brier 0.5343 frente a 0.5344 en la muestra). Lo
esperado del historial usa los niveles y la escala de `modelo.py`, así que se
ajustan dando vueltas hasta que no se mueven (con la fuerza nueva, tres
vueltas: la escala bajó de 0.92 a 0.90 y K subió de 46 a 54).

Ojo con los datos: la Champions 2022/23 de openfootball usa nombres cortos
("Real Madrid", "Inter", "Sporting CP") y las demás temporadas y las ligas, los
largos. Sin casarlos (`casar` y `ALIAS` en `afinar_champions.py`), 8 grandes de
2022/23 contaban como "otra liga" y el historial parecía mejor de lo que es.
Las ligas se leen con `afinar_liga.cargar`, que casa además los nombres de una
temporada a otra (ver "El modelo" en `docs/modelo.md`).

**La Champions en la validación de la app** (oct 2026, ver "Validación" en `docs/validacion.md`): la temporada
terminada de football-data, con su propio modelo, en Fiabilidad medida (fila UCL) y en
el detalle de cada partido de Champions ("Medido aquí..."). La 2025/26 fue una de las
cuatro con que se eligieron los parámetros: hasta que se valide la 2026/27, ese número
es algo optimista.
