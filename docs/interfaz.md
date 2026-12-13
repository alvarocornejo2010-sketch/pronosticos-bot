# Interfaz

Parte del contexto de `pronosticos-bot`; el índice está en `CLAUDE.md`.

**La interfaz no usa Jinja2.** `public/index.html` (antes `templates/`) no tiene
ni una etiqueta `{{ }}`: Flask la sirve como plantilla (`template_folder=
"public"`) y Cloudflare como archivo estático, con sus cabeceras en
`public/_headers`. Es un shell estático con el CSS en `public/estilos.css` y el JS en
módulos ES nativos (ver "Los módulos de la web" más abajo; la imagen para historias va
aparte, en `public/imagen.js`, que se carga con `import()` solo al pulsar "Imagen"), que se pinta entero en
el cliente sondeando `/api/estado` (cada 15 s mientras hay cálculo en curso, cada
minuto el resto del tiempo y nada con la pestaña oculta: al volver a ella pide en
el acto). El sondeo lleva el ETag de la vez anterior y, si nada cambió, el servidor
contesta 304 sin cuerpo (`condicional` en `worker/index.js`, `_condicional` en
`app.py`; también `/api/registro` y `/api/validacion`): antes viajaban ~100 KB (15
comprimidos) cada 30 s, ~1,8 MB por hora de datos móviles. Con 304 la web repinta
igual, por lo que depende de la hora (la cuenta atrás, los que ya empezaron, Hoy y
Mañana): cuesta 11-26 ms en un móvil lento. No hay `static/`, ni build, ni
dependencias de JS; de
fuera solo llegan las fuentes Saira y Figtree (Google Fonts, con fallback del
sistema), los escudos (URLs de football-data.org) y, al crear una cuenta,
Cloudflare Turnstile (ver "Cuentas" en `docs/cuentas.md`). Al tocar la web se trabaja
sobre las funciones `pintar*` y `html*` de los módulos de `public/js/`, no sobre bucles de
plantilla. **Nada de JavaScript en `index.html`** (ni `<script>` en línea ni
`onclick=`): la CSP (`script-src 'self'`) lo bloquearía y la web se quedaría en
blanco. Para cargar algo de otro dominio hay que añadirlo a la CSP en los dos
sitios (ver "Seguridad" en `docs/seguridad.md`). Ojo al probar en local: fuera del modo debug, Flask guarda la
plantilla compilada y no ve los cambios de `index.html` hasta reiniciar. Cada
zona guarda una "huella" de lo último que pintó y solo toca el DOM si cambió
(`pintarBloques` lo hace bloque a bloque en la lista central): sin eso la tabla
parpadearía y perdería el scroll en cada sondeo. Los nombres de equipo vienen de
football-data.org, así que todo lo que entra pasa por `esc()`.

**Los módulos de la web** (dic 2026; antes, un `app.js` de 3.500 líneas y 1.140 de CSS en
`index.html`). Sin build, sin bundler y sin dependencias: módulos ES nativos.
- `public/app.js` es el único punto de entrada (`<script type="module" src="/app.js">` en
  `index.html`): el sondeo y el arranque. Importa los demás de `public/js/`, uno por cada
  sección del `app.js` de antes: `errores.js` (el primero), `dom.js` (`$` y los elementos fijos
  de la página; sin imports, porque otros los usan al cargarse), `base.js` (favoritos, enlaces,
  ligas, la rampa y **`G`**), `iconos.js`, `utilidades.js`, `probabilidades.js`, `fila.js`,
  `rutas.js`, `tabla.js`, `equipo.js`, `previa.js`, `resultados.js`, `porra.js`, `centro.js`,
  `ligas.js`, `panorama.js`, `barra.js`, `render.js`, `interaccion.js`, `visitas.js`,
  `instalar.js`, `cuenta.js`, `avisos.js` y `calendario.js`.
- **`G`** (en `base.js`) es el estado que se cambia desde más de un módulo (`G.datos`,
  `G.orden`, `G.busqueda`, `G.porra`...): un módulo no puede reasignar una variable que
  importa. Lo que solo cambia su módulo se queda como `let` en él.
- Lo que el `app.js` de antes hacía al cargarse (escuchas, la entrada de las visitas, el
  service worker) va en un `iniciar*()` de su módulo, que `app.js` llama en el orden de
  siempre: con módulos, el orden de carga depende de quién importa a quién.
- **Ojo con lo que se usa al cargar un módulo** (fuera de funciones): si es un `const` de otro
  módulo que aún no se ha cargado por una importación circular, la web se queda en blanco
  ("Cannot access ... before initialization"). Por eso `$` y los elementos de la página viven
  en `dom.js` y los iconos en `iconos.js`, sin imports.
- Las pruebas llegan al estado con `window.__web` (`G`, `render`, `cuenta` y las dos funciones que
  usa `interfaz.mjs`), que pone `app.js`.
- Partido en dic 2026 con un script que movió cada sentencia tal cual (comprobado: todas las
  del `app.js` de antes están en algún módulo) y con capturas de 20 vistas en escritorio y en
  móvil, iguales antes y después. Un módulo nuevo va en `public/js/` (Flask los sirve todos,
  `ARCHIVOS_JS`) y en `ARCHIVOS_WEB` de `worker/visitas.js` (`pruebas/paginas.mjs` lo
  comprueba).

**Interfaz: marcador de estadio de noche (oct 2026).** Grande y legible, sin
márgenes vacíos. La banda de arriba es el marcador; debajo, tableros redondeados:

- Escritorio (≥1180px): banda del marcador arriba (marca, buscador —`/` lo
  enfoca, Esc lo limpia— y los 10 próximos partidos como tarjetas con escudos,
  cuenta atrás y la casilla dorada del favorito). Debajo, tres tableros de alto
  fijo. Izquierda: Ligas (insignia con la sigla, media de goles que usa el
  modelo y recuento) y Fiabilidad medida (`/api/validacion`, con selector
  1X2 / +2.5 / Ambos y, en Cloudflare, Temporada / En vivo: el registro en
  vivo de `/api/registro`). Centro: tira de días + tabla. Derecha: Los más
  claros (los 8 favoritos más fuertes de la semana; un clic abre el partido),
  Confianza del favorito (histograma), Últimos 7 días (en cuántos acertó el
  favorito frente a lo que esperaban sus probabilidades, por tramo, y la mayor
  sorpresa) y Resultados (los últimos 8 partidos terminados del registro: lo que
  la web le dio a lo que pasó y si acertó el favorito, con un enlace al historial de
  todas las semanas, `#/resultados`); los dos últimos, solo en Cloudflare. Abajo, barra de estado. Entre 880 y
  1179px los laterales se apilan en una sola columna. En móvil, una columna con
  pestañas fijas abajo: Partidos / Panorama / Ligas; la cabecera no es pegajosa
  (se va al bajar y las cabeceras de grupo se anclan arriba del todo).
- Un solo calendario: la tira de días. Primera tarjeta "Semana" (o "Todas" en
  una liga) y luego un día por tarjeta, con su recuento y una barrita por
  partido coloreada por la fuerza del favorito. Antes había además un
  calendario mensual a la izquierda y un "mapa de la ventana" por días a la
  derecha: se quitaron por repetir lo mismo. "Cómo leer la tabla" también se
  quitó: cada cabecera de columna lo explica en un tooltip.
- La tabla responde al ancho del panel central (container query `centro`), no
  al de la ventana. Las columnas entran por prioridad: <640px compacta (equipos
  apilados + 1 X 2), ≥640px tabla con 1 X 2, ≥780px más de 2.5 y ambos marcan,
  ≥940px 1X/X2/12, ≥1080px goles esperados y muestra, ≥1280px la barra de
  reparto. La columna Liga solo aparece en las vistas que mezclan ligas. En las
  que mezclan días en una sola lista (Claros o Reñidos, una liga entera fuera del
  orden por hora, la búsqueda) cada fila lleva su día ("Sáb 31 oct", o solo "Hoy" /
  "Mañana") debajo de la hora, y la columna de la hora se ensancha (`con-dia` en
  `.centro`, `--col-hora` y `--col-hora-c`): antes iba al lado, no cabía en la
  columna y se metía bajo el escudo del local (oct 2026).
- **El detalle de un partido** (al abrirlo, oct 2026; antes era una lista de
  etiquetas con frases). Arriba, los dos equipos frente a frente (escudo,
  nombre entero y "Seguir"; con el panel central de menos de 420px, solo la
  estrella, que el texto no cabía), y en medio la liga, la hora y Compartir. Debajo,
  el pronóstico en una frase (`htmlVeredicto`: "Favorito claro: X. De cada 10
  partidos así, gana unos 7"; claro con 60 o más, intermedio de 45 a 59 y parejo
  por debajo, los tramos del registro, con el entero que enseña la tabla). Luego,
  bloques con título pequeño: Quién gana (una barra repartida 1/X/2, cada tramo
  en el tono de la rampa de su probabilidad, con leyenda), Doble oportunidad
  (tres casillas), Goles esperados (dos barras enfrentadas desde el centro, en
  la tinta del texto: no son probabilidades), Portería a cero, Cómo gana
  (cuatro casillas: gana por 2 o más y gana sin recibir gol, de cada uno; ver
  "Mercados de goles" en `docs/mercados-de-goles.md`), Goles en el partido (el histograma 0 a 5+), Más / menos (1.5, 2.5 y 3.5, una barra
  repartida cada una), Ambos marcan y Marcadores más probables (tres
  casillas). Al final, apagado, "Cómo se calculó": muestra, cuándo, lo de la
  Champions y las notas. Los avisos (pocos partidos, liga fuera del plan,
  números viejos) van justo debajo de los equipos. Con el panel central de
  760px o más (container query `centro`), resultado y goles en dos columnas.
  Todos los % son enteros, los mismos que la tabla (`reparto`); "menos de" y
  "ambos marcan: no" son 100 menos el entero de "más de" y "sí". Cada % de los
  mercados (1X2, doble oportunidad, porterías a cero, cómo gana, más/menos, ambos
  marcan y marcadores) lleva debajo su **cuota justa** (`cuotaJusta`: 100 / el entero que
  se enseña, para que cuadre a la vista: 56 % es 1.79), siempre visible, como
  pidió el dueño del proyecto (oct 2026); "Cómo se calculó" explica qué es (lo que
  pagaría una apuesta sin el margen de la casa; las casas pagan menos) y que
  apostar es solo para mayores de 18. El histograma de goles no la lleva.
- Los % de 1/X/2 se redondean por resto mayor para que sumen 100, y la doble
  oportunidad se suma de esos mismos enteros: lo que se lee, cuadra. Igual el
  histograma de goles; "menos de" y "ambos marcan: no" se restan del número ya
  redondeado. La casilla de los próximos y la de los más claros usan el mismo
  entero que la tabla (`pctFavorito`).
- Rutas por hash: `#/`, `#/semana`, `#/dia/2026-10-10`, `#/liga/PD`,
  `#/liga/PD/2026-10-10`, `#/liga/PD/tabla` (ver "Tabla y proyección" en `docs/tabla.md`), `#/favoritos`,
  `#/equipo/86` (ver "Página de cada equipo" en `docs/equipos.md`), `#/resultados` y `#/resultados/2026-10-26`
  (ver "Historial de aciertos" en `docs/resultados.md`), `#/porra` (ver "Porra contra el modelo" en `docs/porra.md`). `#/` es toda la semana en escritorio y
  el primer día en móvil. Y cinco sin hash, para compartir y para los buscadores:
  `/partido/123` (ver "Compartir y favoritos" en `docs/compartir.md`), `/equipo/86`, que pasa en el acto a
  `/#/equipo/86`, `/liga/PD`, que pasa a `/#/liga/PD` (ver "Buscadores" en `docs/buscadores.md`), `/resultados`
  (o `/resultados/2026-10-26`), que pasa a `/#/resultados`, y `/porra`, que pasa a `/#/porra`.
- Tipografía: Saira (marca, títulos y todos los números) y Figtree (nombres y
  textos), de Google Fonts. Las dos tienen cifras tabulares, comprobadas en el
  navegador: las columnas de números no bailan.
- Redondeo con jerarquía: tableros 20px, tarjetas 14, controles 10, celdas 8 y
  píldoras redondas. Sin sombras ni degradados de adorno.
- Color: el oro es la probabilidad y nada más lo usa. La rampa es de un solo
  tono ámbar, 8 tramos (`RAMPA`), validada con el modo `--ordinal` del script
  de dataviz: luminosidad monótona, saltos ≥ 0.06, el tramo más bajo ≥ 2:1
  sobre el tablero y sobre el hover, tono que varía 11°. Tinta blanca en los
  tres primeros tramos y oscura en el resto, todas ≥ 4.8:1. La rampa anterior
  (arena oliva) no pasaba ese validador: dos tramos casi iguales, el más bajo a
  1.15:1 del fondo y 53° de tono. El blanco marca lo seleccionado (día, liga,
  orden). En las casillas, la etiqueta, qué es y la cuota justa van más apagadas
  (`opacity` 0.8 y 0.85), salvo en los tramos de 30 y 40 (`op: 1` en `RAMPA`, `--op`):
  ahí bajaban a 3.75-4.3:1, por debajo del 4.5 del texto pequeño. Lo encontró axe el 27
  oct con una doble oportunidad de 40 y pico: dependía de los datos del día, así que
  `interfaz.mjs` pasa ahora una casilla de cada tramo. **Si se toca la rampa o esas
  opacidades, volver a mirarlo.**
- Ligas: la Champions va primera, con una insignia de contorno (UCL): es un
  torneo y no gasta un tono. Las ligas llevan insignia con la sigla dentro (ESP,
  ENG, FRA, ALE, ITA, NED, POR, EN2, BRA) y el tono de la liga de fondo; tinta oscura o blanca según el tono, todas
  ≥ 4.8:1. Como la sigla va siempre dentro, las insignias pueden ir mezcladas
  (tabla, próximos, más claros). Los tonos son los 8 de la paleta oscura de
  referencia del skill dataviz, validados por pares vecinos en el orden fijo
  PD, PL, FL1, BL1, SA, DED, PPL, ELC (`ORDEN_LIGAS`): cada vecino se separa al
  menos ΔE 19 en visión normal y 8.7 con daltonismo. La novena, BSA, va en gris
  rayado (`--liga-BSA`): la paleta validada tiene 8 tonos y un noveno inventado
  no pasaría la prueba. Pares que no son vecinos se parecen mucho (LaLiga rojo y
  Bundesliga naranja, ΔE ≈ 7; Bundesliga y Eredivisie ámbar, ΔE ≈ 11): si cambia
  el orden o se añade una liga, hay que volver a validar la paleta. Ningún texto
  va en color de liga.
- Escudos y nombres cortos: `_ficha_base` añade `local_corto`, `local_sigla` y
  `local_escudo` (y los de visita) sacados de la misma respuesta del calendario:
  cero peticiones extra. `_escudo` solo deja pasar URLs https; si una imagen no
  carga, la web pinta un monograma, y sin esos campos abrevia el nombre largo.
- Logo "Casilla": tres casillas 1 X 2 con el favorito encendido, en tres tramos
  de la rampa (#ffd24c, #a18047, #594d39). El mismo SVG va en la cabecera y
  como favicon (data URI del `<link rel="icon">`).
