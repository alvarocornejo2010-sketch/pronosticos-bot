"""La versión de Flask de la web (antes en Render, suspendido desde el 18 oct 2026 y que
no va a volver: la web vive en Cloudflare, worker/). Una capa fina encima de datos.py:
sirve public/ y lo que la pasada de Python dejó en disco (/api/estado, /api/ligas,
/api/validacion), con las mismas cabeceras que public/_headers. Las rutas que solo
existen en Cloudflare responden no_disponible, y la web lo explica.

La usan las pruebas (pruebas/e2e.sh) y quien quiera ver la web en local con
`python app.py`. No arranca hilos ni pide nada a la API al importarla.
"""

import os
import re

from flask import Flask, abort, jsonify, render_template, request, send_from_directory

from datos import ahora, leer_estado, ligas_publicas

# La web vive en public/: el mismo archivo lo sirve el Worker de Cloudflare
# (worker/, wrangler.jsonc) como archivo estático.
app = Flask(__name__, template_folder="public")


# Lo que la web puede cargar (Content-Security-Policy). El JavaScript va en
# public/app.js y sus módulos de public/js/, nunca en línea, así que basta script-src
# 'self': si un nombre de equipo con <script> o un onerror= se colara por un fallo de
# escapado, el navegador no lo ejecutaría. Los estilos, en public/estilos.css: un
# <style> o un <link> colado tampoco se aplica (style-src-elem sin 'unsafe-inline');
# los atributos style="..." que pinta la web (anchos, tonos de la rampa) sí
# (style-src-attr). Un navegador que no conoce esas dos (Safari de antes de la 15.4) usa
# style-src, con 'unsafe-inline' como antes. De fuera, solo Cloudflare Turnstile (al
# crear una cuenta, que en Render no sale). Las mismas cabeceras van en public/_headers para
# Cloudflare (test_paridad.py comprueba que coinciden).
CSP_WEB = ("default-src 'none'; script-src 'self' https://challenges.cloudflare.com; "
           "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; "
           "style-src-elem 'self' https://fonts.googleapis.com; style-src-attr 'unsafe-inline'; "
           "font-src https://fonts.gstatic.com; "
           "img-src 'self' data: https://crests.football-data.org; "
           "connect-src 'self'; manifest-src 'self'; worker-src 'self'; "
           "frame-src https://challenges.cloudflare.com; "
           "base-uri 'none'; form-action 'none'; frame-ancestors 'none'")
# El JSON no carga nada.
CSP_API = "default-src 'none'; frame-ancestors 'none'"
# Lo que la web no usa (cámara, micrófono, ubicación, pagos, USB...): apagado. Compartir,
# copiar, los avisos y la instalación como app no dependen de esto. La misma en
# public/_headers y en worker/index.js (PERMISOS).
PERMISOS = ("accelerometer=(), camera=(), display-capture=(), geolocation=(), gyroscope=(), hid=("
            "), idle-detection=(), magnetometer=(), microphone=(), midi=(), payment=(), serial=(), usb=(), xr-spatial-tracking=(), browsing-topics=()")


@app.after_request
def agregar_headers_seguridad(response):
    # Básicos y sin costo: evitan que el navegador "adivine" tipos de contenido
    # o que la página se incruste en un iframe ajeno (clickjacking).
    response.headers["X-Content-Type-Options"] = "nosniff"
    response.headers["X-Frame-Options"] = "DENY"
    response.headers["Referrer-Policy"] = "no-referrer"
    # sw.js lleva la de la web: su connect-src 'self' es lo que le deja pedir la página
    web = response.mimetype == "text/html" or request.path == "/sw.js"
    response.headers["Content-Security-Policy"] = CSP_WEB if web else CSP_API
    # Solo por HTTPS (Render ya redirige el HTTP; esto evita hasta el primer salto).
    response.headers["Strict-Transport-Security"] = "max-age=31536000"
    response.headers["Permissions-Policy"] = PERMISOS
    # Ninguna ventana de otra web abierta desde aquí (ni la que abra esta) toca la página.
    response.headers["Cross-Origin-Opener-Policy"] = "same-origin"
    # El JSON solo lo lee la propia web: otra no lo puede cargar con <img>, <script>...
    if not web:
        response.headers["Cross-Origin-Resource-Policy"] = "same-origin"
    # Esto es un panel en vivo: cachear el HTML solo consigue que después de un
    # deploy sigas viendo la interfaz anterior hasta que hagas Ctrl+F5. Y el JSON
    # de /api/estado cambia cada pocos segundos, así que cachearlo es peor aún.
    response.headers["Cache-Control"] = "no-store, must-revalidate"
    return response


@app.route("/")
def index():
    return render_template("index.html")


@app.route("/partido/<int:id_partido>")
def partido(id_partido):
    """El enlace para compartir un partido: la misma web, que abre ese partido.
    La tarjeta con sus números (Open Graph) solo la pone Cloudflare
    (worker/compartir.js); aquí sale la de siempre."""
    return render_template("index.html")


@app.route("/privacidad")
def privacidad():
    """La política de privacidad: una página estática de public/ (en Cloudflare la
    sirven los archivos estáticos, sin pasar por el Worker)."""
    return send_from_directory(app.template_folder, "privacidad.html", mimetype="text/html")


@app.route("/app.js")
def app_js():
    return send_from_directory(app.template_folder, "app.js", mimetype="text/javascript")


# Los módulos de la web (public/js/*.js, los importa app.js): los de la carpeta y nada más.
ARCHIVOS_JS = {n for n in os.listdir(os.path.join(os.path.dirname(os.path.abspath(__file__)), "public", "js"))
               if re.fullmatch(r"[a-z]+\.js", n)}


@app.route("/js/<nombre>")
def modulo_web(nombre):
    if nombre not in ARCHIVOS_JS:
        abort(404)
    return send_from_directory(os.path.join(app.template_folder, "js"), nombre, mimetype="text/javascript")


# Los demás archivos de public/ que pide la web: sus estilos, instalarla como app
# (manifiesto, service worker e iconos) y la imagen para compartir. Lista cerrada: nada más de
# public/ se sirve por esta ruta.
ARCHIVOS_WEB = {
    "manifest.webmanifest": "application/manifest+json",
    "sw.js": "text/javascript",
    "imagen.js": "text/javascript",
    "estilos.css": "text/css",
    "privacidad.css": "text/css",
    "icono-192.png": "image/png",
    "icono-512.png": "image/png",
    "icono-maskable-512.png": "image/png",
    "apple-touch-icon.png": "image/png",
    "insignia-96.png": "image/png",
    "og.png": "image/png",
}


@app.route("/<nombre>")
def archivo_web(nombre):
    if nombre not in ARCHIVOS_WEB:
        abort(404)
    return send_from_directory(app.template_folder, nombre, mimetype=ARCHIVOS_WEB[nombre])


def _condicional(resp):
    """ETag y 304, como el Worker: la web pregunta cada minuto y casi siempre no
    cambió nada."""
    resp.add_etag()
    return resp.make_conditional(request)


@app.route("/api/estado")
def api_estado():
    return _condicional(jsonify(leer_estado()))


@app.route("/api/validacion")
def api_validacion():
    """Resultado del backtest del modelo desplegado, liga por liga."""
    import validacion
    return _condicional(jsonify(validacion.leer_resultado()))


@app.route("/api/tabla/<codigo>")
def api_tabla(codigo):
    """La tabla y la proyección de la temporada solo existen en Cloudflare
    (worker/tablas.js): el cron las baja en sus minutos libres y las guarda en D1."""
    return jsonify({"estado": "no_disponible", "liga": codigo,
                    "nota": "La tabla y la proyección funcionan en la versión de Cloudflare."})


@app.route("/equipo/<int:id_equipo>")
def equipo(id_equipo):
    """La página de un equipo para compartir: la misma web, que la abre. Su tarjeta
    (Open Graph) solo la pone Cloudflare (worker/equipos.js)."""
    return render_template("index.html")


@app.route("/liga/<codigo>")
def pagina_liga(codigo):
    """La página de una liga para compartir y para los buscadores: la misma web, que la
    abre. Su tarjeta y su texto solo los pone Cloudflare (worker/ligas.js)."""
    return render_template("index.html")


@app.route("/resultados")
@app.route("/resultados/<semana>")
def pagina_resultados(semana=None):
    """El historial de aciertos para compartir y para los buscadores: la misma web, que
    lo abre. Su tarjeta y su texto solo los pone Cloudflare (worker/resultados.js)."""
    return render_template("index.html")


@app.route("/porra")
def pagina_porra():
    """La porra para compartir y para los buscadores: la misma web, que la abre. Su
    tarjeta y su texto solo los pone Cloudflare (worker/porra.js)."""
    return render_template("index.html")


@app.route("/api/resultados")
def api_resultados():
    """El historial de aciertos (lo que dijo la web de cada partido de una semana,
    contra lo que pasó) solo existe en Cloudflare: sale del registro en vivo, que
    guarda D1."""
    return jsonify({"estado": "no_disponible",
                    "nota": "El historial de aciertos funciona en la versión de Cloudflare."})


@app.route("/api/porra/clasificacion")
def api_clasificacion():
    """La clasificación de la porra solo existe en Cloudflare: la porra va con las
    cuentas, que viven en D1."""
    return jsonify({"estado": "no_disponible",
                    "nota": "La porra funciona en la versión de Cloudflare."})


@app.route("/api/equipo/<int:id_equipo>")
def api_equipo(id_equipo):
    """La página de cada equipo (su tabla, su fuerza y lo que dijo la web de sus
    últimos partidos) solo existe en Cloudflare (worker/equipos.js): necesita las
    tablas y el registro en vivo, que guarda D1."""
    return jsonify({"estado": "no_disponible", "id": id_equipo,
                    "nota": "La página de cada equipo funciona en la versión de Cloudflare."})


@app.route("/api/previa/<int:id_partido>")
def api_previa(id_partido):
    """La previa de un partido (el cara a cara y la forma en casa / fuera) solo existe
    en Cloudflare (worker/previa.js): sale de las listas de partidos que guarda D1."""
    return jsonify({"estado": "no_disponible", "id": id_partido,
                    "nota": "La previa de cada partido funciona en la versión de Cloudflare."})


@app.route("/api/calendario", methods=["POST"])
def api_calendario():
    """El calendario de Mis equipos (.ics) solo existe en Cloudflare
    (worker/calendario.js): guarda cada calendario en D1. La web no lo ofrece aquí."""
    return jsonify({"disponible": False}), 404


@app.route("/api/avisos")
def api_avisos():
    """Los avisos de Mis equipos solo existen en Cloudflare (worker/avisos.js): los
    manda su cron. Aquí la web ni ofrece activarlos."""
    return jsonify({"disponible": False})


@app.route("/api/registro")
def api_registro():
    """El registro en vivo (lo publicado contra lo que pasó) solo existe en
    Cloudflare: necesita guardar las predicciones durante meses, y el disco de
    Render se borra en cada deploy."""
    return jsonify({"estado": "no_disponible", "partidos": 0,
                    "nota": "El registro en vivo funciona en la versión de Cloudflare: aquí el disco "
                            "se borra en cada despliegue."})


@app.route("/api/contar", methods=["POST"])
def api_contar():
    """La web avisa aquí de cada visita (public/app.js). Contarlas necesita una base
    que no se borre, así que solo se cuentan en Cloudflare (worker/visitas.js)."""
    return "", 204


@app.route("/api/cuenta")
def api_cuenta():
    """Las cuentas guardan los equipos de cada uno en una base que no se borre: solo
    existen en Cloudflare (worker/cuentas.js). La web, al ver esto, no las enseña."""
    return jsonify({"disponible": False, "cuenta": None})


@app.route("/api/ligas")
def api_ligas():
    return jsonify(ligas_publicas())


@app.route("/salud")
def salud():
    """Endpoint barato para el keep-alive y para mirar el estado de un vistazo."""
    e = leer_estado()
    return jsonify({
        "ok": True,
        "estado": e.get("estado"),
        "total": e.get("total"),
        "pendientes": e.get("pendientes"),
        "ultima_actualizacion": e.get("ultima_actualizacion"),
        "hora": ahora().isoformat(),
    })


if __name__ == "__main__":
    app.run(debug=False)
