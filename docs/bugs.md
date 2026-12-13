# Bugs ya encontrados y corregidos (no reabrir sin motivo nuevo)

Parte del contexto de `pronosticos-bot`; el índice está en `CLAUDE.md`.

1. **Normalizador equivocado en `calcular_xg_partido`** (crítico). La defensa del
   visitante se dividía entre `avg_visita`, pero los goles que encaja fuera son
   goles de local. Dos equipos medios daban xG 2.00-0.93 en vez de 1.55-1.20 —
   sesgo sistemático a favor del local en todos los partidos.
2. **`/v4/matches` global no sirve en plan free:** devuelve HTTP 200 con lista
   vacía en vez de 403. Se usa `/v4/competitions/{cod}/matches` con
   `dateFrom`/`dateTo`, inyectando a mano el bloque `competition`.
3. **Fallback todo-o-nada** (`n_local == 0 or n_visita == 0` → 1.3 fijo) producía
   predicciones idénticas a inicio de temporada. Sustituido por encogimiento
   bayesiano hacia la media de liga.
4. **Datos contaminados:** `/teams/{id}/matches` sin `competitions` mezclaba Copa
   del Rey, Champions y amistosos; `limit=20` sin orden no garantizaba los 20
   últimos.
5. **Prior de una liga aplicado a las cuatro** (sept 2026). `PRIOR_AVG_LOCAL` /
   `PRIOR_AVG_VISITA` salían de LaLiga y se usaban en todas. Con `K_LIGA=50`, a
   30 partidos jugados el prior pesa el 62% del valor estimado; Bundesliga (más
   goleadora) salía ~9-12% por debajo. Arreglado: cada liga se ancla en su propia
   temporada anterior (`obtener_prior_liga`), una petición por liga cacheada 30
   días. Las constantes quedan solo como último recurso. Verificado: BL1 pasó de
   -11.8% a +3.2% de sesgo.
6. **Zona horaria en Windows:** `zoneinfo` no encuentra `America/Lima` sin el
   paquete `tzdata` (en Linux viene con el SO). Añadido a `requirements.txt` +
   fallback a UTC-5 fijo (exacto para Perú todo el año).
7. **Poisson truncado en 5 goles** perdía hasta 6.5% de masa → límite subido a 10
   y normalizado. Añadidas dobles oportunidad X2 y 12. `Cache-Control: no-store`
   para que un deploy no deje al navegador con la interfaz vieja.
8. **La validación no medía la media de liga de producción** (oct 2026).
   `validacion.py` metía la temporada anterior entera en la media de liga
   (380 partidos más los de esta más K_LIGA de ancla), y producción usa solo
   los de esta más K_LIGA. Ahora las dos hacen lo de producción.
9. **La vista de una liga perdía el orden Hora / Claros / Reñidos** (nov 2026). En `render`,
   `classList.toggle("en-tabla", enTabla)` recibía `undefined` fuera de la tabla, y `toggle` sin
   un booleano alterna en vez de fijar: tras un número impar de repintados, `#/liga/PD` quedaba
   como si fuera la tabla. Salió al añadir el tablero La porra (más repintados al cargar);
   `interfaz.mjs` lo cazó al no poder pulsar "Claros". Al segundo argumento de `toggle`, siempre
   un booleano (`!!`).
