// La ayuda del cambio de fechas (vistas/ayuda/cambio-de-fechas.html). La página es pública: arma el encabezado con o
// sin sesión. Con sesión, el huésped puede probar fechas con sus reservas reales ("Probalo con tu reserva"): se pide
// la cotización al back (GET /reservas/cambio-fechas, que no guarda nada) y se muestra con la misma explicación que
// en Mis reservas (cambiar-fechas.js). Para confirmar un cambio hay que ir a Mis reservas.

const formSimulador = document.getElementById('form-simulador');
const avisoSimulador = document.getElementById('aviso-simulador');
const estadoSimulador = document.getElementById('estado-simulador');
const detalleSimulador = document.getElementById('cotizacion-simulador');
const selectorReserva = document.getElementById('reserva-simulador');
let reservasDelUsuario = [];   // todas las de GET /reservas/mias (en una grupal hacen falta las demás unidades)

// La reserva elegida en el selector
function reservaElegida() {
  return reservasDelUsuario.find(reserva => String(reserva.id) === selectorReserva.value);
}

// Pone en las fechas las de la reserva elegida y borra la cotización anterior
function prepararFechas() {
  const reserva = reservaElegida();
  formSimulador.elements.ingreso.value = reserva?.ingreso ?? '';
  formSimulador.elements.egreso.value = reserva?.egreso ?? '';
  limpiarCotizacion();
}

// Esconde la cotización: deja de valer en cuanto cambia la reserva o una fecha
function limpiarCotizacion() {
  estadoSimulador.textContent = '';
  detalleSimulador.hidden = true;
}

// El texto de cada reserva en el selector: "Cabaña del Mar · del 05/12/2026 al 10/12/2026"
function textoDeLaReserva(reserva) {
  return `${reserva.alojamiento?.nombre ?? `Reserva ${reserva.id}`} · del ${formatearFecha(reserva.ingreso)} al ${formatearFecha(reserva.egreso)}` +
    (reserva.grupo ? ' · reserva grupal' : '');
}

// Arma el simulador con las reservas a las que se les pueden cambiar las fechas, o explica por qué no hay
async function prepararSimulador(usuario) {
  if (usuario === null) {
    avisoSimulador.textContent = 'Iniciá sesión para probar fechas con tus reservas.';
    return;
  }
  let respuesta;
  let resultado;
  try {
    ({ respuesta, resultado } = await pedirAlBack('/reservas/mias'));
  } catch (error) {
    console.error('No se pudo conectar con el back:', error);
    avisoSimulador.textContent = MENSAJE_SIN_CONEXION;
    return;
  }
  if (!respuesta.ok) {
    avisoSimulador.textContent = resultado?.error ?? 'No pudimos traer tus reservas.';
    return;
  }
  reservasDelUsuario = Array.isArray(resultado.reservas) ? resultado.reservas : [];
  const cambiables = reservasDelUsuario.filter(reserva => reserva.puede_cambiar_fechas === true);
  if (cambiables.length === 0) {
    avisoSimulador.textContent = 'Por ahora no tenés reservas a las que se les puedan cambiar las fechas: tienen que estar confirmadas (con la seña pagada), antes del día del ingreso y sin otro cambio esperando el pago.';
    return;
  }
  for (const reserva of cambiables) {
    const opcion = document.createElement('option');
    opcion.value = String(reserva.id);
    opcion.textContent = textoDeLaReserva(reserva);
    selectorReserva.append(opcion);
  }
  prepararFechas();
  formSimulador.hidden = false;
}

// Consulta la cotización de las fechas elegidas y la muestra
async function consultar(evento) {
  evento.preventDefault();
  limpiarCotizacion();
  const reserva = reservaElegida();
  const { ingreso, egreso } = formSimulador.elements;
  if (!reserva) return;
  if (ingreso.value >= egreso.value) {
    estadoSimulador.textContent = 'El egreso tiene que ser posterior al ingreso.';
    return;
  }
  if (ingreso.value === reserva.ingreso && egreso.value === reserva.egreso) {
    estadoSimulador.textContent = 'Esas son las fechas que ya tenés: elegí otras.';
    return;
  }
  const pedido = { reserva_id: reserva.id, ingreso: ingreso.value, egreso: egreso.value };
  const boton = formSimulador.querySelector('button[type=submit]');
  boton.disabled = true;
  estadoSimulador.textContent = 'Consultando…';
  try {
    const { datos } = await pedirCambioFechas('cotizar', pedido);
    const vista = validarVistaCambio(datos, pedido);
    dibujarCotizacionCambio(detalleSimulador, explicacionCambio(vista, reserva, reservasDelUsuario));
    estadoSimulador.textContent = 'Así quedaría tu reserva. Para hacer el cambio, entrá a Mis reservas → Modificar fechas.';
  } catch (error) {
    estadoSimulador.textContent = error.message;
  } finally {
    boton.disabled = false;
  }
}

selectorReserva.addEventListener('change', prepararFechas);
formSimulador.addEventListener('input', evento => {
  if (evento.target !== selectorReserva) limpiarCotizacion();
});
formSimulador.addEventListener('submit', consultar);
armarEncabezadoPublico().then(prepararSimulador); // unidades-comun.js: devuelve el usuario, o null sin sesión
