import { G, LIGAS, POCO_FIABLES, esFavorito, favoritos, htmlInsignia, tramo } from "./base.js";
import { fechasEl, mqEscritorio, ordenEl, tiraLigasEl } from "./dom.js";
import { ICONO_TABLA } from "./iconos.js";
import { MESES, diaCorto, esc, fechaLarga, normalizar, partes, porDias, porLigas } from "./utilidades.js";
import { ORDENES, favorito, ordenar } from "./probabilidades.js";
import { FAV, bloqueGrupo, bloquesDePartidos, htmlInsigniaFav } from "./fila.js";
import { primerDia } from "./rutas.js";
import { bloquesEquipo } from "./equipo.js";
import { bloquesResultados } from "./resultados.js";
import { bloquesPorra, chipPorra } from "./porra.js";
import { bloqueAvisos } from "./avisos.js";
import { bloqueCalendario } from "./calendario.js";

// ==========================================
// CONTENIDO DEL CENTRO
// ==========================================
function nombreDia(d) {
  const L = d.etiqueta;
  return (L === "Hoy" || L === "Mañana" ? L + ", " : L + " ") + fechaLarga(d.fecha);
}

export function bloquesCentro(todos, ruta) {
  // búsqueda: lista plana por hora, con día y liga en cada fila
  if (G.busqueda) {
    const q = normalizar(G.busqueda).trim();
    const hallados = todos.filter(p => [p.local, p.visita, p.local_corto, p.visita_corto]
      .some(n => n && normalizar(n).indexOf(q) >= 0));
    return { titulo: "Búsqueda", sub: hallados.length + " partido" + (hallados.length === 1 ? "" : "s"),
             mezcla: true, bloques: bloquesDePartidos(ordenar(hallados), { conDia: true }),
             vacio: hallados.length ? null : ["Ningún partido de «" + G.busqueda + "»",
               "Solo se buscan los partidos de la ventana actual. Prueba con otra grafía o con el nombre corto del club."] };
  }

  if (ruta.vista === "equipo") return bloquesEquipo(todos, ruta.id);
  if (ruta.vista === "resultados") return bloquesResultados(ruta.semana);
  if (ruta.vista === "porra") return bloquesPorra(todos);

  if (ruta.vista === "favoritos") {
    const suyos = todos.filter(esFavorito);
    const out = { titulo: "Mis equipos", sub: suyos.length + " partido" + (suyos.length === 1 ? "" : "s"),
                  mezcla: true, bloques: [] };
    if (!favoritos.size) {
      out.vacio = ["Todavía no sigues a ningún equipo",
        "Abre un partido y toca la estrella de un equipo: sus partidos saldrán aquí y los primeros de cada día."];
      return out;
    }
    const tarjetas = [bloqueAvisos(), bloqueCalendario()].filter(Boolean);
    if (!suyos.length) {
      out.vacio = ["Tus equipos no juegan esta semana", "Sigues a " + [...favoritos].join(", ") + "."];
      out.extra = tarjetas;
      return out;
    }
    out.bloques.push(...tarjetas);
    if (G.orden !== "hora") { out.bloques.push(...bloquesDePartidos(ordenar(suyos), { conDia: true })); return out; }
    porDias(suyos).forEach(d => {
      out.bloques.push(bloqueGrupo("fav-" + d.fecha, nombreDia(d), d.partidos.length, null, "dia"));
      out.bloques.push.apply(out.bloques, bloquesDePartidos(ordenar(d.partidos), { conDia: false }));
    });
    return out;
  }

  if (ruta.vista === "liga") {
    const suyos = todos.filter(p => (p.liga_codigo || p.liga) === ruta.liga);
    const sel = ruta.fecha ? suyos.filter(p => p.fecha === ruta.fecha) : suyos;
    const nombre = suyos.length ? suyos[0].liga : ruta.liga;
    const out = { titulo: nombre, sub: (ruta.fecha ? fechaLarga(ruta.fecha) : "toda la semana")
      + (POCO_FIABLES[ruta.liga] ? " · fiabilidad baja" : ""), mezcla: false, bloques: [] };
    if (!sel.length) { out.vacio = ["Nada ese día", "Esta liga no juega en la fecha elegida."]; return out; }
    if (G.orden !== "hora" || ruta.fecha) {
      out.bloques = bloquesDePartidos(ordenar(sel), { conDia: !ruta.fecha });
      return out;
    }
    porDias(sel).forEach(d => {
      out.bloques.push(bloqueGrupo(d.fecha, nombreDia(d), d.partidos.length, null, "dia"));
      out.bloques.push.apply(out.bloques, bloquesDePartidos(ordenar(d.partidos), { conDia: false }));
    });
    return out;
  }

  if (ruta.vista === "semana" || (ruta.vista === "inicio" && mqEscritorio.matches)) {
    const out = { titulo: "Toda la semana", sub: todos.length + " partidos", mezcla: true, bloques: [] };
    if (G.orden !== "hora") { out.bloques = bloquesDePartidos(ordenar(todos), { conDia: true }); return out; }
    porDias(todos).forEach(d => {
      // los de tus equipos, primero en su día (en la vista de un día van en su grupo)
      const lista = ordenar(d.partidos);
      out.bloques.push(bloqueGrupo(d.fecha, nombreDia(d), d.partidos.length, null, "dia"));
      out.bloques.push.apply(out.bloques, bloquesDePartidos(
        lista.filter(esFavorito).concat(lista.filter(p => !esFavorito(p))), { conDia: false }));
    });
    return out;
  }

  // un día, agrupado por liga en orden fijo
  const fecha = ruta.vista === "dia" ? ruta.fecha : primerDia(todos);
  const delDia = todos.filter(p => p.fecha === fecha);
  const d0 = porDias(delDia)[0];
  const out = { titulo: d0 ? nombreDia(d0) : "Sin partidos", sub: delDia.length + " partidos", mezcla: false, bloques: [] };
  if (!delDia.length) { out.vacio = ["Nada ese día", "No hay partidos programados en esta fecha."]; return out; }
  if (G.orden !== "hora") {
    out.mezcla = true;
    out.bloques = bloquesDePartidos(ordenar(delDia), { conDia: false });
    return out;
  }
  // los de tus equipos, primero y en su propio grupo (no se repiten en su liga)
  const mios = delDia.filter(esFavorito);
  if (mios.length) {
    out.bloques.push(bloqueGrupo("fav-" + fecha, "Mis equipos", mios.length, FAV, "liga"));
    out.bloques.push.apply(out.bloques, bloquesDePartidos(ordenar(mios), { conDia: false }));
  }
  porLigas(delDia.filter(p => !esFavorito(p))).forEach(L => {
    out.bloques.push(bloqueGrupo(L.codigo + "-" + fecha, L.nombre, L.partidos.length, L.codigo, "liga"));
    out.bloques.push.apply(out.bloques, bloquesDePartidos(ordenar(L.partidos), { conDia: false }));
  });
  return out;
}

// ==========================================
// DÍAS: el único calendario
// ==========================================
function htmlForma(partidos) {
  // una barrita por partido, alto según la fuerza del favorito, de más a menos claro
  const con = partidos.filter(p => !p.pendiente).map(favorito).sort((a, b) => b - a);
  const sin = partidos.length - con.length;
  return '<span class="forma" aria-hidden="true">'
    + con.map(v => '<i style="height:' + Math.max(3, Math.round((v - 30) / 60 * 20)) + 'px;background:'
        + tramo(Math.round(v)).bg + '"></i>').join("")
    + Array(sin).fill('<i style="height:2px;background:var(--linea-viva)"></i>').join("")
    + '</span>';
}

export function pintarFechas(todos, ruta) {
  let conjunto = todos, base = "#/dia/", todoHash = "#/semana", todoTexto = "Semana", sel;
  if (ruta.vista === "liga") {
    conjunto = todos.filter(p => (p.liga_codigo || p.liga) === ruta.liga);
    base = "#/liga/" + encodeURIComponent(ruta.liga) + "/";
    todoHash = "#/liga/" + encodeURIComponent(ruta.liga);
    todoTexto = "Todas";
    sel = ruta.tabla ? "tabla" : ruta.fecha || "";
  } else if (ruta.vista === "semana") sel = "";
  else if (ruta.vista === "dia") sel = ruta.fecha;
  else if (ruta.vista === "inicio") sel = mqEscritorio.matches ? "" : primerDia(todos);
  if (G.busqueda) sel = null;

  const dias = porDias(conjunto);
  const html = '<button class="dia-celda toda" data-hash="' + esc(todoHash) + '" aria-current="' + (sel === "") + '"'
    + ' aria-label="' + esc(todoTexto + ", " + conjunto.length + " partidos en " + dias.length + " días") + '">'
    + '<span class="dow">' + esc(todoTexto) + '</span>'
    + '<span class="cuantos num">' + conjunto.length + '</span>'
    + '<span class="fecha num">' + dias.length + '<small>' + (dias.length === 1 ? "día" : "días") + '</small></span>'
    + htmlForma(conjunto) + '</button>'
    + (ruta.vista === "liga" && LIGAS[ruta.liga] && !LIGAS[ruta.liga].copa
      ? '<button class="dia-celda tabla-celda" data-hash="#/liga/' + esc(encodeURIComponent(ruta.liga)) + '/tabla"'
        + ' aria-current="' + (sel === "tabla") + '" aria-label="Tabla y proyección de la temporada">'
        + '<span class="dow">Tabla</span><span class="fecha">' + ICONO_TABLA + '</span>'
        + '<span class="que">y proyección</span></button>'
      : "")
    + dias.map(d => {
      const p = partes(d.fecha);
      return '<button class="dia-celda" data-hash="' + esc(base + d.fecha) + '" aria-current="' + (sel === d.fecha) + '"'
        + ' aria-label="' + esc(nombreDia(d) + ", " + d.partidos.length + " partidos") + '">'
        + '<span class="dow">' + esc(d.etiqueta === "Hoy" || d.etiqueta === "Mañana" ? d.etiqueta : diaCorto(d.etiqueta)) + '</span>'
        + '<span class="cuantos num">' + d.partidos.length + '</span>'
        + '<span class="fecha num">' + p.d + '<small>' + MESES[p.m - 1] + '</small></span>'
        + htmlForma(d.partidos) + '</button>';
    }).join("");
  if (fechasEl.dataset.huella === html) return;
  fechasEl.dataset.huella = html;
  fechasEl.innerHTML = html;
  const elegido = fechasEl.querySelector('[aria-current="true"]:not(.toda)');
  if (elegido && elegido.dataset.hash !== fechasEl.dataset.elegido) {
    fechasEl.dataset.elegido = elegido.dataset.hash;
    elegido.scrollIntoView({ block: "nearest", inline: "nearest" });
  }
}

export function pintarTiraLigas(todos, ruta) {
  const activa = ruta.vista === "liga" ? ruta.liga : ["favoritos", "equipo", "porra"].includes(ruta.vista) ? null : "";
  const html = '<button class="sin-insignia" data-liga="" aria-current="' + (activa === "") + '">Todas <span class="n num">' + todos.length + '</span></button>'
    + (favoritos.size ? '<button data-hash="#/favoritos" aria-current="' + (ruta.vista === "favoritos") + '">'
      + htmlInsigniaFav("redonda") + 'Mis equipos <span class="n num">' + todos.filter(esFavorito).length + '</span></button>' : "")
    + chipPorra(ruta)
    + porLigas(todos).map(L => '<button data-liga="' + esc(L.codigo) + '" aria-current="' + (activa === L.codigo) + '">'
      + htmlInsignia(L.codigo, "redonda") + esc(L.nombre)
      + ' <span class="n num">' + L.partidos.length + '</span></button>').join("");
  if (tiraLigasEl.dataset.huella === html) return;
  tiraLigasEl.dataset.huella = html;
  tiraLigasEl.innerHTML = html;
}

export function pintarOrden() {
  const html = Object.keys(ORDENES).map(k => '<button data-orden="' + k + '" aria-pressed="' + (G.orden === k) + '">'
    + esc(ORDENES[k].etiqueta) + '</button>').join("");
  if (ordenEl.dataset.huella === html) return;
  ordenEl.dataset.huella = html;
  ordenEl.innerHTML = html;
}
