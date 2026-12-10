// La campanita: las notificaciones del usuario logueado, en el encabezado de todas las páginas con menú.
// La carga menu.js cuando arma el menú (hay sesión) y llama a iniciarCampanita().
// - El globito muestra cuántas hay sin leer: se pregunta a GET /notificaciones/sin-leer al entrar y cada minuto,
//   solo con la pestaña visible (el back es PHP sin un proceso escuchando: preguntar cada minuto alcanza).
// - Al abrir el panel se piden las últimas (GET /notificaciones); al tocar una se marca leída y lleva a su pantalla.
// Todo lo que viene del back se inserta con textContent, nunca con innerHTML.

const CADA_CUANTO_MS = 60_000;

// "hace 5 min", "hace 3 h", "ayer" o la fecha, para un momento en UTC ("2026-12-10T15:04:05Z")
function haceCuanto(iso, ahora = new Date()) {
  const minutos = Math.floor((ahora - new Date(iso)) / 60_000);
  if (minutos < 1) return 'recién';
  if (minutos < 60) return `hace ${minutos} min`;
  const horas = Math.floor(minutos / 60);
  if (horas < 24) return `hace ${horas} h`;
  if (horas < 48) return 'ayer';
  return new Intl.DateTimeFormat('es-AR', { timeZone: 'America/Argentina/Buenos_Aires', day: '2-digit', month: '2-digit', year: 'numeric' })
    .format(new Date(iso));
}

// El número del globito: hasta 9, después "9+"; vacío si no hay ninguna
function textoDelGlobito(sinLeer) {
  if (sinLeer <= 0) return '';
  return sinLeer > 9 ? '9+' : String(sinLeer);
}

// El nombre accesible del botón: "Notificaciones, 3 sin leer"
function nombreDelBoton(sinLeer) {
  if (sinLeer <= 0) return 'Notificaciones';
  return `Notificaciones, ${sinLeer} sin leer`;
}

// Arma la campanita en el encabezado y empieza a preguntar cada minuto. Si ya está, no hace nada.
function iniciarCampanita() {
  if (document.getElementById('campanita')) return;
  const encabezado = document.querySelector('.site-header');
  if (!encabezado) return;

  const contenedor = document.createElement('div');
  contenedor.className = 'campanita';
  contenedor.id = 'campanita';
  contenedor.innerHTML = `
    <button type="button" class="boton-campanita" aria-expanded="false" aria-controls="panel-notificaciones" data-testid="campanita">
      <svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M6 16V11a6 6 0 1 1 12 0v5l1.5 2h-15L6 16Z" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/><path d="M10 20a2 2 0 0 0 4 0" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>
      <span class="globito" data-testid="campanita-globito" hidden></span>
    </button>
    <section class="panel-notificaciones" id="panel-notificaciones" aria-label="Notificaciones" hidden>
      <div class="cabecera-notificaciones">
        <h2>Notificaciones</h2>
        <button type="button" class="enlace-boton" data-accion="leer-todas" hidden>Marcar todas como leídas</button>
      </div>
      <p class="estado-notificaciones" role="status"></p>
      <ul class="lista-notificaciones" data-testid="lista-notificaciones"></ul>
    </section>`;
  // va antes de "Mi perfil" (o de "Cerrar sesión"); si la página no tiene ninguno, al final del encabezado
  const referencia = encabezado.querySelector('.enlace-perfil, #boton-cerrar-sesion');
  encabezado.insertBefore(contenedor, referencia);

  const boton = contenedor.querySelector('.boton-campanita');
  const globito = contenedor.querySelector('.globito');
  const panel = contenedor.querySelector('.panel-notificaciones');
  const lista = contenedor.querySelector('.lista-notificaciones');
  const estado = contenedor.querySelector('.estado-notificaciones');
  const leerTodas = contenedor.querySelector('[data-accion="leer-todas"]');

  // Muestra el número sin leer en el globito y en el nombre del botón
  function mostrarSinLeer(sinLeer) {
    globito.textContent = textoDelGlobito(sinLeer);
    globito.hidden = sinLeer <= 0;
    boton.setAttribute('aria-label', nombreDelBoton(sinLeer));
    leerTodas.hidden = sinLeer <= 0;
  }

  // Le pide al back cuántas hay sin leer (si falla, se deja como estaba: se reintenta en un minuto)
  async function actualizarGlobito() {
    try {
      const respuesta = await fetch(URL_BACK + '/notificaciones/sin-leer', { credentials: 'include' });
      if (respuesta.ok) mostrarSinLeer((await respuesta.json()).sin_leer);
    } catch (error) {
      console.error('No se pudo actualizar la campanita:', error);
    }
  }

  // Pide las últimas y las dibuja en el panel
  async function cargarLista() {
    estado.textContent = 'Cargando…';
    estado.hidden = false;
    lista.replaceChildren();
    let resultado;
    try {
      const respuesta = await fetch(URL_BACK + '/notificaciones', { credentials: 'include' });
      if (!respuesta.ok) throw new Error(`HTTP ${respuesta.status}`);
      resultado = await respuesta.json();
    } catch (error) {
      console.error('No se pudieron traer las notificaciones:', error);
      estado.textContent = 'No pudimos traer tus notificaciones. Probá de nuevo en un rato.';
      return;
    }
    mostrarSinLeer(resultado.sin_leer);
    if (resultado.notificaciones.length === 0) {
      estado.textContent = 'No tenés notificaciones.';
      return;
    }
    estado.hidden = true;
    for (const notificacion of resultado.notificaciones) {
      lista.appendChild(itemDe(notificacion));
    }
  }

  // Un aviso de la lista: enlace a su pantalla, con el título, el mensaje y hace cuánto
  function itemDe(notificacion) {
    const item = document.createElement('li');
    item.className = notificacion.leida ? 'notificacion' : 'notificacion sin-leer';
    item.dataset.testid = 'notificacion';
    const enlace = document.createElement('a');
    enlace.href = notificacion.enlace ? `../${notificacion.enlace}` : '#';
    const titulo = document.createElement('strong');
    titulo.textContent = notificacion.titulo;
    const mensaje = document.createElement('span');
    mensaje.textContent = notificacion.mensaje;
    const cuando = document.createElement('time');
    cuando.dateTime = notificacion.creada_en;
    cuando.textContent = haceCuanto(notificacion.creada_en);
    enlace.append(titulo, mensaje, cuando);
    if (!notificacion.leida) {
      const marca = document.createElement('span');
      marca.className = 'visualmente-oculto';
      marca.textContent = ' (sin leer)';
      enlace.appendChild(marca);
    }
    // al tocarla se marca leída; keepalive deja terminar el pedido aunque la página cambie
    enlace.addEventListener('click', () => {
      if (notificacion.leida) return;
      fetch(URL_BACK + '/notificaciones/leer', {
        method: 'POST', credentials: 'include', keepalive: true,
        headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: notificacion.id }),
      }).catch((error) => console.error('No se pudo marcar la notificación:', error));
    });
    item.appendChild(enlace);
    return item;
  }

  // Abre o cierra el panel
  function abrir(abierto) {
    panel.hidden = !abierto;
    boton.setAttribute('aria-expanded', String(abierto));
    if (abierto) cargarLista();
  }

  boton.addEventListener('click', () => abrir(panel.hidden));
  leerTodas.addEventListener('click', async () => {
    try {
      const respuesta = await fetch(URL_BACK + '/notificaciones/leer', {
        method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json' }, body: '{}',
      });
      if (respuesta.ok) {
        mostrarSinLeer((await respuesta.json()).sin_leer);
        lista.querySelectorAll('.sin-leer').forEach((item) => item.classList.remove('sin-leer'));
        lista.querySelectorAll('.visualmente-oculto').forEach((marca) => marca.remove());
      }
    } catch (error) {
      console.error('No se pudieron marcar las notificaciones:', error);
    }
  });
  // Escape o un clic afuera lo cierran (con Escape, el foco vuelve a la campanita)
  document.addEventListener('keydown', (evento) => {
    if (evento.key === 'Escape' && !panel.hidden) {
      abrir(false);
      boton.focus();
    }
  });
  document.addEventListener('click', (evento) => {
    if (!panel.hidden && !contenedor.contains(evento.target)) abrir(false);
  });

  // al entrar, cada minuto con la pestaña visible, y al volver a la pestaña
  actualizarGlobito();
  setInterval(() => {
    if (document.visibilityState === 'visible') actualizarGlobito();
  }, CADA_CUANTO_MS);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') actualizarGlobito();
  });
}

if (typeof module !== 'undefined') module.exports = { haceCuanto, textoDelGlobito, nombreDelBoton };
