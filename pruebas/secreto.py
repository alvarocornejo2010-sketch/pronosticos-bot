"""El secreto de las rutas del dueño (UPDATE_SECRET, worker/secreto.js) contra el Worker
de wrangler dev: en la cabecera Authorization: Bearer; ?token= aún vale, con su aviso; el
freno por IP antes de comparar (a la sexta en un minuto desde la misma IP, 429, aunque el
secreto sea el bueno); la página del panel que pide el secreto en un campo; y que el
Worker no escribe el secreto en sus logs.

Uso: python pruebas/secreto.py PUERTO_WORKER UPDATE_SECRET LOG_WRANGLER"""
import json, sys, urllib.error, urllib.request
from itertools import count

W, SECRETO, LOG = f"http://127.0.0.1:{sys.argv[1]}", sys.argv[2], sys.argv[3]
IPS = count(1)   # cada petición desde su IP, salvo las del freno: así no se frenan entre sí


def pedir(ruta, cabeceras=None, ip=None):
    n = next(IPS)
    cab = {"CF-Connecting-IP": ip or f"10.66.{n // 250}.{n % 250 + 1}", **(cabeceras or {})}
    try:
        r = urllib.request.urlopen(urllib.request.Request(W + ruta, headers=cab))
        return r.status, r.headers, r.read().decode()
    except urllib.error.HTTPError as e:
        return e.code, e.headers, e.read().decode()


bearer = lambda s: {"Authorization": f"Bearer {s}"}

# en la cabecera, sin aviso
c, h, cuerpo = pedir("/api/visitas", bearer(SECRETO))
assert c == 200 and "aviso" not in json.loads(cuerpo) and "semana" in json.loads(cuerpo), (c, cuerpo[:200])
c, _, cuerpo = pedir("/actualizar", bearer(SECRETO))
assert c == 200 and "mensaje" in json.loads(cuerpo) and "aviso" not in json.loads(cuerpo), (c, cuerpo)
assert pedir("/api/visitas", {"Authorization": f"bearer  {SECRETO} "})[0] == 200   # sin mirar mayúsculas ni espacios
print("cabecera Authorization: Bearer: /api/visitas y /actualizar responden, sin aviso")

# sin secreto, 401 con WWW-Authenticate; mal, 403; otro esquema (Basic), como sin secreto
for ruta in ("/api/visitas", "/actualizar", "/validar"):
    c, h, _ = pedir(ruta)
    assert c == 401 and h["WWW-Authenticate"].startswith("Bearer"), (ruta, c)
    assert pedir(ruta, bearer(SECRETO + "x"))[0] == 403, ruta
    assert pedir(ruta, {"Authorization": "Basic " + SECRETO})[0] == 401, ruta
    assert pedir(ruta + "?token=" + "y" * 40)[0] == 403, ruta
print("sin secreto, 401 (con WWW-Authenticate: Bearer); con uno malo, en la cabecera o en la URL, 403")

# ?token= aún vale, con el aviso; la cabecera manda sobre ?token=
c, _, cuerpo = pedir("/api/visitas?token=" + SECRETO)
d = json.loads(cuerpo)
assert c == 200 and "Authorization" in d["aviso"] and "semana" in d, (c, cuerpo[:200])
c, _, cuerpo = pedir("/actualizar?token=" + SECRETO)
assert c == 200 and "aviso" in json.loads(cuerpo), cuerpo
assert pedir("/api/visitas?token=" + "y" * 40, bearer(SECRETO))[0] == 200
assert pedir("/api/visitas?token=" + SECRETO, bearer("y" * 40))[0] == 403
c, h, html = pedir("/visitas?token=" + SECRETO)
assert c == 200 and 'class="aviso"' in html and "Authorization" in html and "<script" not in html, c
print("?token= aún vale, con su aviso (en el JSON y arriba del panel); la cabecera manda sobre ?token=")

# el freno por IP, antes de comparar: cinco por minuto desde una IP, buenas o malas
IP = "10.99.0.7"
assert pedir("/api/visitas", bearer("z" * 40), ip=IP)[0] == 403
for _ in range(4):
    assert pedir("/api/visitas", bearer(SECRETO), ip=IP)[0] == 200
c, h, cuerpo = pedir("/api/visitas", bearer(SECRETO), ip=IP)
assert c == 429 and h["Retry-After"] == "60" and "semana" not in cuerpo, (c, cuerpo)
assert pedir("/actualizar?token=" + SECRETO, ip=IP)[0] == 429
assert pedir("/visitas", bearer("z" * 40), ip=IP)[0] == 429
assert pedir("/visitas", ip=IP)[0] == 200                       # la página del campo no trae secreto: no cuenta
assert pedir("/api/visitas", bearer(SECRETO), ip="10.99.0.8")[0] == 200
print("freno por IP: a la sexta en un minuto desde la misma IP, 429 aunque el secreto sea el bueno "
      "(y sin mirarlo); desde otra, entra")

# el panel: sin secreto, la página con el campo y su script, con su propia CSP
c, h, html = pedir("/visitas")
csp = h["Content-Security-Policy"]
assert c == 200 and h["Content-Type"].startswith("text/html") and h["X-Robots-Tag"] == "noindex"
assert "script-src 'self'" in csp and "connect-src 'self'" in csp and "'unsafe-eval'" not in csp, csp
assert 'type="password"' in html and '<script src="/visitas-panel.js" defer></script>' in html
assert html.count("<script") == 1 and "Partidos más abiertos" not in html
c, h, js = pedir("/visitas-panel.js")
sin_comentarios = "\n".join(l for l in js.splitlines() if not l.lstrip().startswith("//"))
assert c == 200 and "javascript" in h["Content-Type"] and "Authorization" in sin_comentarios, c
assert not any(x in sin_comentarios for x in ("localStorage", "sessionStorage", "document.cookie", "indexedDB")), "el panel guarda algo"
c, h, html = pedir("/visitas", {**bearer(SECRETO), "Accept": "text/html"})
assert c == 200 and "Partidos más abiertos" in html and "script-src" not in h["Content-Security-Policy"]
print("/visitas sin secreto: un campo de contraseña y su script (CSP: script-src y connect-src 'self'); "
      "con el secreto en la cabecera, el panel")

# el Worker no escribe el secreto en sus logs: si sale en el de wrangler dev, es en la URL
# de una petición con ?token= (eso lo escribe wrangler, como los Logs de Cloudflare)
lineas = [l for l in open(LOG, encoding="utf-8", errors="replace") if SECRETO in l]
assert all("token=" + SECRETO in l for l in lineas), [l for l in lineas if "token=" not in l][:3]
print(f"logs: el secreto solo sale en la URL de las peticiones con ?token= ({len(lineas)} líneas), nunca el de la cabecera")
print("secreto: OK")
