// Prueba de interfaz con respuestas simuladas del contrato implementado para RF-27.
const { test, expect } = require('../soporte/fixtures');
const { PaginaInicioSesion } = require('../paginas/PaginaInicioSesion');
const { PaginaMisReservas } = require('../paginas/PaginaMisReservas');
const { PaginaPago } = require('../paginas/PaginaPago');
const { URL_BACK } = require('../soporte/entorno');
const { diasDesdeHoy } = require('../soporte/datos');

// Prepara una estadía de seis noches para probar las variantes del contrato publicado.
// El inicio de sesión y la lectura de reservas pasan por el back de prueba.
async function prepararCambio(page, importes, alConfirmar, grupo = null, opciones = {}) {
  const reservas = new PaginaMisReservas(page);
  await new PaginaInicioSesion(page).ingresarComo('otraHuesped');
  let id;
  await page.route('**/reservas/mias', async ruta => {
    const respuesta = await ruta.fetch({url: URL_BACK + '/reservas/mias'});
    const datos = await respuesta.json();
    const reserva = datos.reservas.find(r => r.estado === 'confirmada');
    id = reserva.id;
    Object.assign(reserva, {
      puede_cambiar_fechas: true, ingreso: diasDesdeHoy(10), egreso: diasDesdeHoy(16), noches: 6, ...opciones,
    });
    if (grupo) {
      reserva.grupo = grupo;
      datos.reservas.push({...reserva, id: 849, cambio_pendiente: null, alojamiento: {...reserva.alojamiento, nombre: 'Segunda unidad'}});
    }
    await ruta.fulfill({response: respuesta, json: datos});
  });
  let consultas = 0;
  await page.route('**/reservas/cambio-fechas*', ruta => {
    if (ruta.request().method() === 'POST') return alConfirmar(ruta);
    consultas++;
    const pedido = Object.fromEntries(new URL(ruta.request().url()).searchParams);
    const montos = typeof importes === 'function' ? importes(consultas) : importes;
    // con la forma de GET /reservas/cambio-fechas (docs/api/cambio-de-fechas.md del back)
    return ruta.fulfill({ json: {
      reserva_id: Number(pedido.reserva_id), tipo: 'correr',
      anterior: { ingreso: diasDesdeHoy(10), egreso: diasDesdeHoy(16), noches: 6, importe_total: '360000.00', fecha_cobro: diasDesdeHoy(5) },
      nuevo: { ingreso: pedido.ingreso, egreso: pedido.egreso, noches: 4, importe_total: '300000.00', porcentaje_descuento: null, fecha_cobro: diasDesdeHoy(8) },
      diferencia: '-60000.00', pagado: '72000.00',
      saldo_nuevo: '0.00', se_paga_ahora: Number(montos.a_pagar_ahora) > 0, ...montos,
    } });
  });
  await reservas.abrir();
  await expect(reservas.tarjetas.first()).toBeVisible();
  return {reservas, id};
}

// La reducción muestra retención y saldo antes de enviar la cotización aceptada; no genera devolución (#81).
test('al reducir noches se revisa la retención antes de confirmar', async ({page}) => {
  // Arrange
  let confirmacion;
  const {reservas, id} = await prepararCambio(page, {tipo: 'reducir', a_pagar_ahora: 0, retencion: 8000, devolucion: 0, saldo_nuevo: 12000}, ruta => {
    confirmacion = ruta.request().postDataJSON();
    return ruta.fulfill({json: {cambio: {estado: 'aplicado'}, devolucion: null}});
  });

  // Act
  await reservas.cotizarFechas(id, diasDesdeHoy(10), diasDesdeHoy(14));
  await expect(reservas.lineaCambio(id, 'saldo_nuevo')).toContainText('12.000');
  await expect(reservas.lineaCambio(id, 'retencion')).toContainText('8.000');
  await reservas.confirmarCambioSinPago(id);

  // Assert
  await expect(reservas.estadoCambio(id)).toContainText('Las nuevas fechas ya están confirmadas');
  await expect.poll(() => confirmacion).toEqual({reserva_id: id, ingreso: diasDesdeHoy(10), egreso: diasDesdeHoy(14)});
});

// Un traslado con diferencia positiva abre el pago de la reserva vinculada.
test('al mover una unidad del grupo la diferencia se paga en su reserva vinculada', async ({page}) => {
  // Arrange
  const grupo = {id: 300, titulo: 'Complejo de prueba'};
  let pedido, confirmacionPago;
  const vence = new Date(Date.now() + 600000).toISOString();
  const opciones = {};
  const {reservas, id} = await prepararCambio(page, {a_pagar_ahora: 35000, retencion: 0, devolucion: 0}, ruta => {
    pedido = ruta.request().postDataJSON();
    opciones.cambio_pendiente = {id: 90, ingreso: pedido.ingreso, egreso: pedido.egreso, reserva_pago_id: 850, a_pagar: '35000.00', vence_en: vence};
    opciones.puede_cambiar_fechas = false;
    return ruta.fulfill({status: 201, json: {cambio: {estado: 'pendiente_pago'}, reserva_pago: {id: 850}}});
  }, grupo, opciones);
  await expect(reservas.controlesCambioDelGrupo(grupo.id)).toHaveCount(2);
  // La pantalla de pago real recibe la reserva vinculada dentro de cambio_pendiente.
  await page.route('**/pagos/sena?reserva_id=850', ruta => ruta.fulfill({json: {
    reserva_id: 850, tipo: 'sena', monto_pesos: '35000.00', monto_wei: '350000000000000',
    pesos_por_eth: '100000000', red: 31337, vence_en: vence,
    pago: {contrato: null, funcion: 'pagarSena', simulado: true},
  }}));
  await page.route('**/pagos/confirmar', ruta => {
    confirmacionPago = ruta.request().postDataJSON();
    return ruta.fulfill({json: {ok: 'Pago del cambio registrado'}});
  });

  // Act
  await reservas.cotizarFechas(id, diasDesdeHoy(15), diasDesdeHoy(21));
  await expect(reservas.lineaCambio(id, 'a_pagar_ahora')).toContainText('35.000');
  await expect(reservas.resumenCambio(id)).toContainText('reserva grupal');
  await reservas.confirmarCambioConPago(id);

  // Assert
  await expect.poll(() => pedido).toEqual({reserva_id: id, ingreso: diasDesdeHoy(15), egreso: diasDesdeHoy(21)});
  await expect(page).toHaveURL(/pagar\.html\?tipo=sena&reserva_id=850$/);
  const pago = new PaginaPago(page);
  await expect(pago.montoPesos).toContainText('35.000');
  await expect(pago.numeroReserva).toContainText(`Cambio de fechas · Reserva ${id}`);
  await pago.pagarSimulado();
  expect(confirmacionPago.reserva_id).toBe('850');
  expect(confirmacionPago.tipo).toBe('sena');
  await expect(pago.estado).toContainText('Pago del cambio registrado');
});

// Una cotización vieja no autoriza importes nuevos sin otra confirmación.
test('si cambia la cotización exige revisión antes de enviar el cambio', async ({page}) => {
  // Arrange.
  let enviados = 0;
  const {reservas, id} = await prepararCambio(page, consulta => ({
    a_pagar_ahora: 0, retencion: consulta === 1 ? 8000 : 9000, devolucion: 0,
  }), ruta => {
    enviados++;
    return ruta.fulfill({json: {cambio: {estado: 'aplicado'}}});
  });
  // Act.
  await reservas.cotizarFechas(id, diasDesdeHoy(10), diasDesdeHoy(14));
  await reservas.confirmarCambioSinPago(id);
  // Assert.
  await expect(reservas.estadoCambio(id)).toContainText('La cotización cambió');
  expect(enviados).toBe(0);
  await reservas.confirmarCambioSinPago(id);
  await expect(reservas.estadoCambio(id)).toContainText('Cambio aplicado');
  expect(enviados).toBe(1);
});

// Si la conexión se pierde después del POST, no se repite una operación económica.
test('una respuesta perdida bloquea el reenvío y ofrece consultar Mis reservas', async ({page}) => {
  // Arrange.
  let enviados = 0;
  const {reservas, id} = await prepararCambio(page, {a_pagar_ahora: 0, retencion: 0, devolucion: 0}, ruta => {
    enviados++;
    return ruta.abort('failed');
  });
  // Act.
  await reservas.cotizarFechas(id, diasDesdeHoy(10), diasDesdeHoy(14));
  await reservas.confirmarCambioSinPago(id);
  // Assert.
  await expect(reservas.actualizarCambio(id)).toBeVisible();
  await expect(reservas.botonConfirmarCambio(id)).toBeDisabled();
  expect(enviados).toBe(1);
});

test('un cambio pendiente permite retomar su pago sin abrir otro formulario', async ({page}) => {
  // Arrange.
  const {reservas, id} = await prepararCambio(page, {}, () => { throw new Error('No debe solicitar otro cambio'); }, null, {
    puede_cambiar_fechas: false,
    cambio_pendiente: { id: 91, ingreso: diasDesdeHoy(11), egreso: diasDesdeHoy(17), reserva_pago_id: 850, a_pagar: '35000.00' },
  });
  // Act / Assert.
  await expect(reservas.pagarCambio(id)).toHaveAttribute('href', 'pagar.html?tipo=sena&reserva_id=850');
  await expect(reservas.tarjeta(id)).toContainText('Tus fechas actuales se mantienen');
  await expect(reservas.controlCambio(id)).toHaveCount(0);
  await expect(reservas.accionPago(id)).toHaveCount(0);
});

// Una sola unidad con cambio pendiente impide pagar el saldo conjunto; sigue accesible el pago del cambio.
test('el grupo bloquea su saldo mientras una unidad tiene un cambio pendiente', async ({page}) => {
  // Arrange.
  const grupo = {id: 301, titulo: 'Complejo con cambio pendiente'};
  const {reservas, id} = await prepararCambio(page, {}, () => {}, grupo, {
    puede_cambiar_fechas: false, puede_pagar_saldo: true, saldo: '50000.00',
    cambio_pendiente: {id: 92, ingreso: diasDesdeHoy(11), egreso: diasDesdeHoy(17), reserva_pago_id: 850, a_pagar: '50000.00'},
  });
  // Act.
  await reservas.abrir();
  // Assert.
  await expect(reservas.grupo(grupo.id)).toContainText('Pago del cambio de fechas pendiente');
  await expect(reservas.accionPagoDelGrupo(grupo.id)).toHaveCount(0);
  await expect(reservas.pagarCambio(id)).toBeVisible();
});

test('el formulario respeta el permiso explícito del servidor', async ({page}) => {
  // Arrange.
  const {reservas, id} = await prepararCambio(page, {}, () => {}, null, { puede_cambiar_fechas: false });
  // Act / Assert.
  await expect(reservas.tarjeta(id)).toBeVisible();
  await expect(reservas.controlCambio(id)).toHaveCount(0);
});

test('una cotización rechazada muestra el motivo y no permite confirmar', async ({page}) => {
  // Arrange.
  const {reservas, id} = await prepararCambio(page, {}, () => { throw new Error('No debe confirmar'); });
  await page.route('**/reservas/cambio-fechas*', ruta => ruta.fulfill({ status: 409, json: { error: 'Las fechas ya no están disponibles' } }));
  // Act.
  await reservas.cotizarFechas(id, diasDesdeHoy(10), diasDesdeHoy(14));
  // Assert.
  await expect(reservas.estadoCambio(id)).toContainText('Las fechas ya no están disponibles');
  await expect(reservas.botonConfirmarCambio(id)).toBeHidden();
});
