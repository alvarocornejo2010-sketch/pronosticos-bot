"""El modelo de pronosticos-bot, en Python: las constantes, las fuerzas de cada equipo
(el filtro de Kalman con los goles y los tiros a puerta), los goles esperados, el 1X2 de
Poisson con Dixon-Coles, los mercados de goles y la Champions.

Solo cuentas: ni red, ni disco, ni variables de entorno, ni Flask, ni hilos. Lo importan
datos.py (la pasada que llena la web), validacion.py, afinar_liga.py, afinar_champions.py
y test_paridad.py. Su gemelo en JavaScript es worker/modelo.js (con worker/config.js):
los dos hacen las mismas operaciones en el mismo orden, y test_paridad.py lo comprueba.
"""
import math
import re
from datetime import date

import numpy as np
from scipy.stats import poisson

LIGAS = {
    "La Liga": "PD",
    "Premier League": "PL",
    "Ligue 1": "FL1",
    "Bundesliga": "BL1",
    "Serie A": "SA",
    "Eredivisie": "DED",
    "Primeira Liga": "PPL",
    "Championship": "ELC",
    "Brasileirão": "BSA",
    # Con estas nueve ya están todas las LIGAS del plan free. Lo que queda en él son
    # torneos: Champions (abajo, en TORNEOS), Mundial ("WC") y Eurocopa ("EC").
    # Europa League y Conference League no están en el plan free.
}
DIVISION_TIROS = {"PL": "E0", "ELC": "E1", "PD": "SP1", "BL1": "D1", "SA": "I1", "FL1": "F1",
                  "DED": "N1", "PPL": "P1"}     # el Brasileirão no trae tiros

# Torneos: NO se predicen con sus propios partidos. En la Champions cada equipo
# juega 4 en casa y 4 fuera contra rivales de niveles muy distintos, y su "media
# de liga" mezcla al Bayern con el campeón de Kazajistán. Cada equipo se mide en
# SU liga nacional (fuerzas_champions) y se ajusta por el nivel de esa liga.
TORNEOS = {
    "Champions League": "CL",
}

# Nivel de cada liga frente al equipo medio de la Champions (1.00): cuánto más
# marca y cuánto menos encaja un equipo medio de esa liga en la Champions.
# Medido con afinar_champions.py sobre cuatro Champions (2022/23 a 2025/26, 628
# partidos, datos de openfootball), con validación cruzada (ver CLAUDE.md,
# "Champions"); reajustado con las fuerzas del modelo 7 (nov 2026), dos vueltas
# hasta que no se mueven. Championship y Brasileirão no juegan la Champions; si
# algún día hiciera falta, usan FACTOR_OTRA_LIGA.
FACTOR_LIGA = {"PL": 1.27, "PD": 1.05, "FL1": 1.07, "SA": 1.01, "BL1": 1.05, "PPL": 0.83, "DED": 0.69}
# Equipos de ligas fuera del plan (Bélgica, Austria, Escocia...): sin datos de su
# liga, cuentan como un equipo medio de este nivel.
FACTOR_OTRA_LIGA = 0.89
# La fuerza en la liga nacional (la de obtener_fuerzas_liga) se eleva a este
# exponente: los grandes arrasan en su liga y su fuerza nacional tomada tal cual
# exagera. Sale 0.80 (entre 0.71 y 0.87 en los nueve ajustes de la validación):
# las fuerzas ya vienen ajustadas por rival y encogidas, así que hay que
# atenuarlas mucho menos que las de antes (0.39).
EXPONENTE_FUERZA_CHAMPIONS = 0.80
# Los goles esperados parten de la media de la Champions por este factor (local,
# visitante): con equipos que en su liga son de los mejores, el producto de
# ataque y defensa sale por encima de 1 y hay que compensarlo.
ESCALA_CHAMPIONS = (0.92, 0.91)
# Historial en la Champions: lo que cada equipo marcó y encajó en sus partidos de
# Champions de esta temporada y la anterior, frente a lo que se esperaba de un
# equipo de su nivel de liga contra esos mismos rivales. Corrige la fuerza que da
# su liga nacional, encogido hacia 1 con estos goles de pseudo-cuenta (sale
# entre 57 y 116 en los nueve ajustes de la validación): con 75, un equipo con 16
# partidos de Champions pesa algo menos de un cuarto su historial, y uno sin
# partidos queda como estaba. Con la fuerza nacional de ahora, mejor medida, el
# historial aporta menos que antes. Sale de los mismos partidos que ya se bajan
# para la media de la Champions.
K_HISTORIAL_CHAMPIONS = 75

# --- Parámetros del modelo ---
# La fuerza de cada equipo (ajustar_fuerzas, modelos 6 y 7, nov 2026): un ataque y una
# defensa por equipo, que un filtro de Kalman sigue partido a partido con TODOS sus
# partidos de liga de esta temporada y las dos anteriores (en casa y fuera), cada uno medido
# frente al rival que tuvo. De cada partido se observa la mitad de sus goles y la mitad
# de lo que valen sus tiros a puerta (de football-data.co.uk, ver "TIROS A PUERTA"):
# los tiros tienen mucho menos azar que los goles. Medido con afinar_liga.py en 8 ligas
# y 16 temporadas de openfootball: elegido mirando 2010/11 a 2020/21 y juzgado en
# 2021/22 a 2025/26, que no se usaron para elegir. Frente al modelo 5 (un ajuste con
# los goles pesados por antigüedad): skill del 1X2 de +8.9% a +9.5% en la prueba
# (-8.3 se), mejor en las 8 ligas y en las 16 temporadas. Detalle en CLAUDE.md ("El
# modelo").
#
# Cada log-fuerza es un paseo aleatorio: su varianza crece KALMAN_DERIVA por día y cada
# partido la corrige (un paso de Newton de la verosimilitud de Poisson, con la varianza
# de las dos fuerzas que intervienen). Mismas operaciones en el mismo orden que
# ajustarFuerzas en worker/modelo.js, con exp_exacto y log_exacto: test_paridad.py
# comprueba que dan el mismo double.
#
# Modelo 7 (nov 2026): el filtro empieza una temporada antes (la de antes de la anterior,
# previa2: con más historia, el principio de cada temporada sale mucho mejor) y la media
# de la liga se ancla más en la temporada anterior (K_LIGA 200). Elegido igual, en las
# temporadas de ajuste, y juzgado en las de prueba: skill del 1X2 de +9.40% a +9.59%
# (-3.7 se frente al modelo 6, los dos con la misma base), mejor en las 16 temporadas.
KALMAN_DERIVA = 5e-5            # varianza que gana cada log-fuerza por día: en un año, 0.018
KALMAN_INICIO = 0.08            # la de partida de un equipo en la primera temporada que recorre
                                # el filtro (fuerza 1)
KALMAN_TEMPORADA = 0.01         # la que se suma a todos al empezar cada temporada (fichajes)
KALMAN_NUEVO = 0.06             # la de partida de un recién llegado, que parte de su prior
PESO_TIROS = 0.5                # de cada partido se observa la mitad de sus goles y la mitad
                                # de lo que valen sus tiros a puerta (los goles por tiro a
                                # puerta de la temporada anterior en esa liga, en casa y fuera)
EXPONENTE_FUERZAS = 1.2         # con tiros, el filtro queda corto de confianza (sus favoritos
                                # vuelve a pedir al día siguiente (el plan gratis solo deja las
                                # últimas; sin ella, el filtro empieza en la anterior)
ATAQUE_RECIEN_LLEGADO = 0.8     # un equipo que no estaba la temporada pasada (un
                                # ascendido) parte de un ataque un 20% peor que el medio.
                                # Su defensa, como la de un equipo medio...
DEFENSA_RECIEN_LLEGADO = {"PL": 1.1}   # ...salvo en la Premier, donde el que sube de la
                                # Championship encaja más (su primera temporada, un 13% más que
                                # el medio). Medido con afinar_liga.py descensos: con el modelo 6,
                                # 1.3 (-1.6 se en ajuste y -1.7 en prueba); con el 7, 1.3 ya no
                                # gana a 1 (0.0000 en ajuste, +0.0008 en prueba) y lo mejor del
                                # ajuste es 1.1 o 1.2 (-0.0002; con 1.1, +0.0001 en prueba). En
                                # las demás ligas, 1.1 o 1.2 no se distinguen de 1
                                # en las temporadas de ajuste.
# Los que bajan de la liga de arriba (de la Premier a la Championship) no son
# ascendidos: son de los fuertes de su nueva liga (su primera temporada marcan un
# 12% más que el medio y encajan un 13% menos), así que parten de su propio ataque
# y defensa. En la Championship, Brier -0.0016 en ajuste y en prueba (-2.2 y -1.9
# se). Las combinaciones de ataque y defensa con la misma fuerza neta dan casi lo
# mismo; esta es la del reparto medido.
LIGA_DE_ARRIBA = {"ELC": "PL"}
ATAQUE_DESCENDIDO = 1.2
DEFENSA_DESCENDIDO = 0.85
VERSION_MODELO = 7              # subirlo al cambiar el modelo: las fuerzas guardadas se
                                # recalculan, cada ficha dice con cuál se calculó (una de
                                # otra versión se recalcula) y en Cloudflare (donde D1
                                # guarda la validación) esta se repite.
                                # 3 (oct 2026): sin los playoffs de la Championship
                                # 4 (oct 2026): los mercados de goles con ENCOGER_TOTAL
                                # 5 (oct 2026): los mercados de goles con MENOS_CEROS
                                # 6 (nov 2026): Kalman, tiros a puerta y EXPONENTE_FUERZAS
                                # 7 (nov 2026): una temporada más en el filtro y K_LIGA 200
FORMATO_LISTAS = 2              # partidos_liga sin playoffs (solo_liga): las de antes se bajan otra vez
K_LIGA = 200                    # cuánto pesa el ancla en la media de la propia liga: con 200,
                                # a mitad de temporada (190 partidos) la anterior aún pesa la
                                # mitad. Con las fuerzas del modelo 6, de 50 a 200: -0.00026 de
                                # Brier del 1X2 en ajuste y -0.00053 en prueba (-2.0 y -3.0
                                # se); de 150 a 300, lo mismo. Con el modelo 7 sigue en 200.

# Ancla de ÚLTIMO RECURSO, solo si no se puede leer la temporada anterior de la liga.
# Antes estas dos constantes (sacadas de LaLiga) se usaban para TODAS las ligas, y
# con K_LIGA=50 pesaban el 62% del valor a 30 partidos jugados. La Bundesliga, que
# marca más, salía sistemáticamente estimada por debajo. Ahora cada liga se ancla
# en su propia temporada anterior y estas constantes casi nunca se tocan.
PRIOR_AVG_LOCAL = 1.50
PRIOR_AVG_VISITA = 1.15
LIMITE_GOLES = 10               # rejilla de Poisson (antes 5, que perdía hasta 6.5% de masa)

# Corrección de Dixon-Coles para los marcadores bajos (0-0, 1-0, 0-1, 1-1): con
# dos Poisson independientes salían menos empates de los que hay (24.3% frente a
# 25.4% reales en 19.753 partidos). Con -0.05 cuadran, y el 1X2 mejora poco pero
# de verdad (Brier -0.0002 y LogLoss -0.0006 en los partidos de prueba, unos -2 y
# -3 errores estándar). Era la hipótesis pendiente desde sept 2026: con LaLiga
# sola no se distinguía del ruido. Se aplica también a los mercados de goles.
RHO_EMPATES = -0.05

# Cuánto de la diferencia con la media de la liga se conserva en el TOTAL de goles
# esperados de un partido al calcular los mercados de GOLES (más/menos, ambos marcan,
# porterías a cero, por cuánto gana, marcadores). El 1X2 no lo usa. Los goles
# esperados tal cual exageran cuántos goles habrá (donde daban 27% de más de 2.5
# pasaba un 42%), pero no cómo se reparten entre los dos equipos: por eso se acerca
# el total a la media de la liga, en lineal, y el reparto queda como en el 1X2.
# Elegido en las temporadas de ajuste por la log loss del marcador exacto (0.6 de
# 0.3 a 1.0) y juzgado en las de prueba frente al modelo 3 (que acercaba cada equipo
# por separado, en escala logarítmica, con 0.5): mejor en más de 1.5, 2.5 y 3.5
# (-2.7, -6.1 y -4.3 se), en las porterías a cero (-5.4 y -6.9) y en el marcador
# (-15.3), e igual en ambos marcan (+0.2). Detalle en CLAUDE.md.
ENCOGER_TOTAL = 0.6

# En los mercados de GOLES, cada equipo se queda sin marcar un 2% menos de lo que dice
# su Poisson (lo que pierde el 0 se reparte entre los demás goles, en proporción). Con
# el modelo 4 las porterías a cero salían altas (31.1% predicho frente a 30.1% real en
# las temporadas de prueba, y 24.1 frente a 22.7) y ambos marcan bajo (52.1 frente a
# 53.6). Elegido en las de ajuste por la log loss del marcador exacto (0.02 o 0.025, de
# 0 a 0.12; -1.9 se) y juzgado en las de prueba frente al modelo 4: -3.7 se en el
# marcador, mejor en ambos marcan (-3.1), las porterías a cero (-2.3 y -2.8) y más de
# 2.5 (-2.3), y ningún mercado peor. Es poco: un décimo de lo que ganó ENCOGER_TOTAL.
# El 1X2 no lo usa. Detalle en CLAUDE.md.
MENOS_CEROS = 0.02


def goles_90(match):
    """Goles de cada equipo a los 90 minutos, (None, None) si no hay resultado.

    En una eliminatoria con prórroga o penaltis, fullTime es el resultado final
    (con la prórroga y, en la v4 de la API, también la tanda de penaltis), y el
    modelo predice los 90 minutos: ahí manda regularTime. En liga no cambia nada."""
    score = match.get("score") or {}
    if score.get("duration") in ("EXTRA_TIME", "PENALTY_SHOOTOUT"):
        rt = score.get("regularTime") or {}
        if rt.get("home") is not None and rt.get("away") is not None:
            return rt["home"], rt["away"]
    ft = score.get("fullTime") or {}
    return ft.get("home"), ft.get("away")


def historial_de_partidos(matches):
    """{id del equipo: [[rival, en casa (1/0), goles a favor, en contra], ...]} de
    los partidos terminados de un torneo: lo que hace falta para el historial."""
    hist = {}
    for m in matches:
        gl, gv = goles_90(m)
        loc, vis = (m.get("homeTeam") or {}).get("id"), (m.get("awayTeam") or {}).get("id")
        if gl is None or gv is None or loc is None or vis is None:
            continue
        hist.setdefault(str(loc), []).append([vis, 1, gl, gv])
        hist.setdefault(str(vis), []).append([loc, 0, gv, gl])
    return hist


_EPOCA = date(1970, 1, 1)


def dia_de(utc_date):
    """Número de día (desde el 1/1/1970) de una fecha de la API: para pesar cada
    partido por su antigüedad basta con el día."""
    return (date.fromisoformat(utc_date[:10]) - _EPOCA).days


# exp y log con sumas, productos y divisiones (más la potencia de 2, exacta): math.exp y
# Math.exp de JavaScript pueden diferir en el último bit, y el filtro de Kalman encadena
# cientos de ellas. Así Python y el Worker dan el mismo double (test_paridad.py). Con
# un error de unos 2e-16, como las de la biblioteca.
LN2 = 0.6931471805599453
LN2_ALTO = 0.6931471803691238   # LN2 en dos partes (como fdlibm): n * LN2_ALTO no redondea
LN2_BAJO = 1.9082149292705877e-10


def exp_exacto(x):
    n = math.floor(x / LN2 + 0.5)
    r = (x - n * LN2_ALTO) - n * LN2_BAJO       # |r| <= 0.35
    s = 1.0
    for k in range(13, 0, -1):                 # Taylor hasta r^13 / 13!, de dentro afuera
        s = 1.0 + s * r / k
    return math.ldexp(s, n)                    # s * 2^n, exacto


def log_exacto(x):
    e = 0
    while x > 1.4142135623730951:
        x *= 0.5
        e += 1
    while x < 0.7071067811865476:
        x *= 2.0
        e -= 1
    z = (x - 1.0) / (x + 1.0)                  # |z| <= 0.172
    z2 = z * z
    s = 0.0
    for k in range(29, 0, -2):                 # 2 (z + z^3/3 + ... + z^29/29)
        s = 1.0 / k + z2 * s
    return 2.0 * z * s + e * LN2


def solo_liga(matches):
    """Los partidos de la fase de liga, sin playoffs: los de ascenso de la
    Championship no son liga (afinar_liga.py tampoco los cuenta) y se colaban en
    la media, las fuerzas y la validación (557 partidos en 2025/26 en vez de 552).
    Un partido sin `stage` cuenta. Si el filtro dejara menos de la mitad (la API
    marcara la fase de otra forma), se quedan todos."""
    liga = [m for m in matches if m.get("stage") in (None, "REGULAR_SEASON")]
    return liga if 2 * len(liga) >= len(matches) else matches


def partidos_compactos(matches):
    """[[día, local, visita, goles local, goles visita], ...] de los partidos con
    resultado, por fecha: lo que necesita ajustar_fuerzas, ~25 bytes por partido
    en vez del ~1 KB de cada partido de la API."""
    out = []
    for m in sorted(matches, key=lambda m: m.get("utcDate") or ""):
        gl, gv = goles_90(m)
        loc, vis = (m.get("homeTeam") or {}).get("id"), (m.get("awayTeam") or {}).get("id")
        if gl is None or gv is None or loc is None or vis is None or not m.get("utcDate"):
            continue
        out.append([dia_de(m["utcDate"]), loc, vis, gl, gv])
    return out


# ==========================================
# FUERZAS: ataque y defensa de cada equipo
# ==========================================
def prior_recien_llegado(codigo_liga, team_id, de_arriba):
    """(ataque, defensa) de los que parte un equipo que no estaba en la liga la
    temporada anterior: el de un descendido si viene de la liga de arriba
    (de_arriba: los equipos que la jugaron, ver LIGA_DE_ARRIBA) y si no, el de
    un ascendido de esa liga."""
    if team_id in de_arriba:
        return ATAQUE_DESCENDIDO, DEFENSA_DESCENDIDO
    return ATAQUE_RECIEN_LLEGADO, DEFENSA_RECIEN_LLEGADO.get(codigo_liga, 1.0)


# ==========================================
# TIROS A PUERTA (football-data.co.uk)
# ==========================================
def clave_tiros(nombre):
    """El nombre de un equipo en football-data.co.uk sin mayúsculas ni nada que no sea
    letra o número: escribe a veces un mismo equipo de dos formas en una temporada
    ("Nott'm Forest" y "Nottm Forest")."""
    return re.sub(r"[^a-z0-9]", "", nombre.lower())


def _entero(texto):
    """Un entero de una celda del CSV (solo cifras, hasta 6), o None."""
    t = texto.strip()
    return int(t) if 0 < len(t) <= 6 and all(ch in "0123456789" for ch in t) else None


def filas_tiros(texto):
    """[[día, local, visita, goles local, goles visita, tiros a puerta local, visita], ...]
    de un CSV de resultados de football-data.co.uk (Date, HomeTeam, AwayTeam, FTHG, FTAG,
    HST, AST; la fecha, dd/mm/aaaa o dd/mm/aa), con los nombres por clave_tiros. Los
    tiros que falten van como None; una fila sin fecha, equipos o marcador no entra.
    Mismo orden que filasTiros en worker/modelo.js."""
    lineas = texto.replace("\r", "").split("\n")
    cab = [c.strip().lstrip("﻿") for c in lineas[0].split(",")]
    col = {}
    for i, c in enumerate(cab):
        col.setdefault(c, i)

    def indice(*nombres):
        return next((col[n] for n in nombres if n in col), None)
    i_f, i_l, i_v = indice("Date"), indice("HomeTeam", "Home"), indice("AwayTeam", "Away")
    i_gl, i_gv, i_pl, i_pv = indice("FTHG", "HG"), indice("FTAG", "AG"), indice("HST"), indice("AST")
    if None in (i_f, i_l, i_v, i_gl, i_gv):
        return []
    hasta = max(i_f, i_l, i_v, i_gl, i_gv, i_pl or 0, i_pv or 0) + 1
    out = []
    for linea in lineas[1:]:
        c = linea.split(",", hasta)[:hasta]          # solo las columnas que hacen falta
        if len(c) <= max(i_f, i_l, i_v, i_gl, i_gv):
            continue
        partes = c[i_f].strip().split("/")
        gl, gv = _entero(c[i_gl]), _entero(c[i_gv])
        local, visita = clave_tiros(c[i_l]), clave_tiros(c[i_v])
        if len(partes) != 3 or gl is None or gv is None or not local or not visita:
            continue
        d, m, a = _entero(partes[0]), _entero(partes[1]), _entero(partes[2])
        if d is None or m is None or a is None or not 1 <= m <= 12 or not 1 <= d <= 31:
            continue
        if a < 100:
            a += 2000
        try:
            dia = (date(a, m, d) - _EPOCA).days
        except ValueError:
            continue
        pl = _entero(c[i_pl]) if i_pl is not None and i_pl < len(c) else None
        pv = _entero(c[i_pv]) if i_pv is not None and i_pv < len(c) else None
        out.append([dia, local, visita, gl, gv, pl, pv])
    return out


def casar_tiros(partidos, filas):
    """La lista de partidos_compactos con los tiros a puerta de cada uno, [día, local,
    visita, gl, gv, tiros local, tiros visita], cuando football-data.co.uk los trae
    (filas_tiros); los demás quedan como estaban. Sus nombres no son los de
    football-data.org ("Man United", "Manchester United FC"): cada equipo toma el que
    más veces le dan los partidos que solo pueden ser uno (mismo marcador el mismo día,
    o uno antes o después), y cada partido toma el del mismo cruce y marcador más
    cercano, a menos de 4 días. Mismo orden que casarTiros en worker/modelo.js."""
    if not filas:
        return [list(p[:5]) for p in partidos]
    por_marcador = {}
    for f in filas:
        por_marcador.setdefault((f[0], f[3], f[4]), []).append(f)
    votos = {}
    for p in partidos:
        cand = []
        for dd in (0, -1, 1):
            cand += por_marcador.get((p[0] + dd, p[3], p[4]), [])
        if len(cand) == 1:
            for t, nombre in ((p[1], cand[0][1]), (p[2], cand[0][2])):
                v = votos.setdefault(t, {})
                v[nombre] = v.get(nombre, 0) + 1
    nombre_de = {}
    for t, v in votos.items():
        mejor, n = None, 0
        for nombre, k in v.items():          # en caso de empate, el primero que salió
            if k > n:
                mejor, n = nombre, k
        nombre_de[t] = mejor
    por_cruce = {}
    for f in filas:
        por_cruce.setdefault((f[1], f[2], f[3], f[4]), []).append(f)
    out = []
    for p in partidos:
        mejor = None
        for f in por_cruce.get((nombre_de.get(p[1]), nombre_de.get(p[2]), p[3], p[4]), []):
            if abs(f[0] - p[0]) <= 3 and (mejor is None or abs(f[0] - p[0]) < abs(mejor[0] - p[0])):
                mejor = f
        if mejor is not None and mejor[5] is not None and mejor[6] is not None:
            out.append(list(p[:5]) + [mejor[5], mejor[6]])
        else:
            out.append(list(p[:5]))
    return out


# ==========================================
# FUERZAS: un filtro de Kalman, partido a partido
# ==========================================
def ajustar_fuerzas(previa, actual, codigo_liga=None, de_arriba=(), previa2=()):
    """Ataque y defensa de todos los equipos de una liga (modelo 7, nov 2026).

    previa y actual son las listas de partidos_compactos de la temporada anterior y
    la actual (lo jugado hasta hoy), y previa2 la de la temporada de antes de la
    anterior, con los tiros a puerta de cada partido si los hay (casar_tiros). Cada
    equipo tiene un log-ataque y una log-defensa, cada uno con su varianza, y los
    goles esperados de un partido son media de la liga x ataque propio x defensa rival
    (la media de la temporada de ese partido: la de esa temporada entera si ya terminó,
    o la de esta hasta el día antes anclada en la anterior con K_LIGA, como
    obtener_promedio_liga). El filtro recorre previa2 (si trae al menos 100 partidos y
    hay previa), previa y actual, partido a partido, en orden:

      - la varianza de los dos equipos crece KALMAN_DERIVA por cada día sin jugar (y
        la de todos, KALMAN_TEMPORADA al empezar cada temporada);
      - lo observado de cada lado es la mitad de sus goles y la mitad de sus tiros a
        puerta por los goles que vale cada uno en la liga (PESO_TIROS), o sus goles
        si el partido no trae tiros;
      - ataque y defensa se corrigen con lo observado menos lo esperado, cada uno en
        proporción a su varianza (un paso de Newton de Poisson), y su varianza baja.

    Un equipo de las temporadas pasadas parte de 1 con varianza KALMAN_INICIO; uno que
    no estaba la anterior (ni antes), de prior_recien_llegado con KALMAN_NUEVO. Al
    final, cada fuerza se eleva a 1 + (EXPONENTE_FUERZAS - 1) x la parte de los
    partidos que traen tiros.

    Mismas operaciones y en el mismo orden que ajustarFuerzas en worker/modelo.js (con
    exp_exacto y log_exacto): test_paridad.py comprueba que dan el mismo double.

    Devuelve {"equipos": {id: [ataque, defensa, partidos]}, "con_previa", "codigo",
    "de_arriba", "dia", "exponente", "con_tiros", "partidos"}; los equipos sin ningún
    partido no salen (fuerza_equipo).
    """
    previa, actual = list(previa), list(actual)
    previa2 = list(previa2) if previa and len(previa2) >= 100 else []
    con_previa = len(previa) > 0
    de_arriba = list(dict.fromkeys(de_arriba))
    if not previa and not actual:
        return {"equipos": {}, "con_previa": con_previa, "codigo": codigo_liga, "de_arriba": de_arriba,
                "dia": None, "exponente": 1.0, "con_tiros": 0, "partidos": 0}
    arriba = set(de_arriba)
    previos = set()
    for p in previa:
        previos.add(p[1]); previos.add(p[2])
    # la media de la temporada anterior, como el ancla de obtener_prior_liga (o la de respaldo)
    if len(previa) >= 100:
        al, av = sum(p[3] for p in previa) / len(previa), sum(p[4] for p in previa) / len(previa)
    else:
        al, av = PRIOR_AVG_LOCAL, PRIOR_AVG_VISITA
    # y la de la de antes, entera
    al2 = av2 = 0.0
    if previa2:
        al2, av2 = sum(p[3] for p in previa2) / len(previa2), sum(p[4] for p in previa2) / len(previa2)
    # goles por tiro a puerta, en casa y fuera: los de la temporada anterior (o, sin sus
    # tiros, los de esta)
    kl = kv = 0.0
    for lista in (previa, actual):
        gl = gv = tl = tv = 0
        for p in lista:
            if len(p) > 5:
                gl += p[3]; gv += p[4]; tl += p[5]; tv += p[6]
        if tl > 0 and tv > 0:
            kl, kv = gl / tl, gv / tv
            break
    W = PESO_TIROS
    estado = {}            # id -> [log-ataque, log-defensa, sus varianzas, último día, partidos]
    orden = []
    con_tiros = 0
    gl_t = gv_t = n_t = 0  # goles de esta temporada hasta el día anterior
    pend_l = pend_v = pend_n = 0
    dia_t = None
    n2 = len(previa2)              # donde empieza la previa
    n1 = n2 + len(previa)          # y donde empieza la actual
    todos = previa2 + previa + actual
    for i, p in enumerate(todos):
        d, loc, vis, gl, gv = p[0], p[1], p[2], p[3], p[4]
        en_actual = i >= n1
        if i == n2 and n2:         # empieza la previa: fichajes
            for t in orden:
                estado[t][2] += KALMAN_TEMPORADA
                estado[t][3] += KALMAN_TEMPORADA
        if en_actual:
            if i == n1:
                for t in orden:
                    estado[t][2] += KALMAN_TEMPORADA
                    estado[t][3] += KALMAN_TEMPORADA
            if d != dia_t:
                gl_t += pend_l; gv_t += pend_v; n_t += pend_n
                pend_l = pend_v = pend_n = 0
                dia_t = d
            ml = (gl_t + K_LIGA * al) / (n_t + K_LIGA)
            mv = (gv_t + K_LIGA * av) / (n_t + K_LIGA)
        elif i >= n2:
            ml, mv = al, av
        else:
            ml, mv = al2, av2
        for t in (loc, vis):
            e = estado.get(t)
            if e is None:
                if en_actual and con_previa and t not in previos:
                    a0, d0 = prior_recien_llegado(codigo_liga, t, arriba)
                    e = [log_exacto(a0), log_exacto(d0), KALMAN_NUEVO, KALMAN_NUEVO, d, 0]
                else:
                    e = [0.0, 0.0, KALMAN_INICIO, KALMAN_INICIO, d, 0]
                estado[t] = e
                orden.append(t)
            if d > e[4]:
                e[2] += KALMAN_DERIVA * (d - e[4])
                e[3] += KALMAN_DERIVA * (d - e[4])
                e[4] = d
            e[5] += 1
        el, ev = estado[loc], estado[vis]
        lam_l = ml * exp_exacto(el[0] + ev[1])
        lam_v = mv * exp_exacto(ev[0] + el[1])
        if len(p) > 5 and kl > 0:
            y_l = (1 - W) * gl + W * kl * p[5]
            y_v = (1 - W) * gv + W * kv * p[6]
            con_tiros += 1
        else:
            y_l, y_v = gl, gv
        for at, de, lam, y in ((el, ev, lam_l, y_l), (ev, el, lam_v, y_v)):
            pa, pd = at[2], de[3]
            den = 1 + lam * (pa + pd)
            at[0] += pa * (y - lam) / den
            de[1] += pd * (y - lam) / den
            at[2] = pa - lam * pa * pa / den
            de[3] = pd - lam * pd * pd / den
        if en_actual:
            pend_l += gl; pend_v += gv; pend_n += 1
    b = 1 + (EXPONENTE_FUERZAS - 1) * (con_tiros / len(todos))
    return {"equipos": {str(t): [exp_exacto(b * estado[t][0]), exp_exacto(b * estado[t][1]), estado[t][5]]
                        for t in orden},
            "con_previa": con_previa, "codigo": codigo_liga, "de_arriba": de_arriba,
            "dia": max(p[0] for p in todos), "exponente": b, "con_tiros": con_tiros, "partidos": len(todos)}


def fuerza_equipo(fuerzas, team_id):
    """Ataque, defensa y partidos de un equipo. Uno sin partidos todavía (un
    ascendido o un descendido antes de debutar) parte de la fuerza de un recién
    llegado, elevada al exponente de su liga, como las demás."""
    e = fuerzas["equipos"].get(str(team_id))
    if e:
        return {"ataque": e[0], "defensa": e[1], "partidos": e[2]}
    if not fuerzas["con_previa"]:
        return {"ataque": 1.0, "defensa": 1.0, "partidos": 0}
    a, d = prior_recien_llegado(fuerzas.get("codigo"), team_id, fuerzas.get("de_arriba", ()))
    b = fuerzas.get("exponente", 1.0)
    return {"ataque": exp_exacto(b * log_exacto(a)), "defensa": exp_exacto(b * log_exacto(d)), "partidos": 0}


def equipos_de_partidos(partidos):
    """Los equipos de una lista de partidos_compactos, en orden de aparición."""
    return list(dict.fromkeys(t for p in partidos for t in (p[1], p[2])))


def calcular_xg_partido(local, visita, promedio_liga):
    """Goles esperados: media de la liga x ataque propio x defensa del rival
    (local y visita son lo que da fuerza_equipo)."""
    xg_local = promedio_liga["avg_local"] * local["ataque"] * visita["defensa"]
    xg_visita = promedio_liga["avg_visita"] * visita["ataque"] * local["defensa"]
    return round(xg_local, 2), round(xg_visita, 2)


def _tau(gl, gv, la, lv):
    """Corrección de Dixon-Coles (RHO_EMPATES) para un marcador: solo toca 0-0,
    1-0, 0-1 y 1-1."""
    if gl == 0 and gv == 0:
        return 1 - la * lv * RHO_EMPATES
    if gl == 0 and gv == 1:
        return 1 + la * RHO_EMPATES
    if gl == 1 and gv == 0:
        return 1 + lv * RHO_EMPATES
    if gl == 1 and gv == 1:
        return 1 - RHO_EMPATES
    return 1.0


def calcular_poisson(gla, gvi, limite=LIMITE_GOLES):
    pl, pe, pv = 0.0, 0.0, 0.0
    for gl in range(limite + 1):
        p_gl = poisson.pmf(gl, gla)
        for gv in range(limite + 1):
            prob = p_gl * poisson.pmf(gv, gvi)
            if gl <= 1 and gv <= 1:
                prob = prob * _tau(gl, gv, gla, gvi)
            if gl > gv: pl += prob
            elif gl == gv: pe += prob
            else: pv += prob

    # La rejilla es finita, así que siempre falta un poco de masa. Se normaliza
    # para que 1 + X + 2 sume exactamente 100 y las dobles cuadren.
    total = pl + pe + pv
    pl, pe, pv = pl / total, pe / total, pv / total

    # Nombres con prefijo "prob_" para que NUNCA choquen con las claves
    # "local"/"visita" que ya usamos para los nombres de los equipos.
    # float() a propósito: scipy devuelve np.float64 y eso se propaga hasta el JSON,
    # donde revienta al serializar (y las comparaciones acaban dando np.bool_).
    return {
        "prob_local": round(float(pl) * 100, 2),
        "prob_empate": round(float(pe) * 100, 2),
        "prob_visita": round(float(pv) * 100, 2),
        "prob_1x": round(float(pl + pe) * 100, 2),
        "prob_x2": round(float(pe + pv) * 100, 2),
        "prob_12": round(float(pl + pv) * 100, 2),
    }


EMPATE_MARCADORES = 1e-9


def _tres_mejores(flat, n):
    """Los tres marcadores más probables de la rejilla (aplanada, n×n), como
    mercadosDeGoles en el Worker. Con los goles esperados en una proporción exacta
    (1.0 y 2.0, 0.5 y 2.0...) hay marcadores con la misma probabilidad, que Python y
    JavaScript calculan con una diferencia en el último bit: por debajo de
    EMPATE_MARCADORES (relativo) cuentan como empate, y en un empate va primero el
    que deja al visitante con menos goles (el 1-0 antes que el 0-1)."""
    a = b = c = -1
    for j in range(n):
        for i in range(n):
            k = i * n + j
            v = flat[k]
            if a < 0 or v > flat[a] * (1 + EMPATE_MARCADORES):
                a, b, c = k, a, b
            elif b < 0 or v > flat[b] * (1 + EMPATE_MARCADORES):
                b, c = k, b
            elif c < 0 or v > flat[c] * (1 + EMPATE_MARCADORES):
                c = k
    return a, b, c


def _menos_ceros(p):
    """Las probabilidades de 0, 1, 2... goles de un equipo con el 0 un MENOS_CEROS
    más bajo; lo que pierde va a los demás, en proporción."""
    p0 = p[0]
    if p0 >= 1:
        return p
    q = p.copy()
    q[0] = p0 * (1 - MENOS_CEROS)
    q[1:] = p[1:] * (1 - q[0]) / (1 - p0)
    return q


def mercados_de_goles(xg_local, xg_visita, promedio_liga, limite=LIMITE_GOLES):
    """Más/menos, ambos marcan, porterías a cero, por cuánto gana y marcadores
    más probables.

    Salen todos de una misma rejilla de marcadores, así que no se contradicen
    entre sí. Esa rejilla usa los goles esperados con su total acercado a la media
    de la liga (ENCOGER_TOTAL) y el reparto entre los dos equipos del 1X2, cada
    equipo con el 0 algo más bajo (MENOS_CEROS) y la misma corrección de los
    marcadores bajos (RHO_EMPATES). Con dos equipos medios
    el acercamiento no cambia nada, así que la base "equipo medio" de la
    validación es la misma rejilla.
    """
    total_liga = promedio_liga["avg_local"] + promedio_liga["avg_visita"]
    total_xg = xg_local + xg_visita
    escala = (total_liga + ENCOGER_TOTAL * (total_xg - total_liga)) / total_xg if total_xg > 0 else 1.0
    gla = xg_local * escala
    gvi = xg_visita * escala

    goles = np.arange(limite + 1)
    rejilla = np.outer(_menos_ceros(poisson.pmf(goles, gla)), _menos_ceros(poisson.pmf(goles, gvi)))
    for i in (0, 1):
        for j in (0, 1):
            rejilla[i, j] = rejilla[i, j] * _tau(i, j, gla, gvi)
    rejilla /= rejilla.sum()    # misma normalización que calcular_poisson
    total = np.add.outer(goles, goles)
    dif = np.subtract.outer(goles, goles)
    reparto = [rejilla[total == k].sum() for k in range(5)] + [rejilla[total >= 5].sum()]
    mejores = _tres_mejores(rejilla.ravel(), limite + 1)

    pc = lambda v: round(float(v) * 100, 2)    # float(): np.float64 no va al JSON
    return {
        "goles_total": round(float(gla + gvi), 2),
        # "menos de" es el complemento: la web lo calcula como 100 - esto
        "prob_mas_15": pc(rejilla[total > 1.5].sum()),
        "prob_mas_25": pc(rejilla[total > 2.5].sum()),
        "prob_mas_35": pc(rejilla[total > 3.5].sum()),
        "prob_ambos": pc(rejilla[1:, 1:].sum()),
        # portería a cero del local = el visitante no marca, y al revés
        "prob_cero_local": pc(rejilla[:, 0].sum()),
        "prob_cero_visita": pc(rejilla[0, :].sum()),
        # gana por 2 goles o más, y gana sin que el otro marque
        "prob_gana2_local": pc(rejilla[dif >= 2].sum()),
        "prob_gana2_visita": pc(rejilla[dif <= -2].sum()),
        "prob_gana_cero_local": pc(rejilla[1:, 0].sum()),
        "prob_gana_cero_visita": pc(rejilla[0, 1:].sum()),
        # goles totales del partido: 0, 1, 2, 3, 4 y 5 o más
        "goles_reparto": [pc(v) for v in reparto],
        # los tres marcadores más probables: [goles local, goles visitante, %]
        "marcadores": [[int(k // (limite + 1)), int(k % (limite + 1)), pc(rejilla.flat[k])]
                       for k in mejores],
    }


def multiplicadores_historial(h, k=K_HISTORIAL_CHAMPIONS):
    """(ataque, defensa) que aporta el historial de Champions: goles marcados y
    encajados frente a lo esperado, encogidos hacia 1 con k goles de
    pseudo-cuenta. Sin partidos, (1, 1): el equipo queda con su liga."""
    return (h["gf"] + k) / (h["esperado_f"] + k), (h["gc"] + k) / (h["esperado_c"] + k)


def calcular_xg_champions(local, visita, promedio_cl):
    """Goles esperados de un partido de Champions. Misma forma que
    calcular_xg_partido (ataque de uno por defensa del otro por la media), con
    la media de la Champions, el nivel de cada liga (el ataque se multiplica por
    el nivel propio y se divide por el del rival) y el historial de cada uno en
    la Champions."""
    xg_local = (promedio_cl["avg_local"] * ESCALA_CHAMPIONS[0]
                * local["ataque"] * visita["defensa"] * local["factor"] / visita["factor"]
                * local["ataque_cl"] * visita["defensa_cl"])
    xg_visita = (promedio_cl["avg_visita"] * ESCALA_CHAMPIONS[1]
                 * visita["ataque"] * local["defensa"] * visita["factor"] / local["factor"]
                 * visita["ataque_cl"] * local["defensa_cl"])
    return round(xg_local, 2), round(xg_visita, 2)
