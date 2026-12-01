// Alta de una unidad (vistas/unidades/alta-unidad.html).
// Llena la lista de localidades y manda el formulario a POST /unidades/crear.
// El navegador valida con los atributos del HTML (los mismos límites que el back), pero si el back
// rechaza algo, se muestra su mensaje. Al crearla, va a la página central de la unidad nueva.
// La página la protege proteger-pagina.js (solo propietarios).

const formAlta = document.getElementById('form-alta');
const mensajeError = document.getElementById('mensaje-error');
const mensajeProgreso = document.getElementById('mensaje-progreso');
const botonAlta = formAlta.querySelector('button[type="submit"]');

// Un campo de hora del formulario, con su ayuda abajo
function campoDeHora(id, nombre, titulo, valor, textoAyuda) {
    const grupo = document.createElement('div');
    const etiqueta = document.createElement('label');
    etiqueta.htmlFor = id;
    etiqueta.textContent = titulo;
    const horario = document.createElement('input');
    horario.type = 'time';
    horario.id = id;
    horario.name = nombre;
    horario.value = valor;
    horario.step = '60';
    horario.required = true;
    horario.setAttribute('aria-describedby', `ayuda-${id}`);
    etiqueta.append(horario);
    const ayuda = document.createElement('p');
    ayuda.id = `ayuda-${id}`;
    ayuda.className = 'ayuda';
    ayuda.textContent = textoAyuda;
    grupo.append(etiqueta, ayuda);
    return grupo;
}

// Agrega los horarios de check-in y de check-out sin duplicarlos al reintentar la carga.
function prepararHorarioCheckIn() {
    if (formAlta.elements.hora_check_in) return;
    formAlta.querySelector('.grupo-alta').append(
        campoDeHora('hora-check-in', 'hora_check_in', 'Horario de check-in', '14:00',
            'Hora de Argentina. Hay 24 horas desde este horario para registrar el ingreso del huésped.'),
        campoDeHora('hora-check-out', 'hora_check_out', 'Horario de check-out', '10:00',
            'Hora de Argentina. Hasta qué hora puede quedarse el huésped el día de la salida. Puede ser anterior al de check-in.'),
    );
}

// Llena el <select> de localidades. Si el back no responde, avisa y deja el formulario sin poder enviarse.
async function prepararFormulario() {
    prepararHorarioCheckIn();
    prepararMapaPropietario(formAlta);
    try {
        await cargarLocalidades(document.getElementById('localidad'));
    } catch (error) {
        console.error('No se pudo conectar con el back:', error);
        mensajeError.textContent = MENSAJE_SIN_CONEXION;
        botonAlta.disabled = true;
    }
}

// Manda los datos al back. Mientras espera, deshabilita el botón para que no se cree la unidad dos veces.
formAlta.addEventListener('submit', async (evento) => {
    evento.preventDefault();   // frena el envío clásico del form: lo manejamos nosotros
    mensajeError.textContent = '';   // borra el error del intento anterior
    const datos = Object.fromEntries(new FormData(formAlta));   // {nombre, localidad_id, direccion, capacidad, caracteristicas, deposito_garantia}

    botonAlta.disabled = true;
    mensajeProgreso.textContent = 'Dando de alta la unidad...';
    let respuesta;
    let resultado;
    try {
        ({ respuesta, resultado } = await pedirAlBack('/unidades/crear', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(datos),
        }));
    } catch (error) {
        console.error('No se pudo conectar con el back:', error);
        resultado = { error: MENSAJE_SIN_CONEXION };
    }

    if (respuesta?.ok) {
        // a la página central de la unidad nueva, para seguir con las fotos, los precios y las condiciones
        window.location.href = `configurar-unidad.html?id=${resultado.id}`;
        return;
    }
    mensajeProgreso.textContent = '';
    mensajeError.textContent = resultado.error;
    botonAlta.disabled = false;
});

prepararFormulario();
