// RF-27 contra el backend real: extender, reducir, correr y rechazar cambios incompatibles con lo pagado.
const { test, expect } = require('../soporte/fixtures');
const { PaginaInicioSesion } = require('../paginas/PaginaInicioSesion');
const { PaginaListado } = require('../paginas/PaginaListado');
const { PaginaDetalle } = require('../paginas/PaginaDetalle');
const { PaginaPago } = require('../paginas/PaginaPago');
const { PaginaMisReservas } = require('../paginas/PaginaMisReservas');
const { diasDesdeHoy, UNIDADES } = require('../soporte/datos');

// Una noche adicional en temporada baja genera una reserva de pago por $60.000.
test('el huésped extiende antes del ingreso y paga una noche adicional', async ({page}, info) => {
  // Arrange
  const inicio = 48 + info.retry * 5;
  const ingreso = diasDesdeHoy(inicio);
  const listado = new PaginaListado(page);
  const detalle = new PaginaDetalle(page);
  const pago = new PaginaPago(page);
  const reservas = new PaginaMisReservas(page);
  await new PaginaInicioSesion(page).ingresarComo('huesped');
  await listado.abrir({ingreso, egreso: diasDesdeHoy(inicio + 2)});
  await listado.abrirAlojamiento(UNIDADES.cabania.nombre);
  await detalle.reservar();
  await expect(pago.montoPesos).toBeVisible();
  const original = pago.reservaId();
  await pago.pagarSimulado();
  await reservas.abrir();

  // La reserva totalmente paga debe abonar ahora la diferencia; con saldo futuro se acumularía al saldo.
  await reservas.irAPagar(original);
  await pago.pagarSimulado();
  await reservas.abrir();

  // Act
  await reservas.cotizarFechas(original, ingreso, diasDesdeHoy(inicio + 3));
  await reservas.confirmarCambioConPago(original);
  await expect(pago.montoPesos).toContainText('60.000');
  const vinculada = pago.reservaId();
  await pago.pagarSimulado();
  await reservas.abrir();

  // Assert
  expect(vinculada).not.toBe(original);
  await expect(reservas.estado(original)).toHaveText('Confirmada');
  await expect(reservas.tarjeta(vinculada)).toHaveCount(0);
  await reservas.abrirCambio(original);
  await expect(reservas.egresoCambio(original)).toHaveValue(diasDesdeHoy(inicio + 3));
});

// Prepara una reserva propia, con fechas exclusivas de cada caso y seña pagada, sin simular endpoints.
async function reservarLoft(page, inicio, noches, pagoCompleto = false) {
  const listado = new PaginaListado(page);
  const pago = new PaginaPago(page);
  const reservas = new PaginaMisReservas(page);
  await new PaginaInicioSesion(page).ingresarComo('huesped');
  await listado.abrir({ingreso: diasDesdeHoy(inicio), egreso: diasDesdeHoy(inicio + noches)});
  await listado.abrirAlojamiento(UNIDADES.loft.nombre);
  await new PaginaDetalle(page).reservar();
  await expect(pago.montoPesos).toBeVisible();
  const id = pago.reservaId();
  await pago.pagarSimulado();
  await reservas.abrir();
  if (pagoCompleto) {
    await reservas.irAPagar(id);
    await pago.pagarSimulado();
    await reservas.abrir();
  }
  return {reservas, id};
}

// Acortar una noche aplica la política sobre la seña entera (30 % de $68.000 = $20.400) y reduce el saldo.
test('reducir una estadía descuenta del saldo y conserva la retención', async ({page}, info) => {
  // Arrange.
  const inicio = 130 + info.retry * 5;
  const {reservas, id} = await reservarLoft(page, inicio, 4);
  // Act.
  await reservas.cotizarFechas(id, diasDesdeHoy(inicio), diasDesdeHoy(inicio + 3));
  await expect(reservas.resumenCambio(id)).toContainText('Acortás tu estadía: de 4 a 3 noches');
  await expect(reservas.lineaCambio(id, 'saldo_nuevo')).toContainText('207.400'); // $255.000 + $20.400 − $68.000
  await expect(reservas.lineaCambio(id, 'retencion')).toContainText('20.400');
  await reservas.confirmarCambioSinPago(id);
  // Assert.
  await expect(reservas.estadoCambio(id)).toContainText('Cambio aplicado');
  await reservas.actualizarCambio(id).click();
  await expect(reservas.estadoPago(id)).toContainText('Saldo pendiente');
  await reservas.abrirCambio(id);
  await expect(reservas.egresoCambio(id)).toHaveValue(diasDesdeHoy(inicio + 3));
});

// Mover las mismas noches con precio igual aplica directamente, sin crear una reserva de pago.
test('correr una estadía actualiza ingreso y egreso sin pago adicional', async ({page}, info) => {
  // Arrange.
  const inicio = 145 + info.retry * 7;
  const {reservas, id} = await reservarLoft(page, inicio, 3);
  // Act.
  await reservas.cotizarFechas(id, diasDesdeHoy(inicio + 2), diasDesdeHoy(inicio + 5));
  await expect(reservas.lineaCambio(id, 'a_pagar_ahora')).toContainText('0,00');
  await expect(reservas.lineaCambio(id, 'saldo_nuevo')).toContainText('204.000');
  await expect(reservas.resumenCambio(id)).toContainText('No pagás nada ahora');
  await reservas.confirmarCambioSinPago(id);
  // Assert.
  await expect(reservas.estadoCambio(id)).toContainText('Cambio aplicado');
  await reservas.actualizarCambio(id).click();
  await expect(reservas.pagarCambio(id)).toHaveCount(0);
  await reservas.abrirCambio(id);
  await expect(reservas.ingresoCambio(id)).toHaveValue(diasDesdeHoy(inicio + 2));
  await expect(reservas.egresoCambio(id)).toHaveValue(diasDesdeHoy(inicio + 5));
});

// La decisión 81 impide bajar el total por debajo de lo ya pagado; las fechas originales se conservan.
test('rechaza una reducción que requeriría devolver dinero ya pagado', async ({page}, info) => {
  // Arrange.
  const inicio = 165 + info.retry * 5;
  const {reservas, id} = await reservarLoft(page, inicio, 3, true);
  // Act.
  await reservas.cotizarFechas(id, diasDesdeHoy(inicio), diasDesdeHoy(inicio + 2));
  // Assert.
  await expect(reservas.estadoCambio(id)).toContainText('el cambio no puede bajar el total por debajo de lo pagado');
  await expect(reservas.botonConfirmarCambio(id)).toBeHidden();
  await reservas.abrir();
  await reservas.abrirCambio(id);
  await expect(reservas.egresoCambio(id)).toHaveValue(diasDesdeHoy(inicio + 3));
});

// La ayuda del cambio de fechas se abre desde "Modificar fechas" y deja probar fechas con la reserva, sin cambiarla.
test('la ayuda del cambio de fechas cotiza con la reserva del huésped sin modificarla', async ({page}, info) => {
  // Arrange.
  test.setTimeout(60_000); // reserva y paga antes de llegar a la ayuda: con toda la suite, 30 segundos no siempre alcanzan
  const inicio = 180 + info.retry * 5;
  const {reservas, id} = await reservarLoft(page, inicio, 4);
  await reservas.abrirCambio(id);
  await expect(reservas.ayudaCambio(id)).toHaveAttribute('href', '../ayuda/cambio-de-fechas.html');
  // Act.
  await page.goto('/vistas/ayuda/cambio-de-fechas.html');
  await expect(page.locator('#form-simulador')).toBeVisible();
  await page.locator('#reserva-simulador').selectOption(String(id));
  await page.getByLabel('Nuevo egreso').fill(diasDesdeHoy(inicio + 3));
  await page.getByRole('button', {name: 'Consultar', exact: true}).click();
  // Assert: la misma cuenta que en Mis reservas, y la reserva sigue igual.
  const cotizacion = page.getByTestId('cotizacion-simulador');
  await expect(cotizacion).toContainText('Acortás tu estadía: de 4 a 3 noches');
  await expect(cotizacion.locator('[data-campo="retencion"] dd')).toContainText('$');
  await reservas.abrir();
  await reservas.abrirCambio(id);
  await expect(reservas.egresoCambio(id)).toHaveValue(diasDesdeHoy(inicio + 4));
});
