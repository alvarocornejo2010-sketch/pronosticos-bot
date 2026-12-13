"""Lo que hace la web instalable y lo que leen los buscadores: el manifiesto, el
service worker y los iconos se sirven con su tipo; la CSP de la página los deja
cargar; robots.txt apunta al sitemap; el sitemap lista la portada, las ligas y los
partidos por jugar (worker/buscadores.js), con las direcciones del origen de la petición;
la portada enlaza con la página de cada liga sin JavaScript; y la
política de privacidad (/privacidad) se sirve, con la CSP de la web y sin JavaScript.
Se corre contra el Worker local ya lleno (lo deja así e2e.sh).
Uso: python pruebas/descubrir.py PUERTO_WORKER"""
import json, re, sys, time, urllib.request
import xml.etree.ElementTree as ET

W = f"http://127.0.0.1:{sys.argv[1]}"


def pedir(ruta):
    r = urllib.request.urlopen(W + ruta)
    return r.headers, r.read()


cab, _ = pedir("/")
csp = cab["Content-Security-Policy"]
assert "manifest-src 'self'" in csp and "worker-src 'self'" in csp, csp
cab, cuerpo = pedir("/manifest.webmanifest")
m = json.loads(cuerpo)
assert cab["Content-Type"].startswith("application/manifest+json"), cab["Content-Type"]
assert m["display"] == "standalone" and m["start_url"] == "/" and m["short_name"] == "Pronósticos"
tamanos = {(i["sizes"], i["purpose"]) for i in m["icons"]}
assert {("192x192", "any"), ("512x512", "any"), ("512x512", "maskable")} <= tamanos, tamanos
for i in m["icons"] + [{"src": "/apple-touch-icon.png"}]:
    c, png = pedir(i["src"])
    assert c["Content-Type"] == "image/png" and png[:8] == b"\x89PNG\r\n\x1a\n", i["src"]
cab, sw = pedir("/sw.js")
assert "javascript" in cab["Content-Type"] and b'addEventListener("fetch"' in sw
assert "connect-src 'self'" in cab["Content-Security-Policy"]   # deja al service worker pedir la página
print("instalable: manifiesto (standalone, iconos 192, 512 y maskable), service worker e iconos; CSP con manifest-src")

cab, txt = pedir("/robots.txt")
txt = txt.decode()
assert cab["Content-Type"].startswith("text/plain") and f"Sitemap: {W}/sitemap.xml" in txt
assert "Disallow: /api/contar" in txt and "Disallow: /api/visitas" in txt and "Disallow: /visitas" in txt
assert "Disallow: /api/avisos" in txt
assert "Disallow: /api/\n" not in txt   # Google pinta la página con /api/estado
cab, xml = pedir("/sitemap.xml")
assert cab["Content-Type"].startswith("application/xml")
ns = {"s": "http://www.sitemaps.org/schemas/sitemap/0.9"}
locs = [u.find("s:loc", ns).text for u in ET.fromstring(xml).findall("s:url", ns)]
estado = json.load(urllib.request.urlopen(W + "/api/estado"))
ahora = time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())
por_jugar = {f"{W}/partido/{p['id']}" for d in estado["dias"] for p in d["partidos"] if p["utcDate"] > ahora}
assert locs[0] == W + "/" and len(locs) == len(set(locs)), locs[:3]
CODIGOS = {"CL", "PD", "PL", "FL1", "BL1", "SA", "DED", "PPL", "ELC", "BSA"}
assert {l for l in locs if "/liga/" in l} == {f"{W}/liga/{c}" for c in CODIGOS}
# los equipos de las tablas también van (los mira equipos.py)
# y la porra (/porra, con su tarjeta: la mira porra.py)
assert W + "/porra" in locs, locs[-3:]
partidos = {l for l in locs[1:] if "/equipo/" not in l and "/liga/" not in l and l != W + "/porra"}
assert partidos == por_jugar, (len(partidos), len(por_jugar), partidos ^ por_jugar)
print(f"buscadores: robots.txt apunta al sitemap; el sitemap trae la portada, las 10 ligas, los {len(por_jugar)} partidos"
      f" por jugar, {len(locs) - 12 - len(partidos)} equipos y la porra")
# la portada, sin JavaScript: qué es la web y un enlace a cada liga
_, portada = pedir("/")
portada = portada.decode()
assert "<title>Pronósticos de fútbol: 1 X 2 y goles</title>" in portada
# y qué web es, en datos estructurados (un bloque de datos, no un guion: no hay más <script> que app.js)
sitio = json.loads(re.search(r'<script type="application/ld\+json">(.*?)</script>', portada, re.S).group(1))
assert sitio["@type"] == "WebSite" and sitio["name"] == "Pronósticos" and sitio["url"].endswith(".workers.dev/"), sitio
assert len(re.findall(r"<script\b", portada)) == 2 and '<script type="module" src="/app.js"></script>' in portada
assert set(re.findall(r'<li><a href="/liga/([A-Z0-9]+)">', portada)) == CODIGOS
# los estilos y los módulos de la web, servidos como archivos de la propia web
assert "<style" not in portada and '<link rel="stylesheet" href="/estilos.css">' in portada
cab_css, css = pedir("/estilos.css")
assert cab_css["Content-Type"].startswith("text/css") and len(css) > 20000, cab_css
for m in re.findall(r'from "\./js/([a-z]+)\.js"', pedir("/app.js")[1].decode()):
    cab_js, js = pedir(f"/js/{m}.js")
    assert cab_js["Content-Type"].startswith(("text/javascript", "application/javascript")) and js, (m, cab_js)
print("portada: un enlace a la página de cada liga, para quien no ejecuta JavaScript")

cab, pag = pedir("/privacidad")
pag = pag.decode()
assert cab["Content-Type"].startswith("text/html") and "script-src 'self'" in cab["Content-Security-Policy"], cab
assert "<script" not in pag and "Ley N.º 29733" in pag and "<h1>Privacidad</h1>" in pag
assert '<link rel="canonical" href="https://pronosticos-bot.alvarocornejo2010.workers.dev/privacidad">' in pag
assert '<a href="/privacidad">' in pedir("/js/barra.js")[1].decode()   # la web la enlaza (la barra de estado)
# los estilos, fuera de la página: la CSP no deja <style> en línea (style-src-elem)
assert "<style" not in pag and '<link rel="stylesheet" href="/privacidad.css">' in pag
assert "style-src-elem 'self' https://fonts.googleapis.com;" in cab["Content-Security-Policy"], cab
cab_css, css = pedir("/privacidad.css")
assert cab_css["Content-Type"].startswith("text/css") and b"{" in css, cab_css
print("privacidad: /privacidad, con la CSP de la web y sin JavaScript; la web la enlaza")
print("descubrir: OK")
