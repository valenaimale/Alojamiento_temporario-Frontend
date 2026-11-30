const { test } = require('node:test');
const assert = require('node:assert/strict');
const { validarVistaCambio, mismaCotizacionCambio, resultadoCambioFechas } = require('../funcionalidades/cambiar-fechas');

const pedido = { reserva_id: 2, ingreso: '2026-12-04', egreso: '2026-12-09' };
function cotizacion() {
  return { reserva_id: 2, tipo: 'reducir',
    nuevo: { ingreso: pedido.ingreso, egreso: pedido.egreso, importe_total: '100.00', fecha_cobro: '2026-12-01' },
    a_pagar_ahora: '0.00', retencion: '30.50', devolucion: '0.00', saldo_nuevo: '0.00', se_paga_ahora: false };
}

test('acepta reducción con retención y sin devolución según la decisión 81', () => {
  // Arrange / Act / Assert.
  assert.equal(validarVistaCambio(cotizacion(), pedido).retencion, '30.50');
});

test('rechaza montos incompletos, negativos, infinitos o incoherentes', () => {
  // Arrange.
  for (const campo of ['a_pagar_ahora', 'retencion', 'devolucion', 'saldo_nuevo']) {
    for (const valor of ['', null, undefined, -1, Infinity, '1.001', 'NaN']) {
      // Act / Assert: nunca habilitar confirmación sin importes verificables.
      assert.throws(() => validarVistaCambio({ ...cotizacion(), [campo]: valor }, pedido));
    }
  }
  assert.throws(() => validarVistaCambio({ ...cotizacion(), se_paga_ahora: true }, pedido));
  assert.throws(() => validarVistaCambio({ ...cotizacion(), a_pagar_ahora: 50 }, pedido));
});

test('no acepta otra reserva, fechas diferentes ni operación desconocida', () => {
  // Arrange / Act / Assert.
  assert.throws(() => validarVistaCambio({ ...cotizacion(), reserva_id: 3 }, pedido));
  assert.throws(() => validarVistaCambio({ ...cotizacion(), nuevo: { ...cotizacion().nuevo, ingreso: '2026-12-05' } }, pedido));
  assert.throws(() => validarVistaCambio({ ...cotizacion(), tipo: 'cancelar' }, pedido));
});

test('exige revisar otra vez cualquier cambio económico o de vencimiento', () => {
  // Arrange.
  const original = cotizacion();
  // Act / Assert.
  assert.equal(mismaCotizacionCambio(original, { ...original, saldo_nuevo: 0 }), true);
  for (const campo of ['a_pagar_ahora', 'retencion', 'devolucion', 'saldo_nuevo']) {
    assert.equal(mismaCotizacionCambio(original, { ...original, [campo]: 500 }), false);
  }
  for (const campo of ['importe_total', 'fecha_cobro', 'ingreso', 'egreso']) {
    assert.equal(mismaCotizacionCambio(original, { ...original, nuevo: { ...original.nuevo, [campo]: 'otro' } }), false);
  }
});

test('el pago adicional exige 201, estado pendiente e ID vinculado seguro', () => {
  // Arrange.
  const respuesta = { cambio: { estado: 'pendiente_pago' }, reserva_pago: { id: 8 } };
  // Act / Assert.
  assert.deepEqual(resultadoCambioFechas(201, respuesta, 2), { pagoId: '8' });
  for (const id of [2, 0, -1, null, 'abc', '9007199254740993']) {
    assert.throws(() => resultadoCambioFechas(201, { ...respuesta, reserva_pago: { id } }, 2));
  }
  assert.throws(() => resultadoCambioFechas(200, respuesta, 2));
});

test('un cambio aplicado confirma las fechas sin prometer una devolución', () => {
  // Arrange / Act / Assert.
  assert.deepEqual(resultadoCambioFechas(200, { cambio: { estado: 'aplicado' }, devolucion: null }, 2), { aplicado: true });
  assert.throws(() => resultadoCambioFechas(200, { cambio: { estado: 'vencido' } }, 2));
});

// La especificación anterior permitía devoluciones; no debe habilitar confirmaciones con esa regla obsoleta.
test('rechaza una cotización que promete devolver dinero por cambiar fechas', () => {
  // Arrange.
  const vista = { ...cotizacion(), devolucion: '40.00' };
  // Act / Assert.
  assert.throws(() => validarVistaCambio(vista, pedido), /verificar la cotización/);
});
