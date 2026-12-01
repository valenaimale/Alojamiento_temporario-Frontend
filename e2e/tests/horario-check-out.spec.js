// El horario de check-out de la unidad: el propietario lo carga y el huésped lo ve donde organiza el viaje
// (el detalle del alojamiento antes de reservar, y su reserva después).
//
// Necesita el back que agrega unidades.hora_check_out. Mientras ese PR no esté mergeado, el back de main no manda
// el campo y los tests se saltean solos: en cuanto entre, corren sin tocar nada acá.
const { test, expect } = require('../soporte/fixtures');
const { PaginaInicioSesion } = require('../paginas/PaginaInicioSesion');
const { PaginaDatosUnidad } = require('../paginas/PaginaDatosUnidad');
const { PaginaMisReservas } = require('../paginas/PaginaMisReservas');
const { URL_BACK } = require('../soporte/entorno');
const { UNIDADES } = require('../soporte/datos');

const HORA_DE_SALIDA = '11:00';

// La Cabaña del Mar de la propietaria logueada, como se la da el back
async function cabaniaDe(page) {
  const respuesta = await page.request.get(`${URL_BACK}/unidades/mias`);
  expect(respuesta.ok(), 'el back tiene que responder las unidades de la propietaria').toBe(true);
  const unidad = (await respuesta.json()).unidades.find((u) => u.nombre === UNIDADES.cabania.nombre);
  expect(unidad, 'los datos de ejemplo tienen que traer la Cabaña del Mar').toBeTruthy();
  return unidad;
}

// Los datos editables de la unidad, para saber si este back ya tiene el horario de salida
async function datosDe(page, unidadId) {
  const respuesta = await page.request.get(`${URL_BACK}/unidades/datos?id=${unidadId}`);
  expect(respuesta.ok(), 'el back tiene que responder los datos de la unidad').toBe(true);
  return (await respuesta.json()).unidad;
}

test('la propietaria carga el horario de salida y queda guardado, sin tocar el de entrada', async ({ page }) => {
  // Arrange
  await new PaginaInicioSesion(page).ingresarComo('propietaria');
  const unidad = await cabaniaDe(page);
  const antes = await datosDe(page, unidad.id);
  test.skip(antes.hora_check_out === undefined, 'este back todavía no tiene el horario de check-out');
  const datos = new PaginaDatosUnidad(page);
  await datos.abrir(unidad.id);
  const horaDeEntrada = await datos.horaCheckIn.inputValue();

  // Act
  await datos.guardarHoraDeSalida(HORA_DE_SALIDA);

  // Assert: se guardó y al volver a abrir la pantalla sigue ahí
  await expect(datos.guardado).toBeVisible();
  await datos.abrir(unidad.id);
  await expect(datos.horaCheckOut).toHaveValue(HORA_DE_SALIDA);
  await expect(datos.horaCheckIn).toHaveValue(horaDeEntrada);//cambiar uno no pisa el otro
});

test('el huésped ve los dos horarios en el detalle, antes de reservar', async ({ page }) => {
  // Arrange: los horarios que manda el back para esa unidad
  await new PaginaInicioSesion(page).ingresarComo('propietaria');
  const unidad = await cabaniaDe(page);
  const respuesta = await page.request.get(`${URL_BACK}/alojamiento?id=${unidad.id}`);
  expect(respuesta.ok(), 'el back tiene que responder el detalle del alojamiento').toBe(true);
  const alojamiento = (await respuesta.json()).alojamiento;
  test.skip(alojamiento.hora_check_out === undefined, 'este back todavía no manda los horarios en el detalle');

  // Act: el detalle es público: se mira sin sesión, como lo vería cualquiera
  await page.context().clearCookies();
  await page.goto(`/vistas/alojamientos/detalle.html?id=${unidad.id}`);

  // Assert
  const horarios = page.locator('#horarios');
  await expect(horarios).toBeVisible();
  await expect(horarios).toContainText(`desde las ${alojamiento.hora_check_in}`);
  await expect(horarios).toContainText(`a las ${alojamiento.hora_check_out}`);
  await expect(horarios).toContainText('horarios de Argentina');
});

test('el huésped ve en su reserva desde qué hora entra y hasta cuándo se queda', async ({ page }) => {
  // Arrange
  await new PaginaInicioSesion(page).ingresarComo('otraHuesped');
  const respuesta = await page.request.get(`${URL_BACK}/reservas/mias`);
  expect(respuesta.ok(), 'el back tiene que responder las reservas del huésped').toBe(true);
  // Una reserva que Mis reservas muestre en "Próximas" (la pestaña que abre por defecto): activa, que todavía no
  // terminó y que no sea una extensión (esas se dibujan dentro de la tarjeta de la original). No sirve tomar la
  // primera de la lista: el back las ordena por ingreso, de la más lejana a la más cercana, y la primera de Lucía
  // es una cancelada, que va al Historial.
  const hoy = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Argentina/Buenos_Aires' }).format(new Date());
  const reserva = (await respuesta.json()).reservas.find((r) =>
    !r.extiende_reserva_id && ['pendiente', 'pendiente_pago', 'confirmada'].includes(r.estado) && r.egreso >= hoy);
  expect(reserva, 'los datos de ejemplo tienen que traer una reserva próxima de esta huésped').toBeTruthy();
  test.skip(reserva.alojamiento.hora_check_out === undefined, 'este back todavía no manda los horarios en las reservas');

  // Act
  const misReservas = new PaginaMisReservas(page);
  await misReservas.abrir();

  // Assert: la tarjeta muestra los horarios de esa unidad, como los mandó el back
  const tarjeta = misReservas.tarjeta(reserva.id);
  await expect(tarjeta).toBeVisible();
  await expect(tarjeta).toContainText(
    `Entrada desde las ${reserva.alojamiento.hora_check_in} · Salida hasta las ${reserva.alojamiento.hora_check_out}`,
  );
});
