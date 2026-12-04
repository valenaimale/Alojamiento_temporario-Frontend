const { test } = require('node:test');
const assert = require('node:assert/strict');
// En el navegador los formatos vienen de unidades-comun.js: acá se definen iguales
global.formatearFecha = fecha => fecha.slice(0, 10).split('-').reverse().join('/');
global.formatearPrecio = monto => new Intl.NumberFormat('es-AR', { style: 'currency', currency: 'ARS' }).format(Number(monto));
const { validarVistaCambio, mismaCotizacionCambio, resultadoCambioFechas, fechaCobroDelGrupo, explicacionCambio } =
  require('../funcionalidades/cambiar-fechas');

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

// Una cotización completa, como la devuelve GET /reservas/cambio-fechas, con los cambios de cada test
function cotizacionCompleta(cambios = {}) {
  return {
    reserva_id: 2, tipo: 'reducir', diferencia: '-70000.00', pagado: '70000.00', retencion: '7000.00',
    a_pagar_ahora: '0.00', devolucion: '0.00', saldo_nuevo: '217000.00', se_paga_ahora: false,
    anterior: { ingreso: '2027-01-10', egreso: '2027-01-15', noches: 5, importe_total: '350000.00', fecha_cobro: '2027-01-05' },
    nuevo: { ingreso: '2027-01-10', egreso: '2027-01-14', noches: 4, importe_total: '280000.00', porcentaje_descuento: null, fecha_cobro: '2027-01-05' },
    ...cambios,
  };
}

// Al acortar se ve la retención, y el saldo con su fecha
test('la explicación de una reducción muestra la retención y el saldo con su fecha', () => {
  // Arrange.
  const reserva = { id: 2, saldo: '280000.00', fecha_cobro: '2027-01-05' };
  // Act.
  const explicacion = explicacionCambio(cotizacionCompleta(), reserva);
  // Assert.
  assert.equal(explicacion.titulo, 'Acortás tu estadía: de 5 a 4 noches');
  assert.deepEqual(explicacion.cuenta.map(linea => linea.clave), ['pagado', 'retencion', 'a_pagar_ahora', 'saldo_nuevo']);
  assert.match(explicacion.explicacion, /por acortar la estadía se retienen \$\s?7\.000,00 de tu seña/);
  assert.match(explicacion.explicacion, /saldo de \$\s?217\.000,00, que se paga hasta el 05\/01\/2027/);
  assert.equal(explicacion.grupal, null);
});

// Si hay que pagar en el momento se avisa el plazo, y que incluye el saldo pendiente
test('la explicación de un pago en el momento avisa los 10 minutos y que incluye el saldo', () => {
  // Arrange.
  // mueve las mismas 5 noches a 3 días del ingreso: la fecha de cobro ya llegó y se paga todo junto
  const vista = cotizacionCompleta({
    tipo: 'correr', diferencia: '0.00', retencion: '0.00', a_pagar_ahora: '280000.00', saldo_nuevo: '0.00', se_paga_ahora: true,
    nuevo: { ingreso: '2027-01-12', egreso: '2027-01-17', noches: 5, importe_total: '350000.00', porcentaje_descuento: null, fecha_cobro: '2027-01-07' },
  });
  // Act.
  const explicacion = explicacionCambio(vista, { id: 2, saldo: '280000.00' });
  // Assert.
  assert.ok(!explicacion.cuenta.some(linea => linea.clave === 'retencion'));
  assert.match(explicacion.explicacion, /pagar \$\s?280\.000,00 en el momento, que incluye el saldo/);
  assert.match(explicacion.explicacion, /10 minutos/);
});

// En una grupal, el saldo vence en la fecha de cobro más temprana de las unidades que todavía lo deben (#79)
test('en una grupal, adelantar una unidad adelanta la fecha del saldo de todo el grupo', () => {
  // Arrange.
  const grupo = { id: 7 };
  const esta = { id: 2, grupo, estado: 'confirmada', saldo: '280000.00', fecha_cobro: '2027-01-15' };
  const reservas = [
    esta,
    { id: 3, grupo, estado: 'confirmada', saldo: '100000.00', fecha_cobro: '2027-01-15' },
    { id: 4, grupo, estado: 'cancelada', saldo: '100000.00', fecha_cobro: '2027-01-01' },
    { id: 5, estado: 'confirmada', saldo: '1.00', fecha_cobro: '2026-12-20' },
  ];
  const vista = cotizacionCompleta({ tipo: 'correr', retencion: '0.00', saldo_nuevo: '280000.00',
    nuevo: { ...cotizacionCompleta().nuevo, ingreso: '2027-01-10', egreso: '2027-01-15', fecha_cobro: '2027-01-05' } });
  // Act.
  const antes = fechaCobroDelGrupo(esta, null, reservas);
  const despues = fechaCobroDelGrupo(esta, vista, reservas);
  const explicacion = explicacionCambio(vista, esta, reservas);
  // Assert: la cancelada y la de otro grupo no cuentan.
  assert.equal(antes, '2027-01-15');
  assert.equal(despues, '2027-01-05');
  assert.match(explicacion.grupal, /hasta el 05\/01\/2027 a las 23:59/);
  assert.match(explicacion.grupal, /pasa del 15\/01\/2027 al 05\/01\/2027/);
  assert.match(explicacion.explicacion, /se paga junto con el resto de la reserva grupal/);
});

// Si nadie del grupo debe saldo, no se inventa una fecha
test('en una grupal sin saldo pendiente no hay fecha de cobro', () => {
  // Arrange.
  const grupo = { id: 7 };
  const esta = { id: 2, grupo, estado: 'confirmada', saldo: '0.00', fecha_cobro: '2027-01-15' };
  // Act / Assert.
  assert.equal(fechaCobroDelGrupo(esta, null, [esta, { id: 3, grupo, estado: 'confirmada', saldo: '0.00', fecha_cobro: '2027-01-15' }]), null);
  assert.equal(fechaCobroDelGrupo({ id: 9 }, null, []), null);
});

// Mover y acortar a la vez también es acortar: la retención se muestra por la cantidad de noches, no por el caso
test('mover la estadía con menos noches muestra la retención por acortar', () => {
  // Arrange.
  const vista = cotizacionCompleta({
    tipo: 'correr', diferencia: '-140000.00', retencion: '35000.00', saldo_nuevo: '175000.00',
    nuevo: { ingreso: '2027-01-20', egreso: '2027-01-23', noches: 3, importe_total: '210000.00', porcentaje_descuento: null, fecha_cobro: '2027-01-15' },
  });
  // Act.
  const explicacion = explicacionCambio(vista, { id: 2, saldo: '280000.00', fecha_cobro: '2027-01-05' });
  // Assert.
  assert.equal(explicacion.titulo, 'Movés tu estadía: de 5 a 3 noches');
  assert.ok(explicacion.cuenta.some(linea => linea.clave === 'retencion' && linea.etiqueta === 'Se retiene por acortar la estadía'));
  assert.match(explicacion.explicacion, /por acortar la estadía se retienen \$\s?35\.000,00 de tu seña/);
});
