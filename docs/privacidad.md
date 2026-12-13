# Privacidad (oct 2026)

Parte del contexto de `pronosticos-bot`; el índice está en `CLAUDE.md`.

`/privacidad` (`public/privacidad.html`): la política de privacidad, según la Ley 29733 del
Perú. Una página estática con el estilo de la web, sin JavaScript (la sirven los archivos
estáticos con las cabeceras de `public/_headers`; en Flask, su ruta). La enlazan la barra de
estado, el pie del tablero de Ligas (en el móvil, la pestaña Ligas), la ventana de la cuenta
y las tarjetas de los avisos y del calendario ("Qué se guarda").

- **Dice:** qué se guarda sin cuenta (las claves de `localStorage` y las visitas sumadas,
  sin IP), con cuenta, con los avisos y con el calendario; cuánto dura cada cosa (sesiones y
  avisos, 180 días sin uso; calendarios, 120; las copias de D1, 7 días; los registros de
  Cloudflare, 3); quién más interviene (Cloudflare, Turnstile, Google Fonts,
  football-data.org, football-data.co.uk desde el 5 nov 2026, que no ve nada de quien usa la
  web: los CSV los pide el servidor, y los servicios de avisos de los navegadores) y qué ve
  cada uno; que
  los datos salen del Perú (Cloudflare, EE. UU.); y cómo ejercer los derechos ARCO desde la
  web: descargar los datos, cambiar el correo, borrar la cuenta, quitar los avisos y el
  calendario. Las cuentas no son para menores de 14 años.
- **Sin contacto:** el dueño del proyecto eligió no poner ni nombre ni correo (oct 2026);
  la página dice que todo se hace desde la web y que se puede reclamar ante la Autoridad
  Nacional de Protección de Datos Personales. Ver "Pendiente" en `docs/pendiente.md`.
- **Si cambia lo que se guarda** (`cuentas.js`, `avisos.js`, `calendario.js`, `visitas.js`
  o las claves de `localStorage` de `app.js`), cambiar la página y su fecha.
