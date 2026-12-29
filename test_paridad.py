"""
Comprueba que el modelo del Worker de Cloudflare (worker/) da los mismos
números que el de modelo.py, datos.py y validacion.py, que es el que miden afinar_liga.py y
afinar_champions.py. Si tocas el modelo en un lado y no en el otro, esto falla.

Compara:
  - las constantes (FACTOR_LIGA, ENCOGER_TOTAL, K_LIGA...) una a una;
  - el filtro de las fuerzas (ajustar_fuerzas) en cientos de ligas al azar, con
    tiros a puerta y sin ellos: tiene que dar el mismo double, sin tolerancia (por
    eso exp_exacto y log_exacto, que se comparan aparte), y las listas compactas de
    partidos (partidos_compactos) de respuestas de la API inventadas;
  - los tiros a puerta: CSV de football-data.co.uk inventados (con BOM, CRLF, fechas
    de dos y cuatro cifras, nombres escritos de dos formas, filas rotas) leídos con
    filas_tiros y casados con casar_tiros y _con_tiros, sin tolerancia;
  - goles esperados, 1X2, doble oportunidad y mercados de goles en miles de
    partidos al azar, más los casos límite;
  - la Champions: fuerzas_champions (con su liga ajustada de verdad) y
    calcular_xg_champions;
  - la validación entera (validar_liga) sobre temporadas sintéticas.

Los porcentajes pueden diferir en 0.01 en algún caso suelto: scipy y JS calculan
la Poisson con una diferencia en la última cifra binaria, y si el valor cae
justo en el borde de un redondeo, cada uno redondea hacia un lado. Más que eso,
o en más de uno de cada mil valores, es un error.

Hace falta Node (npm install no es necesario: el modelo no usa dependencias).

Uso:
    python test_paridad.py
"""
import json
import math
import os
import random
import subprocess
import sys

import datos  # noqa: E402
import modelo  # noqa: E402
import app  # noqa: E402
import validacion   # noqa: E402

# Aquí no se baja nada: los tiros a puerta de los casos van ya en sus listas (y la
# Champions ajusta sus ligas sin ellos). La constante se compara con la del Worker.
TIROS_BASE = datos.TIROS_BASE
datos.TIROS_BASE = ""

AQUI = os.path.dirname(os.path.abspath(__file__))
N_PARTIDOS = 4000
N_CHAMPIONS = 1500

NODE = r"""
import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
const base = process.argv[1] + "/worker/";
const m = await import(pathToFileURL(base + "modelo.js"));
const c = await import(pathToFileURL(base + "config.js"));
const v = await import(pathToFileURL(base + "validacion.js"));
const a = await import(pathToFileURL(base + "actualizacion.js"));
const casos = JSON.parse(readFileSync(0, "utf8"));
const aj = c.ajustes({});
const out = {
  constantes: {
    LIGAS: c.LIGAS, TORNEOS: c.TORNEOS, FACTOR_LIGA: c.FACTOR_LIGA, FACTOR_OTRA_LIGA: c.FACTOR_OTRA_LIGA,
    EXPONENTE_FUERZA_CHAMPIONS: c.EXPONENTE_FUERZA_CHAMPIONS, ESCALA_CHAMPIONS: c.ESCALA_CHAMPIONS,
    K_HISTORIAL_CHAMPIONS: c.K_HISTORIAL_CHAMPIONS,
    DIAS_VALIDEZ_LIGA_EQUIPO: c.DIAS_VALIDEZ_LIGA_EQUIPO, HORAS_VALIDEZ_LIGA: c.HORAS_VALIDEZ_LIGA,
    HORAS_VALIDEZ_PREDICCION: c.HORAS_VALIDEZ_PREDICCION, KALMAN_DERIVA: c.KALMAN_DERIVA,
    KALMAN_INICIO: c.KALMAN_INICIO, KALMAN_TEMPORADA: c.KALMAN_TEMPORADA, KALMAN_NUEVO: c.KALMAN_NUEVO,
    PESO_TIROS: c.PESO_TIROS, EXPONENTE_FUERZAS: c.EXPONENTE_FUERZAS, DIVISION_TIROS: c.DIVISION_TIROS,
    DIAS_REINTENTO_PREVIA2: c.DIAS_REINTENTO_PREVIA2,
    HORAS_VALIDEZ_TIROS: c.HORAS_VALIDEZ_TIROS, DIAS_VALIDEZ_TIROS_PREVIA: c.DIAS_VALIDEZ_TIROS_PREVIA,
    HORAS_REINTENTO_TIROS: c.HORAS_REINTENTO_TIROS, TIROS_BASE: aj.tirosBase,
    ATAQUE_RECIEN_LLEGADO: c.ATAQUE_RECIEN_LLEGADO, DEFENSA_RECIEN_LLEGADO: c.DEFENSA_RECIEN_LLEGADO,
    LIGA_DE_ARRIBA: c.LIGA_DE_ARRIBA, ATAQUE_DESCENDIDO: c.ATAQUE_DESCENDIDO,
    DEFENSA_DESCENDIDO: c.DEFENSA_DESCENDIDO, VERSION_MODELO: c.VERSION_MODELO, FORMATO_LISTAS: c.FORMATO_LISTAS,
    K_LIGA: c.K_LIGA,
    PRIOR_AVG_LOCAL: c.PRIOR_AVG_LOCAL, PRIOR_AVG_VISITA: c.PRIOR_AVG_VISITA,
    DIAS_VALIDEZ_PRIOR: c.DIAS_VALIDEZ_PRIOR, LIMITE_GOLES: c.LIMITE_GOLES, RHO_EMPATES: c.RHO_EMPATES,
    ENCOGER_TOTAL: c.ENCOGER_TOTAL, MENOS_CEROS: c.MENOS_CEROS, LIGAS_ANO_NATURAL: [...c.LIGAS_ANO_NATURAL].sort(), DIAS_SEMANA: c.DIAS_SEMANA,
    MAX_DIAS_BUSQUEDA: aj.maxDiasBusqueda,
    HORAS_VALIDEZ_FIXTURES: aj.horasValidezFixtures,
    TZ: aj.tz,
  },
  fuerzas: casos.fuerzas.map(({ previa, actual, codigo, de_arriba, fuera, previa2 }) => {
    const fz = m.ajustarFuerzas(previa, actual, codigo, de_arriba, previa2);
    return { ...fz, fuera: fuera.map((t) => m.fuerzaEquipo(fz, t)), equipos_arriba: m.equiposDePartidos(previa) };
  }),
  exactas: { exp: casos.exactas.exp.map((x) => m.expExacto(x)), log: casos.exactas.log.map((x) => m.logExacto(x)) },
  tiros: casos.tiros.map(({ csv, lista, partidos, codigo, season }) => {
    const filas = m.filasTiros(csv);
    return { filas, casados: m.casarTiros(lista, filas), con_tiros: v.conTiros(partidos, filas),
      url: m.urlTiros(aj.tirosBase, codigo, season) };
  }),
  compactos: casos.compactos.map((matches) => a.partidosCompactos(a.soloLiga(matches))),
  partidos: casos.partidos.map(({ local, visita, prom }) => {
    const [xl, xv] = m.calcularXgPartido(local, visita, prom);
    return { xg: [xl, xv], ...m.calcularPoisson(xl, xv), ...m.mercadosDeGoles(xl, xv, prom) };
  }),
  sueltos: casos.sueltos.map(({ gl, gv, prom }) => ({ ...m.calcularPoisson(gl, gv), ...m.mercadosDeGoles(gl, gv, prom) })),
  champions: casos.champions.map(({ local, visita, cl, previa, rivales }) => {
    // lo mismo que fuerzasChampions en actualizacion.js, con las ligas ya resueltas
    const factorDe = (rival) => c.FACTOR_LIGA[rivales[rival]] ?? c.FACTOR_OTRA_LIGA;
    const f = (x) => {
      const factor = c.FACTOR_LIGA[x.liga] ?? c.FACTOR_OTRA_LIGA;
      const entradas = [{ ...cl, historial: { [x.id]: x.hist_actual } },
        previa && { ...previa, historial: { [x.id]: x.hist_previa } }];
      const h = m.sumarHistorial(entradas, x.id, factor, factorDe);
      const [ataqueCl, defensaCl] = m.multiplicadoresHistorial(h);
      const historial = { partidos_cl: h.partidos, ataque_cl: ataqueCl, defensa_cl: defensaCl };
      return x.liga === null
        ? { liga: null, nombre_liga: null, factor: c.FACTOR_OTRA_LIGA, ataque: 1.0, defensa: 1.0, muestra: 0, ...historial }
        : { liga: x.liga, nombre_liga: Object.keys(c.LIGAS).find((k) => c.LIGAS[k] === x.liga),
            factor, ...m.fuerzasDesdeLiga(m.fuerzaEquipo(m.ajustarFuerzas(x.previa, x.actual, x.liga, [], x.previa2),
              x.id)),
            ...historial };
    };
    const fl = f(local), fv = f(visita);
    return { local: fl, visita: fv, xg: m.calcularXgChampions(fl, fv, cl) };
  }),
  validacion: casos.validacion.map(({ codigo, nombre, season, previa, ultima, arriba, previa2 }) =>
    v.validarLiga(codigo, nombre, season, previa, ultima, arriba ? arriba.flatMap((x) => [x.local, x.visita]) : [],
      null, null, previa.length >= 100 ? previa2 : [])),
  redondeo: casos.redondeo.map(([x, n]) => m.redondear(x, n)),
};
// la Champions: de una vez, y por tramos como en el cron, guardando y retomando entre uno y otro
const vueltaJSON = (x) => JSON.parse(JSON.stringify(x));
function validarCl(caso, tramo) {
  const champions = { fechas: v.fechasPorDia(caso.cl), equipos: new Set(caso.cl.flatMap((x) => [x.local, x.visita])) };
  const previaDe = Object.fromEntries(caso.ligas.map((l) => [l.codigo, l.previa]));
  const fotos = {};
  const ligas = caso.ligas.map((l) => {
    const arriba = c.LIGA_DE_ARRIBA[l.codigo] ? (previaDe[c.LIGA_DE_ARRIBA[l.codigo]] || []).flatMap((x) => [x.local, x.visita]) : [];
    const previa2 = l.previa.length >= 100 ? l.previa2 : [];
    if (!tramo) return v.validarLiga(l.codigo, l.nombre, 2024, l.previa, l.ultima, arriba, champions, fotos, previa2);
    let g = null, val;
    do {
      val = new v.ValidacionLiga(l.codigo, l.nombre, 2024, l.previa, l.ultima, g, arriba, champions, previa2);
      val.avanzar(tramo);
      g = vueltaJSON(val);
    } while (!val.terminada());
    if (!val.error) fotos[l.codigo] = vueltaJSON(val.fotos());
    return val.resultado();
  });
  if (!tramo) return { ligas, fotos, cl: v.validarChampions("Champions League", 2024, caso.cl, caso.cl_previa, fotos) };
  let g = null, val;
  do {
    val = new v.ValidacionChampions("Champions League", 2024, caso.cl, caso.cl_previa, fotos, g);
    val.avanzar(tramo);
    g = vueltaJSON(val);
  } while (!val.terminada());
  return { ligas, fotos, cl: val.resultado() };
}
out.validacion_cl = casos.validacion_cl.map((caso) => validarCl(caso, 0));
out.validacion_cl_tramos = casos.validacion_cl.map((caso) => validarCl(caso, 7));
process.stdout.write(JSON.stringify(out));
"""


def _fuerza(rnd):
    return {"ataque": rnd.uniform(0.4, 2.2), "defensa": rnd.uniform(0.45, 2.0)}


def _liga(rnd, equipos, n_previa, n_actual, dia0=20000, tiros=0.0):
    """Listas compactas de una liga al azar: [[día, local, visita, gl, gv], ...], y con
    probabilidad tiros, cada partido con sus tiros a puerta. Algún equipo solo en una de
    las dos (ascendidos y descendidos), días repetidos y huecos, como en una temporada
    de verdad."""
    def lista(n, desde, quienes):
        out, dia = [], desde
        for _ in range(n):
            dia += rnd.choice((0, 0, 1, 3, 7))
            loc, vis = rnd.sample(quienes, 2)
            p = [dia, loc, vis, rnd.choice((0, 0, 1, 1, 1, 2, 2, 3, 4, 6)), rnd.choice((0, 0, 1, 1, 2, 3))]
            if rnd.random() < tiros:
                p += [p[3] + rnd.randint(0, 9), p[4] + rnd.randint(0, 7)]
            out.append(p)
        return out, dia
    viejos, nuevos = equipos[:-2], equipos[2:]
    previa, fin = lista(n_previa, dia0, viejos) if n_previa else ([], dia0)
    actual, _ = lista(n_actual, fin + rnd.randint(30, 90), nuevos) if n_actual else ([], fin)
    return previa, actual


def _prom(rnd):
    return {"avg_local": rnd.uniform(1.0, 2.0), "avg_visita": rnd.uniform(0.8, 1.6)}


def _temporada(rnd, equipos, fuerza, n_jornadas, tiros=0.0):
    """Liga sintética a doble vuelta, con goles según la fuerza de cada uno (y, con
    probabilidad tiros, sus tiros a puerta, como los deja _con_tiros)."""
    out, dia = [], 0
    for j in range(n_jornadas):
        orden = list(equipos)
        rnd.shuffle(orden)
        for k in range(0, len(orden) - 1, 2):
            l, v = orden[k], orden[k + 1]
            def goles(mu):
                # Poisson por inversión, para no depender de numpy aquí
                x, p, s, u = 0, math.exp(-mu), math.exp(-mu), rnd.random()
                while u > s and x < 12:
                    x += 1; p *= mu / x; s += p
                return x
            m = {"fecha": f"2024-{1 + (dia // 28) % 12:02d}-{1 + dia % 28:02d}T{12 + k % 8:02d}:00:00Z",
                 "local": l, "visita": v,
                 "gl": goles(1.45 * fuerza[l] / fuerza[v]), "gv": goles(1.1 * fuerza[v] / fuerza[l])}
            if rnd.random() < tiros:
                m.update(pl=m["gl"] + rnd.randint(0, 7), pv=m["gv"] + rnd.randint(0, 6))
            out.append(m)
        dia += 1
    out.sort(key=lambda m: m["fecha"])
    return out


def _torneo(rnd, equipos, fuerza, n, anio):
    """Un torneo sintético: n partidos entre los equipos dados, varios algunos días,
    con goles según la fuerza de cada uno."""
    out, dia = [], -5
    for k in range(n):
        dia += rnd.choice((0, 0, 1, 2))
        l, v = rnd.sample(equipos, 2)
        def goles(mu):
            x, p, s, u = 0, math.exp(-mu), math.exp(-mu), rnd.random()
            while u > s and x < 12:
                x += 1; p *= mu / x; s += p
            return x
        d = max(dia, 0)
        out.append({"fecha": f"{anio}-{1 + (d // 28) % 12:02d}-{1 + d % 28:02d}T{18 + k % 3:02d}:00:00Z",
                    "local": l, "visita": v,
                    "gl": goles(1.45 * fuerza[l] / fuerza[v]), "gv": goles(1.1 * fuerza[v] / fuerza[l])})
    out.sort(key=lambda m: m["fecha"])
    return out


def _casos(rnd):
    fuerzas = []
    for k in range(300):
        equipos = [5000 + 30 * k + j for j in range(rnd.choice((4, 10, 20)))]
        # sin tiros, con todos, con algunos (los últimos días aún sin ellos), y solo en una temporada
        previa, actual = _liga(rnd, equipos, rnd.choice((0, 30, 180, 380)), rnd.choice((0, 1, 9, 120, 380)),
                               tiros=rnd.choice((0.0, 1.0, 0.9)))
        if rnd.random() < 0.2:
            previa = [p[:5] for p in previa]
        # la de antes de la anterior (modelo 7): ninguna, corta (no cuenta) o entera, con y sin
        # tiros, con algún equipo que no estaba en la previa
        previa2, _ = _liga(rnd, equipos[1:] + [equipos[0] + 7777], rnd.choice((0, 0, 40, 150, 380)), 0, dia0=19000,
                           tiros=rnd.choice((0.0, 1.0)))
        # la liga (la Premier tiene su propio ascendido) y los de la liga de arriba:
        # un recién llegado, uno de la previa (no cuenta) y uno sin partidos
        codigo = rnd.choice((None, "PL", "ELC", "PD"))
        de_arriba = rnd.sample([equipos[-1], equipos[0], 888888, 888888], rnd.choice((0, 2, 4)))
        fuerzas.append({"previa": previa, "actual": actual, "codigo": codigo, "de_arriba": de_arriba,
                        "fuera": [999999, 888888], "previa2": previa2})
    exactas = {"exp": [rnd.uniform(-6, 6) for _ in range(3000)] + [0.0, -0.0, 1e-300, -1e-300, 0.5 * math.log(2), 30.0, -30.0],
               "log": [math.exp(rnd.uniform(-5, 5)) for _ in range(3000)]
               + [1.0, 0.8, 0.85, 1.2, 1.3, 2.0, 0.5, 1.4142135623730951, 0.7071067811865476, 1e-9, 1e9]}
    # respuestas de la API: desordenadas, sin resultado, con prórroga y penaltis, sin equipo,
    # con playoffs (solo_liga los quita) y alguna casi toda de playoffs (entonces se quedan todos)
    compactos = []
    for k in range(40):
        ms = []
        reparto = rnd.choice(("liga", "liga", "liga", "sin_fase", "casi_todo_playoffs"))
        for j in range(rnd.choice((0, 5, 60))):
            m = {"utcDate": f"2026-{rnd.randint(1, 12):02d}-{rnd.randint(1, 28):02d}T{rnd.randint(0, 23):02d}:00:00Z",
                 "homeTeam": {"id": rnd.randint(1, 20)}, "awayTeam": {"id": rnd.randint(21, 40)},
                 "score": {"duration": "REGULAR", "fullTime": {"home": rnd.randint(0, 4), "away": rnd.randint(0, 4)}}}
            if rnd.random() < 0.1:
                m["score"]["fullTime"] = {"home": None, "away": None}
            if rnd.random() < 0.1:
                m["score"].update(duration="PENALTY_SHOOTOUT", regularTime={"home": 1, "away": 1})
            if rnd.random() < 0.05:
                m["awayTeam"] = {"id": None}
            if reparto == "liga":
                m["stage"] = "PLAYOFFS" if rnd.random() < 0.1 else "REGULAR_SEASON"
            elif reparto == "casi_todo_playoffs":
                m["stage"] = "REGULAR_SEASON" if rnd.random() < 0.2 else "PLAYOFFS"
            ms.append(m)
        compactos.append(ms)
    partidos = [{"local": _fuerza(rnd), "visita": _fuerza(rnd), "prom": _prom(rnd)} for _ in range(N_PARTIDOS)]
    sueltos = [{"gl": round(rnd.uniform(0.05, 4.5), 2), "gv": round(rnd.uniform(0.05, 4.0), 2), "prom": _prom(rnd)}
               for _ in range(500)]
    # límites: equipos que no marcan nada, goleadas, los mismos goles a los dos lados
    sueltos += [{"gl": 0.0, "gv": 0.0, "prom": {"avg_local": 1.5, "avg_visita": 1.2}},
                {"gl": 0.0, "gv": 2.3, "prom": {"avg_local": 1.5, "avg_visita": 1.2}},
                {"gl": 6.8, "gv": 0.01, "prom": {"avg_local": 1.6, "avg_visita": 1.1}},
                {"gl": 1.3, "gv": 1.3, "prom": {"avg_local": 1.3, "avg_visita": 1.3}}]
    ligas = list(modelo.FACTOR_LIGA) + ["ELC", "BSA", None]
    champions = []
    for k in range(N_CHAMPIONS):
        # rivales de su historial en la Champions, cada uno de una liga
        rivales = {str(10 ** 6 + 40 * k + j): rnd.choice(ligas) for j in range(rnd.choice((1, 8, 30)))}
        def hist():
            return [[int(rnd.choice(list(rivales))), rnd.choice((0, 1)), rnd.randint(0, 5), rnd.randint(0, 4)]
                    for _ in range(rnd.choice((0, 0, 1, 4, 8, 12)))]
        def lado(tid):
            # su liga: unos rivales y él, con partidos de las dos temporadas (o ninguno)
            previa, actual = _liga(rnd, [tid] + [tid * 100 + j for j in range(1, 6)],
                                   rnd.choice((0, 20)), rnd.choice((0, 3, 20)))
            previa2, _ = _liga(rnd, [tid] + [tid * 100 + j for j in range(1, 6)], rnd.choice((0, 120)), 0, dia0=19000)
            return {"id": tid, "liga": rnd.choice(ligas), "previa": previa, "actual": actual, "prom": _prom(rnd),
                    "hist_actual": hist(), "hist_previa": hist(), "previa2": previa2}
        champions.append({"local": lado(2 * k), "visita": lado(2 * k + 1), "cl": _prom(rnd),
                          "previa": _prom(rnd) if rnd.random() < 0.8 else None, "rivales": rivales})

    validaciones = []
    # T4: la anterior sin tiros y esta con ellos (los goles por tiro salen de esta: el filtro de la
    # validación del Worker se rehace cada día en vez de alimentarse)
    for i, (n_equipos, jornadas_previa, jornadas_ultima) in enumerate(((20, 38, 38), (18, 34, 34), (20, 8, 38), (20, 38, 6),
                                                                      (18, 34, 20))):
        equipos = list(range(100 * i, 100 * i + n_equipos))
        fuerza = {e: rnd.uniform(0.6, 1.6) for e in equipos}
        tiros, tiros_ultima = (0.0, 1.0, 0.85, 1.0, 0.0)[i], (0.0, 1.0, 0.85, 0.0, 1.0)[i]
        # la de antes de la anterior: entera en tres casos (con tiros en uno), ninguna en los otros
        validaciones.append({"codigo": f"T{i}", "nombre": f"Prueba {i}", "season": 2024,
                             "previa": _temporada(rnd, equipos, fuerza, jornadas_previa, tiros),
                             "ultima": _temporada(rnd, equipos, fuerza, jornadas_ultima, tiros_ultima),
                             "previa2": _temporada(rnd, equipos[2:] + [100 * i + 90, 100 * i + 91], fuerza | {100 * i + 90: 1.0, 100 * i + 91: 0.8},
                                                   38, tiros) if i in (1, 2, 4) else []})
    # una Championship: tres equipos cambian, dos bajan de la Premier (que juegan
    # su temporada anterior) y uno sube; y una Premier, con su propio ascendido
    for codigo, i in (("ELC", 5), ("PL", 6)):
        viejos = list(range(100 * i, 100 * i + 24))
        nuevos = viejos[3:] + [100 * i + 50, 100 * i + 51, 100 * i + 52]
        arriba = list(range(100 * i + 50, 100 * i + 52)) + list(range(100 * i + 60, 100 * i + 78))
        fuerza = {e: rnd.uniform(0.6, 1.6) for e in viejos + nuevos + arriba}
        validaciones.append({"codigo": codigo, "nombre": f"Prueba {codigo}", "season": 2024,
                             "previa": _temporada(rnd, viejos, fuerza, 46, 1.0),
                             "ultima": _temporada(rnd, nuevos, fuerza, 46, 0.95),
                             "arriba": _temporada(rnd, arriba, fuerza, 38) if codigo == "ELC" else None,
                             "previa2": _temporada(rnd, viejos, fuerza, 46, 1.0)})
    # la Champions (validar_champions): tres ligas con sus equipos de Champions (una de
    # ellas la Championship, sin nivel propio) y equipos de fuera del plan; días de
    # Champions antes, entre y después de los de liga. En el segundo caso, una liga sin
    # temporada (sin fotos) y una Champions anterior corta (sin historial previo).
    validacion_cl = []
    for caso, (jornadas_pl, n_previa_cl) in enumerate(((30, 110), (8, 40))):
        ligas_cl, fuerza, de_cl = [], {}, []
        for j, (codigo, jornadas) in enumerate((("PD", 30), ("PL", jornadas_pl), ("ELC", 30))):
            equipos = list(range(5000 + 1000 * caso + 100 * j, 5000 + 1000 * caso + 100 * j + 20))
            fuerza.update({e: rnd.uniform(0.6, 1.6) for e in equipos})
            ligas_cl.append({"codigo": codigo, "nombre": f"Liga {codigo}",
                             "previa": _temporada(rnd, equipos, fuerza, 38, 1.0 if j else 0.0),
                             "ultima": _temporada(rnd, equipos, fuerza, jornadas, 1.0 if j else 0.0),
                             "previa2": _temporada(rnd, equipos, fuerza, 38, 1.0) if j != 1 else []})
            de_cl += equipos[:4]
        de_cl += [90000 + 10 * caso + j for j in range(6)]
        fuerza.update({e: rnd.uniform(0.6, 1.6) for e in de_cl if e >= 90000})
        validacion_cl.append({"ligas": ligas_cl, "cl": _torneo(rnd, de_cl, fuerza, 130, 2024),
                              "cl_previa": _torneo(rnd, de_cl, fuerza, n_previa_cl, 2023)})
    # redondeo: empates exactos (0.125, 2.675...), negativos y valores corrientes
    redondeo = [[x, n] for x in (0.125, 0.375, 2.675, 1.005, 12.345, 45.675, -0.125, 0.5, 1.5, 2.5)
                for n in (0, 1, 2)] + [[rnd.uniform(0, 100), rnd.choice((1, 2, 3, 4))] for _ in range(3000)]
    return {"fuerzas": fuerzas, "exactas": exactas, "tiros": _casos_tiros(rnd), "compactos": compactos,
            "partidos": partidos, "sueltos": sueltos, "champions": champions, "validacion": validaciones,
            "validacion_cl": validacion_cl, "redondeo": redondeo}


def _casos_tiros(rnd):
    """CSV de football-data.co.uk inventados para unos partidos de football-data.org, y los
    partidos (compactos y como los guarda la validación) que hay que casar con ellos: cada
    equipo con su nombre en el CSV (alguno escrito de dos formas), fechas del mismo día o de
    uno antes o después, partidos que el CSV no trae y filas que no están en la lista, tiros
    que faltan, filas rotas, BOM y CRLF."""
    casos = []
    for k in range(60):
        ids = [7000 + 40 * k + j for j in range(rnd.choice((6, 20)))]
        nombres = {t: rnd.choice(("Man United", "Nott'm Forest", "Ath Madrid", "Sp Lisbon", "Paris SG", "Dortmund"))
                   + f" {j}" for j, t in enumerate(ids)}
        dos_formas = {ids[0]: [nombres[ids[0]], nombres[ids[0]].replace("'", "").upper()]}
        partidos, dia = [], 20000 + rnd.randint(0, 300)
        for _ in range(rnd.choice((0, 5, 60, 200))):
            dia += rnd.choice((0, 0, 1, 3, 7))
            loc, vis = rnd.sample(ids, 2)
            partidos.append([dia, loc, vis, rnd.randint(0, 4), rnd.randint(0, 3)])
        filas_csv = []
        for p in partidos:
            if rnd.random() < 0.08:
                continue                                         # el CSV no lo trae (aún)
            d = p[0] + rnd.choice((0, 0, 0, 0, 1, -1))
            f = modelo._EPOCA.fromordinal(modelo._EPOCA.toordinal() + d)
            fecha = f"{f.day:02d}/{f.month:02d}/" + (f"{f.year}" if k % 2 else f"{f.year % 100:02d}")
            nom = lambda t: rnd.choice(dos_formas.get(t, [nombres[t]]))   # noqa: E731
            hst = "" if rnd.random() < 0.05 else str(p[3] + rnd.randint(0, 8))
            ast = str(p[4] + rnd.randint(0, 6))
            filas_csv.append(f"E0,{fecha},15:00,{nom(p[1])},{nom(p[2])},{p[3]},{p[4]},H,0,0,D,{rnd.randint(5, 20)},"
                             f"{rnd.randint(3, 15)},{hst},{ast},10,12")
        for _ in range(rnd.choice((0, 3))):                      # partidos que no son de la lista
            filas_csv.append(f"E0,01/01/2025,15:00,Otro {rnd.randint(1, 9)},Otro {rnd.randint(10, 19)},"
                             f"{rnd.randint(0, 3)},{rnd.randint(0, 3)},H,0,0,D,9,9,4,4,10,12")
        filas_csv += ["", "E0,31/02/2025,15:00,X,Y,1,0,H,0,0,D,9,9,4,4,1,1", "E0,,15:00,X,Y,1,0", "basura",
                      "E0,05/05/2025,15:00,X,Y,a,0,H,0,0,D,9,9,4,4,1,1"]
        rnd.shuffle(filas_csv)
        cab = "Div,Date,Time,HomeTeam,AwayTeam,FTHG,FTAG,FTR,HTHG,HTAG,HTR,HS,AS,HST,AST,HF,AF"
        texto = ("\ufeff" if k % 3 == 0 else "") + cab + "\n" + "\n".join(filas_csv)
        if k % 4 == 0:
            texto = texto.replace("\n", "\r\n")
        if k == 1:
            texto = "Div,Fecha,Local\nE0,01/01/2025,X"             # sin las columnas que hacen falta
        en_validacion = [{"fecha": modelo._EPOCA.fromordinal(modelo._EPOCA.toordinal() + p[0]).isoformat() + "T15:00:00Z",
                          "local": p[1], "visita": p[2], "gl": p[3], "gv": p[4]} for p in partidos]
        casos.append({"csv": texto, "lista": partidos, "partidos": en_validacion,
                      "codigo": rnd.choice(list(modelo.DIVISION_TIROS)), "season": rnd.choice((2009, 2025, 2026, 2099))})
    return casos


def _python(casos):
    fuerzas = []
    for c in casos["fuerzas"]:
        fz = modelo.ajustar_fuerzas(c["previa"], c["actual"], codigo_liga=c["codigo"], de_arriba=c["de_arriba"],
                                 previa2=c["previa2"])
        fuerzas.append(dict(fz, fuera=[modelo.fuerza_equipo(fz, t) for t in c["fuera"]],
                            equipos_arriba=modelo.equipos_de_partidos(c["previa"])))
    exactas = {"exp": [modelo.exp_exacto(x) for x in casos["exactas"]["exp"]],
               "log": [modelo.log_exacto(x) for x in casos["exactas"]["log"]]}
    tiros = []
    original_tiros = validacion._cargar_tiros
    try:
        for c in casos["tiros"]:
            filas = modelo.filas_tiros(c["csv"])
            validacion._cargar_tiros = lambda codigo, season: filas
            datos.TIROS_BASE = TIROS_BASE           # validacion._con_tiros solo baja si hay base
            try:
                tiros.append({"filas": filas, "casados": modelo.casar_tiros(c["lista"], filas),
                              "con_tiros": validacion._con_tiros("PL", 2025, c["partidos"]),
                              "url": datos.url_tiros(c["codigo"], c["season"])})
            finally:
                datos.TIROS_BASE = ""
    finally:
        validacion._cargar_tiros = original_tiros
    compactos = [modelo.partidos_compactos(modelo.solo_liga(ms)) for ms in casos["compactos"]]
    partidos = []
    for c in casos["partidos"]:
        xl, xv = modelo.calcular_xg_partido(c["local"], c["visita"], c["prom"])
        partidos.append({"xg": [xl, xv], **modelo.calcular_poisson(xl, xv), **modelo.mercados_de_goles(xl, xv, c["prom"])})
    sueltos = [{**modelo.calcular_poisson(c["gl"], c["gv"]), **modelo.mercados_de_goles(c["gl"], c["gv"], c["prom"])}
               for c in casos["sueltos"]]

    champions = []
    hoy = datos.ahora().isoformat()
    for k, c in enumerate(casos["champions"]):
        # fuerzas_champions de verdad, con la caché ya llena: no pide nada a la API
        # y su historial en la Champions, con la liga de cada rival ya en la caché
        def fuerzas_cl(x):
            tid = x["id"]
            cache = {"liga_equipo": {str(tid): {"liga": x["liga"], "actualizado": hoy}},
                     "ligas": {}, "priors": {}, "fixtures": {}, "partidos_liga": {}, "fuerzas": {}}
            for rival, liga in c["rivales"].items():
                cache["liga_equipo"][rival] = {"liga": liga, "actualizado": hoy}
            if x["liga"]:
                # su liga en la caché, como la dejan obtener_prior_liga y obtener_promedio_liga:
                # obtener_fuerzas_liga ajusta las fuerzas sin pedir nada
                season = datos.temporada_actual(x["liga"])
                cache["ligas"][x["liga"]] = dict(x["prom"], actualizado=hoy)
                cache["partidos_liga"][x["liga"] + ":actual"] = {"temporada": season, "partidos": x["actual"],
                                                                "actualizado": hoy, "formato": modelo.FORMATO_LISTAS}
                if x["previa"]:
                    cache["partidos_liga"][x["liga"] + ":previa"] = {"temporada": season - 1, "partidos": x["previa"],
                                                                    "actualizado": hoy, "formato": modelo.FORMATO_LISTAS}
                    # y la de antes, ya bajada (obtener_previa2_liga no pide nada)
                    cache["partidos_liga"][x["liga"] + ":previa2"] = {"temporada": season - 2, "partidos": x["previa2"],
                                                                     "actualizado": hoy, "formato": modelo.FORMATO_LISTAS}
                if x["liga"] in modelo.LIGA_DE_ARRIBA:
                    # la temporada anterior de la liga de arriba, ya bajada (y vacía:
                    # ninguno de sus equipos juega aquí)
                    sup = modelo.LIGA_DE_ARRIBA[x["liga"]]
                    s_sup = datos.temporada_actual(sup) - 1
                    cache["priors"][sup] = {"avg_local": 1.5, "avg_visita": 1.2, "temporada": s_sup, "actualizado": hoy}
                    cache["partidos_liga"][sup + ":previa"] = {"temporada": s_sup, "partidos": [], "actualizado": hoy,
                                                               "formato": modelo.FORMATO_LISTAS}
            cache["ligas"]["CL"] = dict(c["cl"], historial={str(tid): x["hist_actual"]}, actualizado=hoy)
            if c["previa"]:
                cache["priors"]["CL"] = dict(c["previa"], historial={str(tid): x["hist_previa"]}, actualizado=hoy)
            return datos.fuerzas_champions(tid, cache)
        fl = fuerzas_cl(c["local"])
        fv = fuerzas_cl(c["visita"])
        champions.append({"local": fl, "visita": fv, "xg": list(modelo.calcular_xg_champions(fl, fv, c["cl"]))})

    vals = []
    original = validacion._cargar_temporada
    original_tiros = validacion._cargar_tiros
    validacion._cargar_tiros = lambda codigo, season: []   # los tiros ya van en los partidos
    try:
        for c in casos["validacion"]:
            temporadas = {(c["codigo"], c["season"] - 1): c["previa"], (c["codigo"], c["season"]): c["ultima"],
                          (c["codigo"], c["season"] - 2): c["previa2"]}
            if c.get("arriba"):
                temporadas[(modelo.LIGA_DE_ARRIBA[c["codigo"]], c["season"] - 1)] = c["arriba"]
            validacion._cargar_temporada = lambda codigo, season: temporadas.get((codigo, season), [])
            vals.append(validacion.validar_liga(c["codigo"], c["nombre"], c["season"]))
        vals_cl = []
        for caso in casos["validacion_cl"]:
            temporadas = {}
            for l in caso["ligas"]:
                temporadas[(l["codigo"], 2023)] = l["previa"]
                temporadas[(l["codigo"], 2024)] = l["ultima"]
                temporadas[(l["codigo"], 2022)] = l["previa2"]
            validacion._cargar_temporada = lambda codigo, season, torneo=False: temporadas.get((codigo, season), [])
            info_cl = {"fechas": validacion.fechas_por_dia(caso["cl"]),
                       "equipos": {t for m in caso["cl"] for t in (m["local"], m["visita"])}}
            fotos = {}
            ligas = [validacion.validar_liga(l["codigo"], l["nombre"], 2024, info_cl, fotos) for l in caso["ligas"]]
            vals_cl.append({"ligas": ligas, "fotos": fotos,
                            "cl": validacion.validar_champions("Champions League", 2024, caso["cl"], caso["cl_previa"],
                                                               fotos)})
    finally:
        validacion._cargar_temporada = original
        validacion._cargar_tiros = original_tiros

    constantes = {k: getattr(modelo if hasattr(modelo, k) else datos, k) for k in (
        "LIGAS", "TORNEOS", "FACTOR_LIGA", "FACTOR_OTRA_LIGA", "EXPONENTE_FUERZA_CHAMPIONS", "K_HISTORIAL_CHAMPIONS",
        "DIAS_VALIDEZ_LIGA_EQUIPO", "HORAS_VALIDEZ_LIGA", "HORAS_VALIDEZ_PREDICCION", "KALMAN_DERIVA",
        "KALMAN_INICIO", "KALMAN_TEMPORADA", "KALMAN_NUEVO", "PESO_TIROS", "EXPONENTE_FUERZAS", "DIVISION_TIROS",
        "DIAS_REINTENTO_PREVIA2",
        "HORAS_VALIDEZ_TIROS", "DIAS_VALIDEZ_TIROS_PREVIA", "HORAS_REINTENTO_TIROS",
        "ATAQUE_RECIEN_LLEGADO", "DEFENSA_RECIEN_LLEGADO",
        "LIGA_DE_ARRIBA", "ATAQUE_DESCENDIDO", "DEFENSA_DESCENDIDO", "VERSION_MODELO", "FORMATO_LISTAS",
        "K_LIGA", "PRIOR_AVG_LOCAL", "PRIOR_AVG_VISITA", "DIAS_VALIDEZ_PRIOR",
        "LIMITE_GOLES", "RHO_EMPATES", "ENCOGER_TOTAL", "MENOS_CEROS", "DIAS_SEMANA", "MAX_DIAS_BUSQUEDA",
        "HORAS_VALIDEZ_FIXTURES")}
    constantes.update({
        "ESCALA_CHAMPIONS": list(modelo.ESCALA_CHAMPIONS),
        "LIGAS_ANO_NATURAL": sorted(datos.LIGAS_ANO_NATURAL),
        "TIROS_BASE": TIROS_BASE,
        "TZ": datos._TZ_NOMBRE,
    })
    redondeo = [round(x, n) for x, n in casos["redondeo"]]
    return {"constantes": constantes, "fuerzas": fuerzas, "exactas": exactas, "tiros": tiros,
            "compactos": compactos, "partidos": partidos,
            "sueltos": sueltos, "champions": champions, "validacion": vals, "validacion_cl": vals_cl,
            "validacion_cl_tramos": vals_cl, "redondeo": redondeo}


class Comparador:
    def __init__(self):
        self.valores = 0
        self.distintos = []      # (ruta, python, js)

    def comparar(self, a, b, ruta=""):
        if isinstance(a, dict) and isinstance(b, dict):
            for k in sorted(set(a) | set(b)):
                if k not in a or k not in b:
                    self.distintos.append((f"{ruta}.{k}", a.get(k, "<falta>"), b.get(k, "<falta>")))
                elif k == "marcadores":
                    self.comparar_marcadores(a[k], b[k], f"{ruta}.{k}")
                else:
                    self.comparar(a[k], b[k], f"{ruta}.{k}")
        elif isinstance(a, (list, tuple)) and isinstance(b, (list, tuple)):
            if len(a) != len(b):
                self.distintos.append((ruta + "[len]", len(a), len(b)))
            for i, (x, y) in enumerate(zip(a, b)):
                self.comparar(x, y, f"{ruta}[{i}]")
        else:
            self.valores += 1
            numeros = (isinstance(a, (int, float)) and not isinstance(a, bool)
                       and isinstance(b, (int, float)) and not isinstance(b, bool))
            if not numeros:
                if a != b:
                    self.distintos.append((ruta, a, b))
            elif float(a) != float(b) and not self._intermedio(ruta, a, b):
                self.distintos.append((ruta, a, b))

    @staticmethod
    def _intermedio(ruta, a, b):
        """Ataque y defensa de la Champions no se publican: son la raíz de un
        cociente, y pow() de glibc y Math.pow de V8 pueden diferir en la última
        cifra binaria. Lo que se publica son los goles esperados, redondeados."""
        return ruta.endswith((".ataque", ".defensa")) and abs(a - b) <= 1e-12 * max(abs(a), abs(b), 1)

    def comparar_marcadores(self, a, b, ruta):
        """Dos marcadores con la misma probabilidad pueden salir en otro orden
        (numpy no desempata siempre igual). Solo pasa en casos degenerados, con
        probabilidad 0: ahí qué marcador sale es indiferente."""
        if len(a) != len(b):
            self.distintos.append((ruta + "[len]", len(a), len(b)))
            return
        for i, (x, y) in enumerate(zip(a, b)):
            if x[2] == 0 and y[2] == 0:
                self.valores += 3
                continue
            self.comparar(x, y, f"{ruta}[{i}]")


def _sin_indices(ruta):
    """partidos[12].prob_local -> partidos[].prob_local, para agrupar."""
    out, dentro = [], False
    for ch in ruta:
        if ch == "[":
            dentro = True
            out.append("[]")
        elif ch == "]":
            dentro = False
        elif not dentro:
            out.append(ch)
    return "".join(out)


def main():
    rnd = random.Random(20261016)
    casos = _casos(rnd)
    py = json.loads(json.dumps(_python(casos)))   # mismas reglas de JSON que el lado JS
    proc = subprocess.run(["node", "--input-type=module", "-e", NODE, AQUI], input=json.dumps(casos),
                          capture_output=True, text=True, timeout=300)
    if proc.returncode != 0:
        print(proc.stderr, file=sys.stderr)
        return 1
    js = json.loads(proc.stdout)

    fallos = 0
    for parte in ("constantes", "fuerzas", "exactas", "tiros", "compactos", "partidos", "sueltos", "champions",
                  "validacion", "validacion_cl", "validacion_cl_tramos", "redondeo"):
        comp = Comparador()
        comp.comparar(py[parte], js[parte], parte)
        tolerables, graves = [], []
        for ruta, a, b in comp.distintos:
            numeros = all(isinstance(x, (int, float)) and not isinstance(x, bool) for x in (a, b))
            # un redondeo en el borde: como mucho una unidad de la última cifra que se publica
            # (las fuerzas y las listas no se redondean: tienen que salir idénticas)
            if (parte not in ("constantes", "fuerzas", "exactas", "tiros", "compactos", "redondeo") and numeros
                    and abs(a - b) <= 0.0100000001):
                tolerables.append((ruta, a, b))
            else:
                graves.append((ruta, a, b))
        graves_reales = graves
        proporcion = len(tolerables) / max(comp.valores, 1)
        ok = not graves_reales and proporcion <= 0.001
        fallos += not ok
        print(f"{'OK  ' if ok else 'MAL '} {parte:11} {comp.valores:7} valores, "
              f"{len(comp.distintos)} distintos ({len(tolerables)} en el borde de un redondeo)")
        for ruta, a, b in (graves_reales + tolerables)[:8]:
            print(f"       {ruta}: python={a!r} js={b!r}")
        if graves_reales:
            grupos = {}
            for ruta, _, _ in graves_reales:
                grupos[_sin_indices(ruta)] = grupos.get(_sin_indices(ruta), 0) + 1
            print("       por campo:", dict(sorted(grupos.items(), key=lambda x: -x[1])[:6]))

    # La web lleva las mismas cabeceras en los dos sitios: las de app.py y las de
    # public/_headers (Cloudflare). Una CSP distinta rompería la web solo en uno. La
    # Permissions-Policy, también en el Worker (PERMISOS de worker/index.js).
    reglas = {}
    with open(os.path.join(AQUI, "public", "_headers"), encoding="utf-8") as f:
        lineas = f.read().splitlines()
    for linea in lineas:
        if linea.startswith("  ") and ":" in linea:
            nombre, valor = linea.strip().split(":", 1)
            reglas[nombre] = valor.strip()
    ok = (reglas.get("Content-Security-Policy") == app.CSP_WEB
          and reglas.get("Strict-Transport-Security") == "max-age=31536000"
          and reglas.get("Cache-Control") == "no-store, must-revalidate"
          and reglas.get("Permissions-Policy") == app.PERMISOS
          and reglas.get("Cross-Origin-Opener-Policy") == "same-origin"
          and f'"{app.PERMISOS}"' in open(os.path.join(AQUI, "worker", "index.js"), encoding="utf-8").read())
    fallos += not ok
    print(f"{'OK  ' if ok else 'MAL '} cabeceras   public/_headers {'=' if ok else '!='} app.py")
    print("\nParidad: " + ("todo igual." if not fallos else f"{fallos} partes con diferencias."))
    return 1 if fallos else 0


if __name__ == "__main__":
    sys.exit(main())
