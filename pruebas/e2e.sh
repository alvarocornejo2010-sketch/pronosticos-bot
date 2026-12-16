#!/usr/bin/env bash
# Prueba de punta a punta: la pasada de Python (datos.py + validacion.py, servida por Flask, app.py) y el Worker (wrangler dev,
# con su D1 local y el cron lanzado a mano) contra la API falsa, que es determinista.
# Los dos tienen que servir exactamente lo mismo en /api/estado, /api/ligas y
# /api/validacion; ninguna pasada puede morir; y, con la web llena, todas las
# predicciones caducan a la vez y la web tiene que seguir enseñando números
# (caducidad.py), un calendario que llega incompleto no le quita partidos a la
# primera (calendario.py), /partido/123 lleva la tarjeta de ese partido
# (compartir.py), la web es instalable y tiene robots.txt y sitemap
# (descubrir.py), las visitas se cuentan como deben (visitas.py), las cuentas
# funcionan de crear a borrar, con correo y Turnstile (cuentas.py), la porra contra el modelo
# guarda lo que se elige y lo compara con la web (porra.py), los avisos de Mis
# equipos llegan cifrados y firmados al servicio de avisos de mentira (avisos.mjs) y la
# página de cada equipo trae su tabla, su fuerza, su forma y lo que dijo la web (equipos.py),
# la previa de cada partido trae el cara a cara y la forma en casa / fuera (previa.py),
# el historial de aciertos suma bien cada semana y tiene su página (resultados.py),
# el calendario de Mis equipos es un .ics bien hecho que sigue a sus equipos (ics.py), la
# limpieza del día borra lo caducado (limpieza.py) y el cron avisa a IndexNow de las páginas
# nuevas (indexnow.py, contra dos IndexNow de mentira de la API falsa: uno que responde 429 y
# otro que acepta), y la vigilancia de GitHub pasa con la web sana y falla si el cron muere
# o un CSV de tiros no se baja (salud.py). Los tiros a puerta salen de los CSV de football-data.co.uk de mentira de
# la API falsa (TIROS_BASE), en los dos.
#
# Uso: bash pruebas/e2e.sh   (antes: npm ci y pip install -r requirements.txt)
# Las variables del Worker van con --var, que manda sobre .dev.vars: tu token de
# verdad, si lo tienes ahí, no se usa. Puertos: P_API (5091), P_W (8788) y el inspector
# del Worker, P_INS (9230), por el que se mide su CPU (medir_cpu.py).
# MAX_MS: CPU máxima por pasada que se tolera, medida en el isolate del Worker como la
# cuenta Cloudflare (sin el SQLite de la D1 local). En local sale más que en producción
# (el perfilador, otra máquina): con la web al día, 6-13 ms por pasada; llenándola desde
# cero, hasta ~37. Sirve para cazar un salto, no para medir el límite de 10.
set -euo pipefail
REPO=$(cd "$(dirname "$0")/.." && pwd)
P_API=${P_API:-5091}
P_W=${P_W:-8788}
P_INS=${P_INS:-9230}
MAX_MS=${MAX_MS:-60}
TMP=$(mktemp -d)
API_PID=""

parar() {
  [ -n "$API_PID" ] && kill "$API_PID" 2>/dev/null || true
  pkill -f -- "--persist-to $TMP/d1" 2>/dev/null || true
  pkill -f -- "workerd serve.*127.0.0.1:$P_W" 2>/dev/null || true
  rm -rf "$TMP"
}
trap parar EXIT

esperar() {   # esperar URL: hasta 90 s a que responda 200
  for _ in $(seq 1 90); do
    [ "$(curl -s -o /dev/null -w '%{http_code}' "$1" || true)" = "200" ] && return 0
    sleep 1
  done
  echo "no responde: $1" >&2
  return 1
}

python3 "$REPO/pruebas/api_falsa.py" "$P_API" > "$TMP/api.log" 2>&1 &
API_PID=$!
esperar "http://127.0.0.1:$P_API/__stats"

# el secreto de las rutas del dueño (UPDATE_SECRET): 32 caracteres o más, como en producción
SECRETO=secreto_de_prueba_de_32_caracteres_o_mas

echo "== Flask"
python3 "$REPO/pruebas/correr_flask.py" "$P_API" "$TMP/flask.json"
curl -s "http://127.0.0.1:$P_API/__reset" > /dev/null

echo "== Worker"
# la D1 local nace de las migraciones, como la de producción (no de ESQUEMA de almacen.js)
(cd "$REPO" && WRANGLER_SEND_METRICS=false npx wrangler d1 migrations apply pronosticos-bot --local --persist-to "$TMP/d1" \
  > "$TMP/migraciones.log" 2>&1) || { cat "$TMP/migraciones.log"; exit 1; }
grep -c "✅" "$TMP/migraciones.log" | xargs -I{} echo "migraciones aplicadas a la D1 local: {}"
(cd "$REPO" && WRANGLER_SEND_METRICS=false npx wrangler dev --test-scheduled --port "$P_W" --ip 127.0.0.1 --inspector-port "$P_INS" \
  --persist-to "$TMP/d1" \
  --var FOOTBALL_DATA_TOKEN:token_falso_de_prueba --var "UPDATE_SECRET:$SECRETO" \
  --var "API_BASE:http://127.0.0.1:$P_API/v4" --var PAUSA_ENTRE_REQUESTS:0 \
  --var MIN_MINUTOS_ACTUALIZACION:25 --var AUTO_VALIDAR:1 --var PRESUPUESTO_REQUESTS:6 \
  --var MAX_BYTES_PASADA:350000 --var MAX_CALCULOS_PASADA:40 --var MAX_VISITAS_DIA:60 \
  --var MAX_CUENTAS_DIA:4 --var MAX_INTENTOS_DIA:120 --var MAX_ESCRITURAS_CUENTAS_DIA:600 --var MINUTOS_CLASIFICACION:0 \
  --var TURNSTILE_SITEKEY:clave_de_sitio_falsa --var TURNSTILE_SECRET:secreto_turnstile_falso \
  --var "TURNSTILE_VERIFICAR:http://127.0.0.1:$P_API/turnstile/v0/siteverify" \
  --var "PUSH_PRUEBA:http://127.0.0.1:$P_API" --var AVISO_ANTES_MIN:20160 --var MAX_ENVIOS_PASADA:3 \
  --var MAX_CALENDARIOS_DIA:5 --var "INDEXNOW_URL:http://127.0.0.1:$P_API/indexnow-lleno,http://127.0.0.1:$P_API/indexnow" \
  --var "TIROS_BASE:http://127.0.0.1:$P_API" \
  > "$TMP/wrangler.log" 2>&1) &
esperar "http://127.0.0.1:$P_W/salud"
python3 "$REPO/pruebas/correr_cron.py" "$P_W" "$P_INS" 600 "$MAX_MS" | tail -4

echo "== Flask contra el Worker"
python3 "$REPO/pruebas/comparar.py" "$TMP/flask.json" "http://127.0.0.1:$P_W"
muertas=$(grep -c '"muertes":[1-9]' "$TMP/wrangler.log" || true)
echo "pasadas muertas: $muertas"
[ "$muertas" = "0" ]
curl -s "http://127.0.0.1:$P_API/__stats" | python3 -c "import json,sys; print('peticiones del Worker:', json.load(sys.stdin)['total'])"
# la temporada anterior de la Championship trae 5 partidos de playoff: no cuentan
curl -s "http://127.0.0.1:$P_W/api/ligas" | python3 -c "import json,sys; n = json.load(sys.stdin)['ELC']['ancla_partidos']; print('Championship, temporada anterior:', n, 'partidos de liga'); assert n == 552, n"
# los tiros a puerta (los CSV de la API falsa): las 8 ligas que los tienen se ajustaron con
# ellos (menos los 4 partidos más recientes de cada una, que la API falsa aún no publica, y los
# que traen el tiro en blanco), con el exponente casi entero; el Brasileirão y la Champions, sin
curl -s "http://127.0.0.1:$P_W/api/ligas" | python3 -c "
import json, sys
d = json.load(sys.stdin)
t = {c: d[c].get('tiros') for c in d}
assert t['BSA'] is None and t['CL'] is None, t
for c, v in t.items():
    if c not in ('BSA', 'CL'):
        assert v and v['partidos_con_tiros'] > 300 and 1.18 < v['exponente'] <= 1.2 and v['fallo'] is False, (c, v)
print('tiros a puerta:', ', '.join(f\"{c} {v['partidos_con_tiros']}\" for c, v in t.items() if v))
# el filtro empieza en la temporada de antes de la anterior (modelo 7): sus partidos van además
# de los de la anterior y los de esta; el Brasileirão, sin la anterior (la API falsa da 403), no
# la usa, y ni la pide
for c, x in d.items():
    if c == 'CL':
        assert 'partidos_fuerzas' not in x, x
    elif c == 'BSA':
        assert x['partidos_fuerzas'] == x['partidos_esta_temporada'], (c, x)
    else:
        assert x['partidos_fuerzas'] > x['ancla_partidos'] + x['partidos_esta_temporada'] + 100, (c, x)
print('partidos de las fuerzas:', ', '.join(f\"{c} {x['partidos_fuerzas']}\" for c, x in d.items() if c != 'CL'))"
(cd "$REPO" && python3 -c "
import datos, modelo
datos.TIROS_BASE = 'http://127.0.0.1:9'          # nadie escucha: el CSV falla
cache = {}
e = datos.obtener_tiros_liga('PL', 2026, 'actual', cache)
assert e['fallo'] and e['filas'] == [], e
assert datos.obtener_tiros_liga('PL', 2026, 'actual', cache) is e   # no se pide en cada pasada
f = modelo.ajustar_fuerzas(modelo.casar_tiros([[20000 + k, k % 4, (k + 1) % 4, 1, 0] for k in range(40)], e['filas']), [])
assert f['con_tiros'] == 0 and f['exponente'] == 1.0, f
print('Flask: un CSV de tiros que falla se apunta, no se pide en cada pasada y el modelo sigue con los goles')")

echo "== Tablas y lo que falta de cada temporada"
python3 "$REPO/pruebas/tablas.py" "$P_W" "$P_INS" "$P_API" "$MAX_MS"

echo "== Sondeo (ETag y 304)"
python3 "$REPO/pruebas/sondeo.py" "$P_W"

echo "== Caducidad"
python3 "$REPO/pruebas/caducidad.py" "$P_W" "$TMP/d1" | tail -3

echo "== Calendario incompleto"
python3 "$REPO/pruebas/calendario.py" "$P_W" "$P_API" "$SECRETO"

echo "== Compartir"
python3 "$REPO/pruebas/compartir.py" "$P_W"

echo "== Instalable y buscadores"
python3 "$REPO/pruebas/descubrir.py" "$P_W"
(cd "$REPO" && python3 -c "import app; r = app.app.test_client().get('/privacidad'); assert r.status_code == 200 and 'Ley N.º 29733' in r.get_data(as_text=True) and \"script-src 'self'\" in r.headers['Content-Security-Policy'], r; print('Flask: /privacidad es la misma página, con la CSP de la web')")

echo "== Visitas"
python3 "$REPO/pruebas/visitas.py" "$P_W" "$SECRETO"

echo "== Secreto de las rutas del dueño"
python3 "$REPO/pruebas/secreto.py" "$P_W" "$SECRETO" "$TMP/wrangler.log"

echo "== Cuentas"
python3 "$REPO/pruebas/cuentas.py" "$P_W" "$TMP/d1" "$SECRETO"

echo "== Porra contra el modelo"
python3 "$REPO/pruebas/porra.py" "$P_W" "$TMP/d1"

echo "== Avisos de Mis equipos"
node --no-warnings "$REPO/pruebas/avisos.mjs" "$P_W" "$P_INS" "$P_API" "$TMP/d1" "$TMP/wrangler.log" "$SECRETO" "$MAX_MS"
(cd "$REPO" && python3 -c "import app; r = app.app.test_client().get('/api/avisos').get_json(); assert r == {'disponible': False}, r; print('Flask: /api/avisos responde disponible: false')")

echo "== Página de cada equipo"
python3 "$REPO/pruebas/equipos.py" "$P_W" "$P_INS" "$TMP/d1" "$MAX_MS"
(cd "$REPO" && python3 -c "import app; c = app.app.test_client(); r = c.get('/api/equipo/86').get_json(); assert r['estado'] == 'no_disponible', r; assert c.get('/equipo/86').status_code == 200; print('Flask: /api/equipo responde no_disponible y /equipo/86 es la web')")

echo "== Previa de cada partido"
python3 "$REPO/pruebas/previa.py" "$P_W" "$P_INS" "$TMP/d1" "$MAX_MS"
(cd "$REPO" && python3 -c "import app; r = app.app.test_client().get('/api/previa/123').get_json(); assert r['estado'] == 'no_disponible', r; print('Flask: /api/previa responde no_disponible')")

echo "== Historial de aciertos"
python3 "$REPO/pruebas/resultados.py" "$P_W" "$P_INS" "$TMP/d1" "$MAX_MS"
(cd "$REPO" && python3 -c "import app; c = app.app.test_client(); r = c.get('/api/resultados').get_json(); assert r['estado'] == 'no_disponible', r; assert c.get('/resultados').status_code == 200 and c.get('/resultados/2026-10-26').status_code == 200; print('Flask: /api/resultados responde no_disponible y /resultados es la web')")

echo "== Interfaz (Playwright)"
node "$REPO/pruebas/interfaz.mjs" "$P_W" "$P_API" "$SECRETO"

echo "== Calendario de Mis equipos"
python3 "$REPO/pruebas/ics.py" "$P_W" "$P_INS" "$TMP/d1" "$SECRETO" "$MAX_MS"
(cd "$REPO" && python3 -c "import app; r = app.app.test_client().post('/api/calendario', json={}); assert r.status_code == 404 and r.get_json() == {'disponible': False}, r; print('Flask: /api/calendario no existe')")

echo "== Limpieza del día"
python3 "$REPO/pruebas/limpieza.py" "$P_W" "$TMP/d1"

echo "== IndexNow"
python3 "$REPO/pruebas/indexnow.py" "$P_W" "$P_API" "$TMP/d1"

echo "== Vigilancia (/salud)"
python3 "$REPO/pruebas/salud.py" "$P_W" "$TMP/d1" "$SECRETO"
echo "e2e: OK"
