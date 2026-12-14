"""El esquema de D1 vive dos veces: en las migraciones (migrations/*.sql, las que aplica
el despliegue con `wrangler d1 migrations apply`) y en ESQUEMA de worker/almacen.js (la red
de seguridad: el Worker lo ejecuta si una consulta no encuentra su tabla). Esta prueba
construye dos bases SQLite vacías, una con cada uno, y exige que salgan iguales: tablas
(con WITHOUT ROWID o sin él), columnas (nombre, tipo, NOT NULL, valor por defecto, clave
primaria) e índices (sus columnas o expresiones, si son únicos y de dónde salen). Se
compara así y no por el texto del CREATE: una tabla con un ALTER TABLE ... ADD COLUMN
guarda otro texto con las mismas columnas.
Uso: python pruebas/esquema.py"""
import glob, json, os, re, sqlite3, subprocess, sys

REPO = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
INTERNAS = re.compile(r"^(sqlite_|_cf_|d1_migrations$)")


def esquema_worker():
    salida = subprocess.run(
        ["node", "--input-type=module", "-e",
         "import { ESQUEMA } from './worker/almacen.js'; console.log(JSON.stringify(ESQUEMA))"],
        cwd=REPO, check=True, capture_output=True, text=True).stdout
    return json.loads(salida)


def describir(db):
    """Tablas, columnas e índices de una base, en una forma que se puede comparar."""
    out = {}
    tablas = [r for r in db.execute("PRAGMA table_list") if r[2] == "table" and not INTERNAS.match(r[1])]
    for _, nombre, _, ncol, sin_rowid, estricta in tablas:
        columnas = [tuple(r[1:6]) for r in db.execute(f'PRAGMA table_xinfo("{nombre}")')]
        indices = {}
        for _, idx, unico, origen, _parcial in db.execute(f'PRAGMA index_list("{nombre}")'):
            # las columnas del índice; una expresión (cid -2) se compara por el texto del índice
            cols = [r[2] if r[1] != -2 else "<expresión>" for r in db.execute(f'PRAGMA index_xinfo("{idx}")') if r[5]]
            sql = db.execute("SELECT sql FROM sqlite_master WHERE type = 'index' AND name = ?", (idx,)).fetchone()
            texto = None
            if sql and sql[0]:
                texto = re.sub(r"\s+", " ", re.sub(r"(?i)\bIF NOT EXISTS\s+", "", sql[0])).strip()
            clave = idx if not idx.startswith("sqlite_autoindex") else f"(automático {origen}: {','.join(map(str, cols))})"
            indices[clave] = {"unico": unico, "origen": origen, "columnas": cols, "sql": texto}
        out[nombre] = {"sin_rowid": sin_rowid, "estricta": estricta, "columnas": columnas, "indices": indices}
    return out


def base_con(sentencias):
    db = sqlite3.connect(":memory:")
    for s in sentencias:
        db.executescript(s)
    return describir(db)


migraciones = sorted(glob.glob(os.path.join(REPO, "migrations", "*.sql")))
assert migraciones, "no hay migraciones en migrations/"
assert all(re.fullmatch(r"\d{4}_[a-z0-9_]+\.sql", os.path.basename(m)) for m in migraciones), migraciones
de_migraciones = base_con(open(m, encoding="utf-8").read() for m in migraciones)
de_worker = base_con(esquema_worker())

diferencias = []
for t in sorted(set(de_migraciones) | set(de_worker)):
    a, b = de_migraciones.get(t), de_worker.get(t)
    if a is None or b is None:
        diferencias.append(f"tabla {t}: solo en {'ESQUEMA' if a is None else 'las migraciones'}")
        continue
    for campo in ("sin_rowid", "estricta", "columnas"):
        if a[campo] != b[campo]:
            diferencias.append(f"tabla {t}, {campo}:\n    migraciones: {a[campo]}\n    ESQUEMA:     {b[campo]}")
    for i in sorted(set(a["indices"]) | set(b["indices"])):
        if a["indices"].get(i) != b["indices"].get(i):
            diferencias.append(f"tabla {t}, índice {i}:\n    migraciones: {a['indices'].get(i)}\n    ESQUEMA:     {b['indices'].get(i)}")

if diferencias:
    print("El esquema de las migraciones y el de ESQUEMA (worker/almacen.js) no coinciden:")
    for d in diferencias:
        print("  - " + d)
    sys.exit(1)
n_idx = sum(len(t["indices"]) for t in de_worker.values())
print(f"esquema: {len(migraciones)} migración(es) y ESQUEMA dan las mismas {len(de_worker)} tablas, "
      f"con sus columnas y sus {n_idx} índices")
