// Pantalla Actividad del backoffice: pide los eventos a GET /backoffice/actividad con los filtros de la URL, los
// dibuja en la tabla y pagina. Cómo se lee cada evento (quién, cuándo, el detalle) está en actividad-modelo.js.
// Todo lo que viene del back se inserta con textContent, nunca con innerHTML.

const formularioActividad = document.getElementById('form-filtros');
const selectorTipo = document.getElementById('filtro-tipo');
const mensajeActividad = document.getElementById('mensaje-listado');
const tablaActividad = document.getElementById('tabla-actividad');
const cuerpoActividad = document.getElementById('cuerpo-actividad');
const paginacionActividad = document.getElementById('paginacion');
const textoPaginacionActividad = document.getElementById('texto-paginacion');
const botonAnteriorActividad = document.getElementById('boton-anterior');
const botonSiguienteActividad = document.getElementById('boton-siguiente');

// Los campos del formulario, por el nombre del filtro en la URL y en el back
const CAMPOS_FILTRO = {
    tipo: selectorTipo,
    reserva_id: document.getElementById('filtro-reserva'),
    usuario_id: document.getElementById('filtro-usuario'),
    desde: document.getElementById('filtro-desde'),
    hasta: document.getElementById('filtro-hasta'),
};

let paginaActividad = 1;
let paginasActividad = 1;
let filtroTipoPendiente = '';   // el tipo de la URL, para elegirlo cuando lleguen las opciones del back

// Pide una página de eventos con los filtros de la URL y la dibuja
async function cargarActividad(pagina) {
    mensajeActividad.hidden = false;
    mensajeActividad.textContent = 'Cargando la actividad…';
    tablaActividad.hidden = true;
    paginacionActividad.hidden = true;

    const parametros = new URLSearchParams({ ...ActividadModelo.filtrosDe(window.location.search), pagina });
    let respuesta;
    let resultado;
    try {
        respuesta = await fetch(URL_BACK + '/backoffice/actividad?' + parametros, { credentials: 'include' });
        resultado = await respuesta.json();
    } catch (error) {//el back no respondió: mensaje de sesion.js
        console.error('No se pudo conectar con el back:', error);
        mensajeActividad.textContent = MENSAJE_SIN_CONEXION;
        return;
    }
    if (respuesta.status === 401) {
        window.location.href = '../sesion/inicio-sesion.html';
        return;
    }
    if (respuesta.status === 403) {
        window.location.href = '../errores/acceso-denegado.html';
        return;
    }
    if (!respuesta.ok) {
        mensajeActividad.textContent = resultado.error;
        return;
    }

    cargarTipos(resultado.tipos);
    paginaActividad = resultado.pagina;
    paginasActividad = Math.max(1, Math.ceil(resultado.total / resultado.por_pagina));
    if (resultado.eventos.length === 0) {
        mensajeActividad.textContent = 'No hay actividad con esos filtros';
        return;
    }
    dibujarEventos(resultado.eventos);
    mensajeActividad.hidden = true;
    tablaActividad.hidden = false;
    textoPaginacionActividad.textContent = `Página ${paginaActividad} de ${paginasActividad} · ${resultado.total} eventos`;
    botonAnteriorActividad.disabled = paginaActividad <= 1;
    botonSiguienteActividad.disabled = paginaActividad >= paginasActividad;
    paginacionActividad.hidden = false;
}

// Llena el selector "Qué pasó" con los tipos que manda el back (una sola vez)
function cargarTipos(tipos) {
    if (selectorTipo.options.length > 1) return;
    for (const { tipo, titulo } of tipos) {
        selectorTipo.add(new Option(titulo, tipo));
    }
    selectorTipo.value = filtroTipoPendiente;
}

// Una fila por evento
function dibujarEventos(eventos) {
    cuerpoActividad.replaceChildren();
    for (const evento of eventos) {
        const fila = document.createElement('tr');
        fila.dataset.testid = 'fila-evento';

        celdaTexto(fila, ActividadModelo.momento(evento.creado_en));

        // Qué pasó: el título y, abajo, el detalle en palabras
        const que = document.createElement('td');
        const titulo = document.createElement('strong');
        titulo.textContent = evento.titulo;
        que.appendChild(titulo);
        const frases = ActividadModelo.detalle(evento);
        if (frases.length > 0) {
            const detalle = document.createElement('span');
            detalle.className = 'detalle-evento';
            detalle.textContent = frases.join(' · ');
            que.appendChild(detalle);
        }
        fila.appendChild(que);

        celdaTexto(fila, ActividadModelo.quien(evento));

        // El usuario afectado: enlaza a su cuenta
        const usuario = document.createElement('td');
        if (evento.usuario) {
            usuario.appendChild(enlace(`../backoffice/usuario.html?id=${evento.usuario.id}`, evento.usuario.nombre));
        } else {
            usuario.textContent = '—';
        }
        fila.appendChild(usuario);

        // La reserva: enlaza a su historia (esta misma pantalla, filtrada por esa reserva)
        const reserva = document.createElement('td');
        if (evento.reserva_id !== null) {
            const vinculo = enlace(`actividad.html?reserva_id=${evento.reserva_id}`, `N° ${evento.reserva_id}`);
            vinculo.setAttribute('aria-label', `Ver la historia de la reserva ${evento.reserva_id}`);
            reserva.appendChild(vinculo);
        } else {
            reserva.textContent = '—';
        }
        fila.appendChild(reserva);

        celdaTexto(fila, evento.unidad ? evento.unidad.nombre : '—');
        cuerpoActividad.appendChild(fila);
    }
}

// Agrega una celda con ese texto
function celdaTexto(fila, texto) {
    const celda = document.createElement('td');
    celda.textContent = texto;
    fila.appendChild(celda);
}

// Un enlace con ese texto
function enlace(url, texto) {
    const a = document.createElement('a');
    a.href = url;
    a.textContent = texto;
    return a;
}

// Pone en el formulario los filtros de la URL
function filtrosAlFormulario() {
    const filtros = ActividadModelo.filtrosDe(window.location.search);
    for (const [clave, campo] of Object.entries(CAMPOS_FILTRO)) {
        campo.value = filtros[clave] ?? '';
    }
    filtroTipoPendiente = filtros.tipo ?? '';
}

// Lleva los filtros del formulario a la URL (sin recargar) y busca desde la página 1
function aplicarFiltros() {
    const parametros = new URLSearchParams();
    for (const [clave, campo] of Object.entries(CAMPOS_FILTRO)) {
        if (campo.value.trim() !== '') parametros.set(clave, campo.value.trim());
    }
    filtroTipoPendiente = selectorTipo.value;
    const busqueda = parametros.toString();
    history.pushState(null, '', busqueda === '' ? window.location.pathname : `?${busqueda}`);
    cargarActividad(1);
}

formularioActividad.addEventListener('submit', (evento) => {
    evento.preventDefault();
    aplicarFiltros();
});
document.getElementById('boton-limpiar').addEventListener('click', () => {
    formularioActividad.reset();
    aplicarFiltros();
});
botonAnteriorActividad.addEventListener('click', () => cargarActividad(paginaActividad - 1));
botonSiguienteActividad.addEventListener('click', () => cargarActividad(paginaActividad + 1));
// "Atrás" del navegador: vuelve a los filtros anteriores
window.addEventListener('popstate', () => {
    filtrosAlFormulario();
    cargarActividad(1);
});

filtrosAlFormulario();
cargarActividad(1);
