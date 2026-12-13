"""La pasada de Python: baja de football-data.org los calendarios, las temporadas y lo
jugado de cada liga, y de football-data.co.uk los tiros a puerta; guarda la caché
(cache.json) y lo que ve la web (data.json), y calcula cada partido con modelo.py.

Es la referencia con la que pruebas/e2e.sh compara el Worker (/api/estado, /api/ligas y
/api/validacion: 0 diferencias). Sin Flask ni hilos: importarlo no pide nada a nadie.
FOOTBALL_DATA_TOKEN solo hace falta al pedir algo a la API (get_con_pausa).
"""
import os
import sys
import json
import time
from collections import defaultdict
from datetime import datetime, timedelta, timezone
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

import requests

from modelo import (
    DIVISION_TIROS, ESCALA_CHAMPIONS, EXPONENTE_FUERZA_CHAMPIONS, FACTOR_LIGA, FACTOR_OTRA_LIGA, FORMATO_LISTAS,
    K_LIGA, LIGAS, LIGA_DE_ARRIBA, PRIOR_AVG_LOCAL, PRIOR_AVG_VISITA, TORNEOS, VERSION_MODELO, ajustar_fuerzas,
    calcular_poisson, calcular_xg_champions, calcular_xg_partido, casar_tiros, equipos_de_partidos, filas_tiros,
    fuerza_equipo, goles_90, historial_de_partidos, mercados_de_goles, multiplicadores_historial,
    partidos_compactos, solo_liga,
)


# ==========================================
# CONFIGURACIÓN
# ==========================================
API_TOKEN = os.environ.get("FOOTBALL_DATA_TOKEN")

HEADER = {"X-Auth-Token": API_TOKEN}
BASE_URL = "https://api.football-data.org/v4"

# Tiros a puerta (modelo 6, nov 2026): football-data.co.uk publica gratis, sin cuenta,
# un CSV por liga y temporada con el resultado de cada partido y sus tiros a puerta
# (columnas HST y AST), y lo pone al día un par de veces por semana. De ahí sale la
# mitad de lo que el filtro de Kalman observa de cada partido (PESO_TIROS). Es otra
# fuente que football-data.org: sus nombres son otros ("Man United") y se casan con
# los equipos de football-data.org por la fecha y el marcador (casar_tiros). Si no
# responde, el modelo sigue con los goles solos: medido, igual o mejor que el modelo 5.
TIROS_BASE = os.environ.get("TIROS_BASE", "https://www.football-data.co.uk").rstrip("/")
HORAS_VALIDEZ_TIROS = 12        # los de la temporada en curso
DIAS_VALIDEZ_TIROS_PREVIA = 30  # los de la anterior ya no cambian
HORAS_REINTENTO_TIROS = 6       # tras un fallo
DIAS_VALIDEZ_LIGA_EQUIPO = 30   # de qué liga es cada equipo: no cambia en la temporada

# Zona horaria de referencia para decidir qué es "hoy".
# Render corre en UTC; sin esto, a partir de las 19:00 de Lima el servidor
# ya está en el día siguiente y te muestra los partidos equivocados.
_TZ_NOMBRE = os.environ.get("TZ_LOCAL", "America/Lima")
try:
    TZ = ZoneInfo(_TZ_NOMBRE)
except ZoneInfoNotFoundError:
    # Windows no incluye base de datos de zonas horarias (Linux sí, por eso en
    # Render funciona). Se arregla con  pip install tzdata , pero mientras tanto
    # caemos a un offset fijo de UTC-5, que para Perú es exacto todo el año
    # porque no aplica horario de verano.
    print(f"AVISO: no se encontró la zona '{_TZ_NOMBRE}'. Usando UTC-5 fijo. "
          "Instala el paquete tzdata para tener la zona real.", file=sys.stderr)
    TZ = timezone(timedelta(hours=-5))

# En Render el disco es efímero: se borra en cada deploy y cuando el free tier
# duerme el servicio. Si algún día contratas un disco persistente, apúntalo con
# la variable DATA_DIR y la caché sobrevivirá a los reinicios.
DATA_DIR = os.environ.get("DATA_DIR", ".")
CACHE_FILE = os.path.join(DATA_DIR, "cache.json")   # partidos y medias de cada liga, fuerzas de sus equipos
DATA_FILE = os.path.join(DATA_DIR, "data.json")     # lo que ve la página web, se va llenando poco a poco

CACHE_VERSION = 4               # subir esto invalida cachés con formato viejo
                                # (v4: listas de partidos por liga y fuerzas
                                #  ajustadas por rival; ya no hay stats por equipo)
# Cada cuánto se vuelven a pedir los partidos ya jugados de la temporada en
# curso de cada liga: de ahí sale la fuerza de TODOS sus equipos, con una sola
# petición por liga (antes eran dos por equipo, cada 3 días).
HORAS_VALIDEZ_LIGA = 12
PAUSA_ENTRE_REQUESTS = 6.5      # 10 requests/min en el plan free
MAX_DIAS_BUSQUEDA = int(os.environ.get("DIAS_ADELANTE", "7"))
                                # cuántos días hacia delante mostrar. Con el endpoint por
                                # competición esto cuesta 1 request por liga en total,
                                # así que se puede ser generoso.

# Presupuesto de peticiones a la API por cada ejecución de la actualización.
# Cuando se agota, la pasada termina dejando el resto marcado como pendiente y
# la SIGUIENTE ejecución continúa por donde se quedó. Así se pueden cubrir
# muchos días sin pelearse con el límite de 10 peticiones/minuto ni tener un
# hilo corriendo media hora.
# A 6.5s por petición, 40 peticiones son unos 4,5 minutos de reloj.
PRESUPUESTO_REQUESTS = int(os.environ.get("PRESUPUESTO_REQUESTS", "40"))

# Cuánto vale una lista de partidos antes de volver a pedirla. Un calendario a 7 días
# no cambia de un cuarto de hora a otro, y pedirlo en cada pasada era el 90% de las
# peticiones: 4 por pasada, 26 segundos de espera, y en régimen estacionario para
# descubrir que no había nada que hacer.
HORAS_VALIDEZ_FIXTURES = int(os.environ.get("HORAS_VALIDEZ_FIXTURES", "2"))

# Cuánto vale una predicción ya calculada antes de rehacerla. Mientras siga
# fresca no se recalcula, así las pasadas siguientes gastan el presupuesto en
# los partidos que aún no tienen número en vez de repetir trabajo.
HORAS_VALIDEZ_PREDICCION = 24

DIAS_SEMANA = ["lunes", "martes", "miércoles", "jueves", "viernes", "sábado", "domingo"]
                                # del 70-80% ganaban el 79%): las fuerzas salen elevadas a
                                # 1 + 0.2 x la parte de los partidos que traen tiros. Sin
                                # tiros (el Brasileirão, o si football-data.co.uk falla), 1.
DIAS_REINTENTO_PREVIA2 = 1      # la temporada de antes de la anterior que la API no dio: se
DIAS_VALIDEZ_PRIOR = 30         # la temporada pasada ya no cambia: se cachea de sobra

actualizando_ahora = False      # evita que dos actualizaciones corran a la vez


def ahora():
    return datetime.now(TZ)


def _parsear_fecha(fecha_str):
    """Lee un ISO string y le pone zona horaria si venía sin ella (cachés viejas)."""
    dt = datetime.fromisoformat(fecha_str)
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=TZ)
    return dt


# ==========================================
# CACHÉ
# ==========================================
def cargar_cache():
    if os.path.exists(CACHE_FILE):
        try:
            with open(CACHE_FILE, "r") as f:
                cache = json.load(f)
            if cache.get("version") == CACHE_VERSION:
                return cache
            print("Caché con formato viejo, se descarta y se reconstruye.", file=sys.stderr)
        except (json.JSONDecodeError, OSError) as e:
            print(f"Caché ilegible ({e}), se reconstruye.", file=sys.stderr)
    return {"version": CACHE_VERSION, "ligas": {}, "partidos_liga": {}, "fuerzas": {}}


def guardar_cache(cache):
    with open(CACHE_FILE, "w") as f:
        json.dump(cache, f, indent=2)


def esta_vigente(fecha_str, dias_validez):
    if not fecha_str:
        return False
    return ahora() - _parsear_fecha(fecha_str) < timedelta(days=dias_validez)


_requests_gastadas = 0


def reset_presupuesto():
    global _requests_gastadas
    _requests_gastadas = 0


def presupuesto_agotado():
    return _requests_gastadas >= PRESUPUESTO_REQUESTS


def get_con_pausa(url, params=None):
    global _requests_gastadas
    # Antes app.py se negaba a arrancar sin el token; ahora importar datos.py no lo pide
    # (afinar_*.py y test_paridad.py no lo necesitan) y el aviso sale al usarlo.
    if not API_TOKEN:
        raise RuntimeError("Falta la variable de entorno FOOTBALL_DATA_TOKEN: sin ella no se puede pedir nada "
                           "a football-data.org.")
    _requests_gastadas += 1
    resp = requests.get(url, headers=HEADER, params=params, timeout=30)
    time.sleep(PAUSA_ENTRE_REQUESTS)
    return resp


# ==========================================
# ESTADO DE LA PÁGINA (data.json)
# ==========================================
def leer_estado():
    if os.path.exists(DATA_FILE):
        try:
            with open(DATA_FILE, "r") as f:
                return json.load(f)
        except (json.JSONDecodeError, OSError):
            pass
    return {"estado": "sin_datos", "dias": [], "total": 0, "pendientes": 0,
            "ultima_actualizacion": None}


def escribir_estado(estado):
    with open(DATA_FILE, "w") as f:
        json.dump(estado, f, indent=2)


# ==========================================
# ANCLA POR LIGA (temporada anterior)
# ==========================================
# Ligas que juegan de enero a diciembre: su temporada es el año natural.
LIGAS_ANO_NATURAL = {"BSA"}


def temporada_actual(codigo_liga=None):
    """Año de inicio de la temporada en curso, como lo numera football-data.org.

    Las ligas europeas van de agosto a mayo, así que de julio en adelante ya
    cuenta el año nuevo. La temporada 2026/27 es 'season=2026'. El Brasileirão
    va de enero a diciembre: en marzo de 2027 su temporada en curso es la 2027,
    no la 2026, y la anterior terminada es la 2026.
    """
    a = ahora()
    if codigo_liga in LIGAS_ANO_NATURAL:
        return a.year
    return a.year if a.month >= 7 else a.year - 1


def _lista_vigente(cache, clave, temporada):
    """La lista de partidos guardada de una liga, si es de esa temporada."""
    e = cache.get("partidos_liga", {}).get(clave)
    return e if e and e.get("temporada") == temporada and e.get("formato") == FORMATO_LISTAS else None


def obtener_prior_liga(codigo_liga, cache):
    """Media de goles de la temporada ANTERIOR de ESTA liga.

    Es lo que ancla la estimación mientras la temporada en curso tiene pocos
    partidos. Usar la media de otra liga (que es lo que se hacía) mete un sesgo
    del orden del 9% en ligas con ritmo goleador distinto.

    Cuesta una petición por liga y se cachea un mes: la temporada pasada ya no
    va a cambiar. De una liga se guardan además sus partidos (partidos_liga), con
    los que ajustar_fuerzas mide a cada equipo al empezar la temporada.
    """
    priors = cache.setdefault("priors", {})
    entry = priors.get(codigo_liga)
    season = temporada_actual(codigo_liga) - 1
    # la temporada también cuenta: en julio la "anterior" pasa a ser otra, y un
    # torneo guarda además su historial por equipo (ver historial_champions)
    es_torneo = codigo_liga in TORNEOS.values()
    if (entry and esta_vigente(entry.get("actualizado"), DIAS_VALIDEZ_PRIOR)
            and entry.get("temporada") == season
            and ("historial" in entry if es_torneo
                 else _lista_vigente(cache, codigo_liga + ":previa", season))):
        return entry

    respaldo = {"avg_local": PRIOR_AVG_LOCAL, "avg_visita": PRIOR_AVG_VISITA,
                "origen": "constante de respaldo", "partidos": 0, "actualizado": None}

    resp = get_con_pausa(f"{BASE_URL}/competitions/{codigo_liga}/matches",
                         {"season": season, "status": "FINISHED"})
    if resp.status_code != 200:
        print(f"Prior {codigo_liga}: temporada {season} no disponible "
              f"(HTTP {resp.status_code}). Se usa la constante de respaldo.", file=sys.stderr)
        return respaldo

    matches = resp.json().get("matches", [])
    if not es_torneo:
        matches = solo_liga(matches)
    gl = gv = n = 0
    for m in matches:
        a, b = goles_90(m)
        if a is None or b is None:
            continue
        gl += a; gv += b; n += 1

    # Con media temporada o menos no vale la pena: sería un ancla tan ruidosa
    # como el problema que intenta resolver.
    if n < 100:
        print(f"Prior {codigo_liga}: solo {n} partidos en {season}, insuficiente. "
              f"Se usa la constante de respaldo.", file=sys.stderr)
        return respaldo

    entry = {"avg_local": gl / n, "avg_visita": gv / n,
             "origen": f"temporada {season}", "partidos": n, "temporada": season,
             "actualizado": ahora().isoformat()}
    if es_torneo:
        entry["historial"] = historial_de_partidos(matches)
    else:
        cache.setdefault("partidos_liga", {})[codigo_liga + ":previa"] = {
            "temporada": season, "partidos": partidos_compactos(matches),
            "actualizado": entry["actualizado"], "formato": FORMATO_LISTAS}
    priors[codigo_liga] = entry
    return entry


def obtener_previa2_liga(codigo_liga, cache):
    """Los partidos de la temporada de antes de la anterior de una liga (partidos_liga
    "PD:previa2"), con los que el filtro de las fuerzas empieza una temporada antes
    (modelo 7, ver ajustar_fuerzas). Ya no cambia: se baja una vez y se vuelve a pedir
    cada DIAS_VALIDEZ_PRIOR, como la anterior. Si la API no la da (el plan gratis solo
    deja las últimas temporadas) o trae menos de 100 partidos, se apunta el fallo (con
    lo que ya hubiera de esa temporada), el filtro empieza en la anterior y se vuelve a
    pedir pasados DIAS_REINTENTO_PREVIA2. Una petición por liga."""
    listas = cache.setdefault("partidos_liga", {})
    clave = codigo_liga + ":previa2"
    season = temporada_actual(codigo_liga) - 2
    e = _lista_vigente(cache, clave, season)
    if e and esta_vigente(e.get("actualizado"), DIAS_REINTENTO_PREVIA2 if e.get("fallo") else DIAS_VALIDEZ_PRIOR):
        return e
    resp = get_con_pausa(f"{BASE_URL}/competitions/{codigo_liga}/matches",
                         {"season": season, "status": "FINISHED"})
    partidos = []
    if resp.status_code == 200:
        partidos = partidos_compactos(solo_liga(resp.json().get("matches", [])))
    else:
        print(f"Liga {codigo_liga}: temporada {season} no disponible (HTTP {resp.status_code}); "
              f"las fuerzas empiezan en la anterior.", file=sys.stderr)
    nueva = {"temporada": season, "partidos": partidos, "actualizado": ahora().isoformat(),
             "formato": FORMATO_LISTAS}
    if len(partidos) < 100:
        nueva.update(partidos=(e or {}).get("partidos", []), fallo=True)
    listas[clave] = nueva
    return nueva


# ==========================================
# PROMEDIO DE GOLES POR LIGA
# ==========================================
def obtener_promedio_liga(codigo_liga, cache):
    """Media de goles en casa y fuera de la temporada en curso, anclada en la
    anterior. De una liga guarda además sus partidos ya jugados (partidos_liga),
    de los que salen las fuerzas de todos sus equipos: una petición por liga
    cada HORAS_VALIDEZ_LIGA."""
    entry = cache["ligas"].get(codigo_liga)
    es_torneo = codigo_liga in TORNEOS.values()
    if (entry and esta_vigente(entry.get("actualizado"), HORAS_VALIDEZ_LIGA / 24)
            and ("historial" in entry if es_torneo
                 else _lista_vigente(cache, codigo_liga + ":actual", temporada_actual(codigo_liga)))):
        return entry

    prior = obtener_prior_liga(codigo_liga, cache)

    resp = get_con_pausa(f"{BASE_URL}/competitions/{codigo_liga}/matches", {"status": "FINISHED"})
    if resp.status_code != 200:
        print(f"Liga {codigo_liga}: HTTP {resp.status_code}, uso solo el prior.", file=sys.stderr)
        return {"avg_local": prior["avg_local"], "avg_visita": prior["avg_visita"],
                "partidos": 0, "prior": prior["origen"], "actualizado": None}

    matches = resp.json().get("matches", [])
    if not es_torneo:
        matches = solo_liga(matches)
    goles_local, goles_visita, partidos = 0, 0, 0
    for match in matches:
        gl, gv = goles_90(match)
        if gl is None or gv is None:
            continue
        goles_local += gl
        goles_visita += gv
        partidos += 1

    # Regularización: en la jornada 3 hay 30 partidos, no basta para fijar la media
    # de la liga. Se mezcla con el prior histórico y el prior va pesando menos
    # conforme avanza la temporada.
    promedio = {
        "avg_local": (goles_local + K_LIGA * prior["avg_local"]) / (partidos + K_LIGA),
        "avg_visita": (goles_visita + K_LIGA * prior["avg_visita"]) / (partidos + K_LIGA),
        "partidos": partidos,
        "prior": prior["origen"],
        "prior_local": round(prior["avg_local"], 3),
        "prior_visita": round(prior["avg_visita"], 3),
        "actualizado": ahora().isoformat()
    }
    if es_torneo:
        promedio["historial"] = historial_de_partidos(matches)
    else:
        cache.setdefault("partidos_liga", {})[codigo_liga + ":actual"] = {
            "temporada": temporada_actual(codigo_liga), "partidos": partidos_compactos(matches),
            "actualizado": promedio["actualizado"], "formato": FORMATO_LISTAS}
    cache["ligas"][codigo_liga] = promedio
    return promedio


def url_tiros(codigo_liga, season):
    s = season % 100
    return f"{TIROS_BASE}/mmz4281/{s:02d}{(s + 1) % 100:02d}/{DIVISION_TIROS[codigo_liga]}.csv"


def obtener_tiros_liga(codigo_liga, season, clave, cache):
    """Los tiros a puerta de una temporada de una liga (filas_tiros), guardados en la
    sección tiros de la caché: los de la temporada en curso (clave "actual") se vuelven a
    bajar cada HORAS_VALIDEZ_TIROS y los de la anterior ("previa") y la de antes
    ("previa2"), cada DIAS_VALIDEZ_TIROS_PREVIA. Un fallo (sin red, 404 al empezar la temporada, un CSV
    sin filas) se apunta, con lo que ya hubiera de esa temporada, y se reintenta a las
    HORAS_REINTENTO_TIROS. None si la liga no tiene tiros (DIVISION_TIROS) o no están
    activados (TIROS_BASE vacío) y no hay nada guardado."""
    if codigo_liga not in DIVISION_TIROS:
        return None
    seccion = cache.setdefault("tiros", {})
    k = f"{codigo_liga}:{clave}"
    e = seccion.get(k)
    if e and e.get("temporada") != season:
        e = None
    dias = (HORAS_REINTENTO_TIROS / 24 if e and e.get("fallo")
            else HORAS_VALIDEZ_TIROS / 24 if clave == "actual" else DIAS_VALIDEZ_TIROS_PREVIA)
    if (e and esta_vigente(e.get("actualizado"), dias)) or not TIROS_BASE:
        return e
    filas = []
    try:
        resp = requests.get(url_tiros(codigo_liga, season), timeout=30,
                            headers={"User-Agent": "pronosticos-bot"})
        if resp.status_code == 200:
            filas = filas_tiros(resp.text)
        else:
            print(f"Tiros {codigo_liga} {season}: HTTP {resp.status_code}", file=sys.stderr)
    except requests.RequestException as ex:
        print(f"Tiros {codigo_liga} {season}: {ex}", file=sys.stderr)
    nueva = {"temporada": season, "filas": filas, "actualizado": ahora().isoformat()}
    if not filas:
        nueva.update(filas=(e or {}).get("filas", []), fallo=True)
    seccion[k] = nueva
    return nueva


def obtener_fuerzas_liga(codigo_liga, cache):
    """Las fuerzas de todos los equipos de una liga, con los partidos que ya
    bajaron obtener_prior_liga, obtener_promedio_liga y obtener_previa2_liga y sus tiros
    a puerta (obtener_tiros_liga, de football-data.co.uk; en una liga con LIGA_DE_ARRIBA,
    también la temporada anterior de la de arriba, que esa liga ya baja para sus
    propios partidos). Se recalculan solo cuando cambia alguna lista."""
    promedio = obtener_promedio_liga(codigo_liga, cache)
    season = temporada_actual(codigo_liga)
    previa = _lista_vigente(cache, codigo_liga + ":previa", season - 1) or {}
    actual = _lista_vigente(cache, codigo_liga + ":actual", season) or {}
    # sin la anterior no se usa (ajustar_fuerzas): ni se pide
    previa2 = obtener_previa2_liga(codigo_liga, cache) if previa.get("partidos") else {"partidos": []}
    tiros_previa = obtener_tiros_liga(codigo_liga, season - 1, "previa", cache) or {}
    tiros_actual = obtener_tiros_liga(codigo_liga, season, "actual", cache) or {}
    # los de la de antes, solo si esa temporada está
    tiros_previa2 = (obtener_tiros_liga(codigo_liga, season - 2, "previa2", cache) or {}) if previa2["partidos"] else {}
    version = (f"{VERSION_MODELO}|{previa.get('actualizado')}|{actual.get('actualizado')}"
               f"|{promedio.get('actualizado')}|{tiros_previa.get('actualizado')}|{tiros_actual.get('actualizado')}"
               f"|{previa2.get('actualizado')}|{tiros_previa2.get('actualizado')}")
    arriba = {}
    if codigo_liga in LIGA_DE_ARRIBA:
        sup = LIGA_DE_ARRIBA[codigo_liga]
        obtener_prior_liga(sup, cache)
        arriba = _lista_vigente(cache, sup + ":previa", temporada_actual(sup) - 1) or {}
        version += f"|{arriba.get('actualizado')}"
    guardadas = cache.setdefault("fuerzas", {}).get(codigo_liga)
    if guardadas and guardadas.get("version") == version:
        return guardadas
    fuerzas = ajustar_fuerzas(casar_tiros(previa.get("partidos", []), tiros_previa.get("filas")),
                              casar_tiros(actual.get("partidos", []), tiros_actual.get("filas")),
                              codigo_liga=codigo_liga,
                              de_arriba=equipos_de_partidos(arriba.get("partidos", [])),
                              previa2=casar_tiros(previa2["partidos"], tiros_previa2.get("filas")))
    fuerzas["version"] = version
    if codigo_liga in DIVISION_TIROS:
        fuerzas["tiros_fallo"] = bool(tiros_previa.get("fallo") or tiros_actual.get("fallo")
                                      or tiros_previa2.get("fallo"))
    cache["fuerzas"][codigo_liga] = fuerzas
    return fuerzas


# ==========================================
# CHAMPIONS: la fuerza de cada equipo, medida en su liga nacional
# ==========================================
def liga_domestica(team_id, cache):
    """Código de la liga del plan en la que juega un equipo, o None si juega en
    otra (Bélgica, Austria...). Primero se busca gratis en los calendarios de
    liga ya descargados; si no sale, una petición a /teams/{id}, que trae las
    competiciones que disputa. Se guarda un mes: no cambia en la temporada."""
    mapa = cache.setdefault("liga_equipo", {})
    entrada = mapa.get(str(team_id))
    # un fallo se recuerda un día: si /teams/{id} no responde, no se reintenta en
    # cada pasada de 5 minutos
    dias = 1 if entrada and entrada.get("fallo") else DIAS_VALIDEZ_LIGA_EQUIPO
    if entrada and esta_vigente(entrada.get("actualizado"), dias):
        return entrada["liga"]

    liga = None
    for codigo in LIGAS.values():
        for m in cache.get("fixtures", {}).get(codigo, {}).get("matches", []):
            if team_id in ((m.get("homeTeam") or {}).get("id"), (m.get("awayTeam") or {}).get("id")):
                liga = codigo
                break
        if liga:
            break
    if liga is None:
        resp = get_con_pausa(f"{BASE_URL}/teams/{team_id}")
        if resp.status_code != 200:
            print(f"Equipo {team_id}: HTTP {resp.status_code} al buscar su liga, cuenta como otra liga.",
                  file=sys.stderr)
            mapa[str(team_id)] = {"liga": None, "fallo": True, "actualizado": ahora().isoformat()}
            return None
        codigos = [c.get("code") for c in resp.json().get("runningCompetitions", [])]
        liga = next((c for c in LIGAS.values() if c in codigos), None)
    mapa[str(team_id)] = {"liga": liga, "actualizado": ahora().isoformat()}
    return liga


def historial_champions(team_id, factor, cache, codigo="CL"):
    """Lo que un equipo marcó y encajó en sus partidos de Champions de esta
    temporada y la anterior, y lo que se esperaba de él en esos partidos: la
    media de la Champions de esa temporada por ESCALA_CHAMPIONS, por su nivel de
    liga y entre el del rival (al revés para lo encajado). Los partidos los
    bajaron ya obtener_promedio_liga y obtener_prior_liga; solo puede costar
    alguna petición la liga de un rival que aún no esté en la caché."""
    gf = gc = esperado_f = esperado_c = 0.0
    n = 0
    for entrada in (cache.get("ligas", {}).get(codigo), cache.get("priors", {}).get(codigo)):
        if not entrada:
            continue
        mu_l, mu_v = entrada["avg_local"], entrada["avg_visita"]
        for rival, en_casa, a_favor, en_contra in entrada.get("historial", {}).get(str(team_id), []):
            f_rival = FACTOR_LIGA.get(liga_domestica(rival, cache), FACTOR_OTRA_LIGA)
            if en_casa:
                esperado_f += mu_l * ESCALA_CHAMPIONS[0] * factor / f_rival
                esperado_c += mu_v * ESCALA_CHAMPIONS[1] * f_rival / factor
            else:
                esperado_f += mu_v * ESCALA_CHAMPIONS[1] * factor / f_rival
                esperado_c += mu_l * ESCALA_CHAMPIONS[0] * f_rival / factor
            gf += a_favor
            gc += en_contra
            n += 1
    return {"partidos": n, "gf": gf, "gc": gc, "esperado_f": esperado_f, "esperado_c": esperado_c}


def fuerzas_champions(team_id, cache):
    """Ataque y defensa de un equipo para un partido de Champions: su fuerza en
    su liga nacional (la misma de sus partidos de liga, obtener_fuerzas_liga),
    atenuada con EXPONENTE_FUERZA_CHAMPIONS, el nivel de su liga y su historial
    en la Champions (historial_champions). Un equipo de otra liga cuenta como un
    equipo medio de FACTOR_OTRA_LIGA, corregido por su historial."""
    liga = liga_domestica(team_id, cache)
    factor = FACTOR_LIGA.get(liga, FACTOR_OTRA_LIGA)
    h = historial_champions(team_id, factor, cache)
    ataque_cl, defensa_cl = multiplicadores_historial(h)
    historial = {"partidos_cl": h["partidos"], "ataque_cl": ataque_cl, "defensa_cl": defensa_cl}
    if liga is None:
        return {"liga": None, "nombre_liga": None, "factor": FACTOR_OTRA_LIGA,
                "ataque": 1.0, "defensa": 1.0, "muestra": 0, **historial}
    f = fuerza_equipo(obtener_fuerzas_liga(liga, cache), team_id)
    b = EXPONENTE_FUERZA_CHAMPIONS
    nombre = next((k for k, v in LIGAS.items() if v == liga), liga)
    return {"liga": liga, "nombre_liga": nombre, "factor": factor,
            "ataque": f["ataque"] ** b, "defensa": f["defensa"] ** b, "muestra": f["partidos"], **historial}


# ==========================================
# BUSCAR EL PRIMER DÍA CON PARTIDOS (hoy, luego mañana, etc.)
# ==========================================
def etiqueta_de_dia(fecha, hoy):
    """'Hoy', 'Mañana', o el día de la semana con la fecha."""
    dias = (fecha - hoy).days
    if dias == 0:
        return "Hoy"
    if dias == 1:
        return "Mañana"
    return DIAS_SEMANA[fecha.weekday()].capitalize()


def obtener_fixtures(cache, forzar=False):
    """Todos los partidos por jugar en la ventana, agrupados por día local.

    IMPORTANTE: usa /competitions/{codigo}/matches y NO el endpoint global
    /v4/matches. En el plan free el global responde HTTP 200 con lista VACÍA en vez
    de dar un 403, así que parece que simplemente no hay partidos.

    La lista se cachea HORAS_VALIDEZ_FIXTURES. Los partidos que ya empezaron se
    descartan al leer, no al pedir, así que la caché no hace que se muestren partidos
    viejos. La caché se invalida sola cuando cambia el día, porque el rango de fechas
    forma parte de la clave.
    """
    hoy = ahora().date()
    hasta = hoy + timedelta(days=MAX_DIAS_BUSQUEDA)
    rango = f"{hoy}/{hasta}"
    guardadas = cache.setdefault("fixtures", {})

    debug = []
    por_fecha = defaultdict(list)
    ahora_utc = datetime.now(timezone.utc)

    for nombre_liga, codigo in {**LIGAS, **TORNEOS}.items():
        entrada = guardadas.get(codigo)
        vigente = (entrada and not forzar
                   and entrada.get("rango") == rango
                   and entrada.get("actualizado")
                   and ahora() - _parsear_fecha(entrada["actualizado"])
                       < timedelta(hours=HORAS_VALIDEZ_FIXTURES))

        if vigente:
            matches = entrada["matches"]
            edad = int((ahora() - _parsear_fecha(entrada["actualizado"])).total_seconds() / 60)
            info = {"liga": codigo, "origen": f"caché ({edad} min)", "http_status": None}
        else:
            resp = get_con_pausa(f"{BASE_URL}/competitions/{codigo}/matches", {
                "dateFrom": hoy.isoformat(),
                "dateTo": hasta.isoformat(),
                # solo lo que aún no se ha jugado: es una web de pronósticos
                "status": "SCHEDULED,TIMED",
            })
            body = resp.json() if resp.status_code == 200 else {}
            matches = body.get("matches", [])
            info = {"liga": codigo, "origen": "API", "http_status": resp.status_code,
                    "mensaje_api": body.get("message")}
            if resp.status_code == 200:
                guardadas[codigo] = {"matches": matches, "rango": rango,
                                     "actualizado": ahora().isoformat()}
            elif entrada and entrada.get("rango") == rango:
                # la API falló pero teníamos algo del mismo rango: mejor eso que nada
                matches = entrada["matches"]
                info["origen"] = "caché (la API falló)"

        vivos = 0
        for m in matches:
            if not (m.get("homeTeam") or {}).get("id") or not (m.get("awayTeam") or {}).get("id"):
                continue   # eliminatoria con un cruce todavía sin decidir
            dt = datetime.fromisoformat(m["utcDate"].replace("Z", "+00:00"))
            if dt <= ahora_utc:
                continue   # ya empezó: fuera, aunque la caché aún lo traiga
            p = dict(m)
            # el endpoint por competición no repite el bloque "competition" en cada
            # partido, así que se lo inyectamos: el resto del pipeline lo usa
            p["competition"] = {"code": codigo, "name": nombre_liga}
            # la fecha viene en UTC; a hora local para que "hoy" signifique lo mismo
            p["_fecha_local"] = dt.astimezone(TZ)
            por_fecha[p["_fecha_local"].date()].append(p)
            vivos += 1

        info.update({"rango_consultado": rango, "en_lista": len(matches),
                     "por_jugar": vivos, "hora_servidor_local": ahora().isoformat()})
        debug.append(info)

    for fecha in por_fecha:
        por_fecha[fecha].sort(key=lambda m: m["utcDate"])
    return por_fecha, debug


# ==========================================
# PIPELINE COMPLETO (corre en un hilo de fondo)
# ==========================================
def _predicciones_previas(estado):
    """Predicciones ya calculadas en pasadas anteriores, indexadas por id de partido."""
    previas = {}
    for dia in estado.get("dias", []):
        for p in dia.get("partidos", []):
            if p.get("id") is not None and p.get("prob_local") is not None:
                previas[p["id"]] = p
    return previas


def _sigue_fresca(partido):
    calculado = partido.get("calculado")
    if not calculado or partido.get("version_modelo") != VERSION_MODELO:
        return False
    return ahora() - _parsear_fecha(calculado) < timedelta(hours=HORAS_VALIDEZ_PREDICCION)


def _escudo(equipo):
    """URL del escudo solo si es https: va a parar a un <img src> en la web, y lo
    que manda la API externa no se pinta sin filtrar."""
    url = equipo.get("crest") or ""
    return url if url.startswith("https://") else None


def _ficha_base(match):
    """Los datos del partido que se conocen sin gastar ni una petición."""
    local, visita = match["homeTeam"], match["awayTeam"]
    return {
        "id": match["id"],
        "local": local["name"],
        "visita": visita["name"],
        # el id de cada equipo: la web de Cloudflare enlaza con su página (#/equipo/86)
        "local_id": local["id"],
        "visita_id": visita["id"],
        # nombre corto, abreviatura de tres letras y escudo: vienen ya en la misma
        # respuesta del calendario, así que no cuestan peticiones. Con .get() porque
        # la web funciona igual si algún equipo no los trae.
        "local_corto": local.get("shortName"),
        "visita_corto": visita.get("shortName"),
        "local_sigla": local.get("tla"),
        "visita_sigla": visita.get("tla"),
        "local_escudo": _escudo(local),
        "visita_escudo": _escudo(visita),
        "liga": match["competition"]["name"],
        # código estable ("PD", "PL"...) para que la web pueda agrupar por liga
        # sin depender del nombre, que puede venir escrito de formas distintas
        "liga_codigo": match["competition"]["code"],
        "hora": match["_fecha_local"].strftime("%H:%M"),
        "utcDate": match["utcDate"],
    }


def _construir_estado(por_fecha, calculadas, estado_texto, debug=None):
    """Arma el JSON que consume la web: días en orden, partidos en orden de hora."""
    hoy = ahora().date()
    dias = []
    pendientes = 0
    total = 0
    for fecha in sorted(por_fecha):
        partidos = []
        for m in por_fecha[fecha]:
            total += 1
            ficha = calculadas.get(m["id"])
            if ficha is None:
                # todavía sin calcular: se muestra igualmente, con los datos que
                # ya tenemos, para que se vea el calendario completo desde el principio
                ficha = dict(_ficha_base(m), pendiente=True)
                pendientes += 1
            partidos.append(ficha)
        dias.append({
            "fecha": fecha.isoformat(),
            "etiqueta": etiqueta_de_dia(fecha, hoy),
            "partidos": partidos,
        })

    estado = {
        "estado": estado_texto,
        "dias": dias,
        "total": total,
        "pendientes": pendientes,
        "requests_gastadas": _requests_gastadas,
        "ultima_actualizacion": ahora().isoformat(),
    }
    if debug is not None:
        estado["debug_busqueda"] = debug
    return estado


def correr_actualizacion(forzar=False):
    """Calcula las predicciones de la ventana completa, poco a poco.

    Cada ejecución gasta como mucho PRESUPUESTO_REQUESTS peticiones. Lo que no
    da tiempo a calcular queda marcado como pendiente y lo recoge la siguiente
    ejecución, que empieza por los partidos más cercanos. Las predicciones ya
    hechas se conservan mientras sigan frescas, así el presupuesto se gasta en
    lo que falta y no en rehacer lo mismo.
    """
    global actualizando_ahora
    if actualizando_ahora:
        return  # ya hay una actualización en curso, no dupliques
    actualizando_ahora = True
    reset_presupuesto()

    try:
        cache = cargar_cache()
        por_fecha, debug = obtener_fixtures(cache, forzar=forzar)
        guardar_cache(cache)   # que la lista recién pedida no se pierda
                               # si la pasada se corta a la mitad

        if not por_fecha:
            escribir_estado({
                "estado": "sin_partidos",
                "dias": [],
                "total": 0,
                "pendientes": 0,
                "ultima_actualizacion": ahora().isoformat(),
                "debug_busqueda": debug,
            })
            return

        # Arrancamos de lo que ya había calculado y sigue siendo válido.
        previas = _predicciones_previas(leer_estado())
        calculadas = {}
        for fecha in por_fecha:
            for m in por_fecha[fecha]:
                anterior = previas.get(m["id"])
                if anterior and _sigue_fresca(anterior):
                    calculadas[m["id"]] = anterior

        # Se pinta ya el calendario entero: los partidos sin número salen como
        # pendientes en vez de no aparecer.
        escribir_estado(_construir_estado(por_fecha, calculadas, "actualizando", debug))

        # Orden cronológico: lo más cercano primero, que es lo que interesa antes.
        cola = [m for fecha in sorted(por_fecha) for m in por_fecha[fecha]
                if m["id"] not in calculadas]

        agotado = False
        for match in cola:
            # Un partido de una liga ya bajada no gasta peticiones, así que se
            # calcula igual aunque quede poco presupuesto. Solo paramos cuando de
            # verdad se agotó.
            if presupuesto_agotado():
                agotado = True
                break

            local_id = match["homeTeam"]["id"]
            visita_id = match["awayTeam"]["id"]
            codigo_liga = match["competition"]["code"]

            promedio_liga = obtener_promedio_liga(codigo_liga, cache)
            extra = {}
            if codigo_liga in TORNEOS.values():
                f_local = fuerzas_champions(local_id, cache)
                f_visita = fuerzas_champions(visita_id, cache)
                xg_local, xg_visita = calcular_xg_champions(f_local, f_visita, promedio_liga)
                muestra_local, muestra_visita = f_local["muestra"], f_visita["muestra"]
                # de qué liga sale cada equipo, con qué nivel y qué dice su historial
                # en la Champions: la web lo explica
                extra["champions"] = {lado: {"liga": f["liga"], "nombre_liga": f["nombre_liga"],
                                             "factor": f["factor"], "partidos_cl": f["partidos_cl"],
                                             "ataque_cl": round(f["ataque_cl"], 2),
                                             "defensa_cl": round(f["defensa_cl"], 2)}
                                      for lado, f in (("local", f_local), ("visita", f_visita))}
            else:
                fuerzas = obtener_fuerzas_liga(codigo_liga, cache)
                f_local = fuerza_equipo(fuerzas, local_id)
                f_visita = fuerza_equipo(fuerzas, visita_id)
                xg_local, xg_visita = calcular_xg_partido(f_local, f_visita, promedio_liga)
                muestra_local, muestra_visita = f_local["partidos"], f_visita["partidos"]
            probs = calcular_poisson(xg_local, xg_visita)
            goles = mercados_de_goles(xg_local, xg_visita, promedio_liga)

            calculadas[match["id"]] = dict(
                _ficha_base(match),
                xg_local=xg_local, xg_visita=xg_visita,
                # la media de goles de la liga con la que se calculó: la base "equipo
                # medio" del registro en vivo del Worker
                media_local=round(promedio_liga["avg_local"], 3),
                media_visita=round(promedio_liga["avg_visita"], 3),
                version_modelo=VERSION_MODELO,
                # cuántos partidos de liga (esta temporada y las dos anteriores) hay detrás
                # de cada equipo: si son pocos, la predicción está dominada por el
                # prior y conviene saberlo
                muestra_local=muestra_local,
                muestra_visita=muestra_visita,
                calculado=ahora().isoformat(),
                pendiente=False,
                **probs, **goles, **extra
            )

            # se escribe el progreso DESPUÉS de cada partido -> la web los va
            # rellenando de uno en uno en vez de todos de golpe al final
            escribir_estado(_construir_estado(por_fecha, calculadas, "actualizando", debug))
            guardar_cache(cache)

        guardar_cache(cache)
        # "parcial" = quedan partidos sin calcular y hay que esperar a la siguiente
        # pasada del cron. "listo" = la ventana entera tiene número.
        final = _construir_estado(por_fecha, calculadas,
                                  "parcial" if agotado else "listo", debug)
        escribir_estado(final)

    except Exception as e:
        print(f"Error en la actualización: {e}", file=sys.stderr)
        estado = leer_estado()
        estado["estado"] = "error"
        estado["error"] = str(e)
        escribir_estado(estado)
    finally:
        actualizando_ahora = False


# ==========================================
# /api/ligas: qué ancla, qué media y con cuántos partidos va cada liga
# ==========================================
def ligas_publicas():
    """Qué ancla y qué media está usando cada liga. Sirve para comprobar de un
    vistazo que cada una va con sus propios números y no con los de otra."""
    cache = cargar_cache()
    salida = {}
    for nombre, codigo in {**LIGAS, **TORNEOS}.items():
        p = cache.get("priors", {}).get(codigo)
        m = cache.get("ligas", {}).get(codigo)
        salida[codigo] = {
            "nombre": nombre,
            "ancla": (p or {}).get("origen", "sin calcular"),
            "ancla_local": round((p or {}).get("avg_local", 0), 3) or None,
            "ancla_visita": round((p or {}).get("avg_visita", 0), 3) or None,
            "ancla_partidos": (p or {}).get("partidos"),
            "media_usada_local": round((m or {}).get("avg_local", 0), 3) or None,
            "media_usada_visita": round((m or {}).get("avg_visita", 0), 3) or None,
            "partidos_esta_temporada": (m or {}).get("partidos"),
        }
        if codigo in LIGAS.values():
            # con cuántos partidos (de hasta tres temporadas) se ajustaron sus fuerzas
            salida[codigo]["partidos_fuerzas"] = (cache.get("fuerzas", {}).get(codigo) or {}).get("partidos")
        if codigo in DIVISION_TIROS:
            # con cuántos partidos se ajustaron sus fuerzas con tiros a puerta (football-data.co.uk)
            f = cache.get("fuerzas", {}).get(codigo) or {}
            salida[codigo]["tiros"] = {
                "partidos_con_tiros": f.get("con_tiros"),
                "exponente": round(f["exponente"], 4) if "exponente" in f else None,
                "fallo": f.get("tiros_fallo"),
            }
    return salida
