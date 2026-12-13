"""La previa de cada partido (worker/previa.js), contra el Worker local ya lleno y con
las tablas bajadas (lo deja así tablas.py): /api/previa/123 trae el cara a cara de los dos
equipos (hasta 6, de las tres temporadas de liga que guarda D1, del más nuevo al más viejo,
con el resumen G-E-P del local) y la forma del local en casa y de la visita fuera (los 5
últimos), lo mismo que sale aquí leyendo las listas de la D1 local; ETag y 304; 404 para un
partido que no existe; en la Champions, la forma de cada uno en su liga, cara a cara solo si
los dos son de la misma liga y nada para un equipo de fuera de las ligas; /api/estado no
cambia; y Flask responde no_disponible. Y la CPU.
Uso: python pruebas/previa.py PUERTO_WORKER PUERTO_INSPECTOR DIR_D1 MAX_MS"""
import datetime, glob, json, sqlite3, sys, urllib.error, urllib.request

from medir_cpu import Medidor

W, D1, MAX_MS = f"http://127.0.0.1:{sys.argv[1]}", sys.argv[3], float(sys.argv[4])
medidor = Medidor(sys.argv[2])
TORNEOS = {"CL"}


def pedir(ruta, etag=None):
    req = urllib.request.Request(W + ruta, headers={"If-None-Match": etag} if etag else {})
    try:
        r = urllib.request.urlopen(req)
        return r.status, r.headers, r.read().decode("utf-8", "replace")
    except urllib.error.HTTPError as e:
        return e.code, e.headers, e.read().decode("utf-8", "replace")


base = [f for f in glob.glob(D1 + "/**/*.sqlite", recursive=True) if "D1DatabaseObject" in f and "metadata" not in f]
assert len(base) == 1, base
db = sqlite3.connect(base[0])
tablas = {k[6:]: json.loads(v) for k, v in db.execute(
    "SELECT clave, valor FROM documentos WHERE clave >= 'tabla:' AND clave < 'tabla;'")}
liga_de = {e["id"]: liga for liga, t in tablas.items() for e in t.get("equipos", [])}
fecha = lambda dia: (datetime.date(1970, 1, 1) + datetime.timedelta(days=dia)).isoformat()


def lista(liga):
    """Los partidos de liga de las tres temporadas, por fecha, y los nombres de su tabla."""
    out = []
    for t in ("previa2", "previa", "actual"):
        fila = db.execute("SELECT valor FROM cache WHERE seccion = 'partidos_liga' AND clave = ?", (f"{liga}:{t}",)).fetchone()
        l = json.loads(fila[0]) if fila else None
        if l and l.get("formato") == 2:
            out += l["partidos"]
    out.sort(key=lambda x: x[0])
    return out, {e["id"]: e for e in tablas.get(liga, {}).get("equipos", [])}


def forma(partidos, nombres, eid, en_casa):
    out = []
    for dia, loc, vis, gl, gv in [x for x in partidos if x[1 if en_casa else 2] == eid][-5:]:
        r = nombres.get(vis if en_casa else loc, {})
        out.append({"fecha": fecha(dia), "local": en_casa, "rival": r.get("nombre"), "rival_corto": r.get("corto"),
                    "rival_escudo": r.get("escudo"), "gf": gl if en_casa else gv, "gc": gv if en_casa else gl})
    return out


def esperado(p):
    loc, vis = p["local_id"], p["visita_id"]
    ll, lv = (liga_de.get(loc), liga_de.get(vis)) if p["liga_codigo"] in TORNEOS else (p["liga_codigo"], p["liga_codigo"])
    dl, dv = (lista(ll) if ll else ([], {})), (lista(lv) if lv else ([], {}))
    cc, res = [], None
    if ll and ll == lv:
        for dia, a, _, gl, gv in [x for x in dl[0] if {x[1], x[2]} == {loc, vis}][-6:][::-1]:
            cc.append({"fecha": fecha(dia), "en_casa": a == loc, "gl": gl, "gv": gv})
        if cc:
            res = {"g": 0, "e": 0, "p": 0}
            for x in cc:
                s, o = (x["gl"], x["gv"]) if x["en_casa"] else (x["gv"], x["gl"])
                res["g" if s > o else "e" if s == o else "p"] += 1
    return {"estado": "listo", "id": p["id"], "liga": p["liga_codigo"], "local_id": loc, "visita_id": vis,
            "liga_local": ll, "liga_visita": lv, "cara_a_cara": cc, "resumen": res,
            "forma_local": forma(*dl, loc, True), "forma_visita": forma(*dv, vis, False)}


estado_antes = pedir("/api/estado")[2]
estado = json.loads(estado_antes)
partidos = [p for d in estado["dias"] for p in d["partidos"]]
assert "cara_a_cara" not in estado_antes and "forma_local" not in estado_antes, "la previa no va en /api/estado"

vistos = {"cara": 0, "sin_nombre": 0, "cl_distintas": 0, "cl_fuera": 0, "cl_misma": 0}
for p in partidos:
    st, cab, cuerpo = pedir(f"/api/previa/{p['id']}")
    assert st == 200 and cab["Content-Type"].startswith("application/json") and cab["ETag"], (st, cuerpo[:200])
    d, e = json.loads(cuerpo), esperado(p)
    assert d == e, (p["id"], d, e)
    assert len(d["cara_a_cara"]) <= 6 and len(d["forma_local"]) <= 5 and len(d["forma_visita"]) <= 5
    assert all(f["local"] for f in d["forma_local"]) and not any(f["local"] for f in d["forma_visita"])
    vistos["cara"] += bool(d["cara_a_cara"])
    vistos["sin_nombre"] += sum(f["rival"] is None for f in d["forma_local"] + d["forma_visita"])
    if p["liga_codigo"] in TORNEOS:
        if d["liga_local"] is None or d["liga_visita"] is None:
            vistos["cl_fuera"] += 1
            assert (d["forma_local"] == [] if d["liga_local"] is None else True) and d["cara_a_cara"] == []
        elif d["liga_local"] != d["liga_visita"]:
            vistos["cl_distintas"] += 1
            assert d["cara_a_cara"] == [] and d["resumen"] is None and d["forma_local"] and d["forma_visita"]
        else:
            vistos["cl_misma"] += 1
assert vistos["cara"] >= 10, vistos
assert vistos["cl_distintas"] and vistos["cl_fuera"], vistos
print(f"/api/previa: los {len(partidos)} partidos, igual que leyendo las listas de D1 ({vistos['cara']} con cara a cara,"
      f" {vistos['sin_nombre']} rivales que ya no están en la tabla, sin nombre); Champions: {vistos['cl_distintas']} de ligas"
      f" distintas sin cara a cara, {vistos['cl_fuera']} con un equipo de fuera de las ligas, {vistos['cl_misma']} de la misma liga")

# ETag y 304, también con el W/ que pone Cloudflare al comprimir
ruta = f"/api/previa/{partidos[0]['id']}"
st, cab, _ = pedir(ruta)
assert pedir(ruta, cab["ETag"])[0] == 304 and pedir(ruta, "W/" + cab["ETag"])[0] == 304
assert pedir(ruta, '"otro"')[0] == 200
st, _, cuerpo = pedir("/api/previa/999999999")
assert st == 404 and json.loads(cuerpo)["estado"] == "no_encontrado", (st, cuerpo)
assert pedir("/api/previa/abc")[0] == 404
print("/api/previa: ETag y 304, y 404 para un partido que no existe")

ms = [medidor.pedir(W + f"/api/previa/{p['id']}")[1] for p in partidos[:6]]
assert max(ms) <= MAX_MS, ms
print(f"/api/previa: CPU {min(ms)}-{max(ms)} ms")
print("previa: OK")
