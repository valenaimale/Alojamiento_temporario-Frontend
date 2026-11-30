const { test } = require('node:test');
const assert = require('node:assert/strict');
const modelo = require('../funcionalidades/pagos-modelo.js');

const direccion = '0x1111111111111111111111111111111111111111';
const pago = () => ({ reserva_id: 12, tipo: 'sena', monto_pesos: '100000.00', monto_wei: '1000000000000000', pesos_por_eth: '100000000', red: 84532, pago: {contrato: direccion, funcion: 'pagarSena', simulado: false} });
const normalizar = valor => modelo.normalizarCotizacion(valor, { reservaId: '12', tipo: 'sena' });

test('convierte pesos a wei sin punto flotante y conserva valores grandes', () => {
  assert.equal(modelo.pesosAWei('100000', '100000000'), 1000000000000000n);
  assert.equal(modelo.pesosAWei('9007199254740993.01', '100000000'), 90071992547409930100000000n);
  assert.equal(modelo.pesosAWei('0.01', '100000000'), 100000000n);
  assert.equal(modelo.pesosAWei('1', '3'), 333333333333333333n);
  assert.equal(modelo.pesosAWei('1.25', '2.5'), 500000000000000000n);
});

test('rechaza dinero ambiguo, infinito, negativo o fuera de rango', () => {
  for (const valor of [0.1, '0', '-1', '1e5', 'NaN', 'Infinity', '', ' 1', '1,50', '01', '1.0000000000000000001']) {
    assert.throws(() => modelo.pesosAWei(valor, '100000000'));
  }
  assert.throws(() => modelo.pesosAWei('1', '0'));
  assert.throws(() => modelo.pesosAWei('9'.repeat(60), '0.000000000000000001'));
});

test('normaliza cotización con IDs seguros, pesos como strings y wei BigInt', () => {
  const actual = normalizar(pago());
  assert.equal(actual.reserva_id, '12');
  assert.equal(actual.monto_wei, 1000000000000000n);
  assert.equal(actual.monto_pesos, '100000.00');
  assert.equal(actual.vence_en, null);
  assert.equal(Object.isFrozen(actual), true);
});

test('no autoriza otra reserva, tipo, red, contrato ni monto alterado', () => {
  for (const cambios of [
    { reserva_id: 13 }, { reserva_id: 12.5 }, { reserva_id: Number.MAX_SAFE_INTEGER + 1 },
    { tipo: 'saldo' }, { red: 1 }, { red: '84532' }, { pago:{contrato:'0x'+'0'.repeat(40),funcion:'pagarSena',simulado:false} },
    { pago:{contrato:'javascript:alert(1)',funcion:'pagarSena',simulado:false} }, { monto_wei: 1000000000000000 },
    { monto_wei: '1000000000000001' }, { monto_wei: '0' }, { monto_pesos: 100000 },
    { pesos_por_eth: '99999999' }, { vence_en: '2026-11-05 12:00:00' },
  ]) assert.throws(() => normalizar({ ...pago(), ...cambios }), JSON.stringify(cambios));
});

test('fecha de vencimiento exige zona y admite ISO inequívoco', () => {
  assert.equal(modelo.vencimiento(null), null);
  assert.ok(Number.isNaN(modelo.vencimiento('2026-11-05T12:00:00')));
  assert.equal(modelo.vencimiento('2026-11-05T12:00:00-03:00'), Date.parse('2026-11-05T15:00:00Z'));
  assert.equal(normalizar({ ...pago(), vence_en: '2026-11-05T12:00:00Z' }).vence_en, '2026-11-05T12:00:00Z');
});

test('presenta ETH de cualquier precisión sin notación científica', () => {
  assert.equal(modelo.formatearEth('1000000000000000'), '0.001');
  assert.equal(modelo.formatearEth('1'), '0.000000000000000001');
  assert.equal(modelo.formatearEth('1000000000000000000'), '1');
  assert.equal(modelo.formatearEth('1234567890123456789'), '1.234567890123456789');
  assert.throws(() => modelo.formatearEth('-1'));
});

test('solo habilita seña en reservas pendientes vigentes', () => {
  for (const estado of ['pendiente', 'pendiente_pago']) {
    assert.equal(modelo.estadoPagoReserva({ estado, puede_pagar:true }).tipo, 'sena');
    assert.equal(modelo.estadoPagoReserva({ estado, puede_pagar:true, vence_en: '2026-11-05T12:00:00Z' }, Date.parse('2026-11-05T13:00:00Z')).tipo, null);
    assert.equal(modelo.estadoPagoReserva({ estado, puede_pagar:true, vence_en: 'fecha inválida' }).tipo, null);
  }
  for (const estado of ['cancelada', 'finalizada', 'rechazada', 'vencida']) {
    assert.equal(modelo.estadoPagoReserva({ estado, saldo: '500' }).tipo, null);
  }
});

test('saldo necesita importe explícito y estado confirmado; no inventa pagos legacy', () => {
  assert.equal(modelo.estadoPagoReserva({ estado: 'confirmada', puede_pagar_saldo: true, saldo: '9007199254740993.01' }).tipo, 'saldo');
  assert.equal(modelo.estadoPagoReserva({ estado: 'confirmada', puede_pagar_saldo: true, saldo: '0.00' }).texto, 'Pago completo');
  assert.equal(modelo.estadoPagoReserva({ estado: 'confirmada' }).texto, 'Estado de pago no informado');
  assert.equal(modelo.estadoPagoReserva({ estado: 'confirmada', puede_pagar_saldo: true, saldo: '-20' }).tipo, null);
  assert.equal(modelo.estadoPagoReserva({ estado: 'confirmada', puede_pagar_saldo: true, saldo: '1', pagos: [{ tipo: 'saldo', estado: 'confirmado' }] }).tipo, null);
});

test('una transacción pendiente invita a revisar antes de enviar otro pago', () => {
  const reserva = { estado: 'pendiente', puede_pagar:true, pagos: [{ tipo: 'sena', estado: 'pendiente', tx_hash: '0x' + 'a'.repeat(64) }] };
  assert.equal(modelo.estadoPagoReserva(reserva).accion, 'Revisar pago');
  reserva.estado = 'cancelada';
  assert.equal(modelo.estadoPagoReserva(reserva).tipo, null);
});

test('explica rechazo, fondos, red, caída de CDN y espera sin filtrar mensajes arbitrarios', () => {
  assert.match(modelo.mensajeErrorPago({ cause: { code: 4001 } }), /Rechazaste/);
  assert.match(modelo.mensajeErrorPago({ cause: { name: 'InsufficientFundsError' } }), /ETH de prueba/);
  assert.match(modelo.mensajeErrorPago({ name: 'ChainMismatchError' }), /Base Sepolia/);
  assert.match(modelo.mensajeErrorPago({ codigo: 'CDN_NO_DISPONIBLE' }), /cargar/);
  assert.match(modelo.mensajeErrorPago({ name: 'WaitForTransactionReceiptTimeoutError' }), /sin volver a pagar/);
  assert.match(modelo.mensajeErrorPago({ envioIncierto: true, cause: { name: 'InsufficientFundsError' } }), /pudo haber enviado/);
  assert.doesNotMatch(modelo.mensajeErrorPago(new Error('<script>privado</script>')), /privado/);
  const ciclo = {}; ciclo.cause = ciclo;
  assert.ok(modelo.mensajeErrorPago(ciclo));
});


test('simulación exige bandera y red local explícitas, sin contrato', () => {
  const simulado = {...pago(), red:31337, pago:{contrato:null,funcion:'pagarSena',simulado:true}};
  assert.equal(normalizar(simulado).simulado,true);
  for (const cambio of [{red:84532},{pago:{simulado:'true',funcion:'pagarSena'}},{pago:{simulado:true,funcion:'liquidar'}}]) assert.throws(()=>normalizar({...simulado,...cambio}));
});
test('wei a pesos conserva centavos e importes grandes', () => {
  assert.equal(modelo.weiAPesos(90071992547409930100000000n,'100000000'),'9007199254740993.01');
  assert.equal(modelo.weiAPesos(1n,'100000000'),'0.00');
});
test('permiso del servidor prevalece y saldo vence al terminar fecha argentina', () => {
  assert.equal(modelo.estadoPagoReserva({estado:'pendiente',puede_pagar:false}).tipo,null);
  assert.equal(modelo.estadoPagoReserva({estado:'pendiente'}).tipo,null);
  const r={estado:'confirmada',saldo:'50.00',puede_pagar_saldo:true,fecha_cobro:'2026-11-05'};
  assert.equal(modelo.estadoPagoReserva(r,Date.parse('2026-11-06T02:59:59Z')).tipo,'saldo');
  assert.equal(modelo.estadoPagoReserva(r,Date.parse('2026-11-06T03:00:00Z')).texto,'Saldo vencido: la reserva se cancela');
  assert.equal(modelo.estadoPagoReserva(r,Date.parse('2026-11-06T03:00:00Z')).tipo,null);//sin gracia (#75): ya no se paga
  assert.equal(modelo.estadoPagoReserva({...r,puede_pagar_saldo:false},Date.parse('2026-11-05T12:00:00Z')).tipo,null);
});

const cancelacion = cambios => ({reserva_id:42,estado:'confirmada',tramo:'mas_de_30',dias_hasta_cobro:45,porcentaje_retencion:'30.00',pagado:{sena:'42000.00',saldo:'168000.00'},retencion:'12600.00',devolucion:'197400.00',devolucion_wei:'1974000000000000',...cambios});

// El pago del cambio incluye el saldo: no ofrecer otro pago aunque la respuesta conserve el permiso anterior.
test('un cambio pendiente bloquea pagar el saldo original', () => {
  // Arrange.
  const reserva = {estado: 'confirmada', saldo: '500.00', puede_pagar_saldo: true, cambio_pendiente: {reserva_pago_id: 9}};
  // Act.
  const estado = modelo.estadoPagoReserva(reserva);
  // Assert.
  assert.equal(estado.tipo, null);
  assert.equal(estado.accion, null);
  assert.match(estado.texto, /cambio de fechas pendiente/);
});
test('cancelación conserva importes del backend y wei exacto; explica cada tramo y el saldo pago',()=>{
  // solo con la seña: se explica el tramo
  for(const [tramo,dias,texto] of [['mas_de_30',45,'más de 30'],['de_15_a_30',15,'entre 15 y 30'],['menos_de_15',-2,'ya pasó']]){
    const q=modelo.normalizarCancelacion(cancelacion({tramo,dias_hasta_cobro:dias,pagado:{sena:'42000.00',saldo:'0.00'},devolucion:'29400.00',devolucion_wei:'294000000000000'}),42);
    assert.match(q.explicacion,new RegExp(texto));
    assert.equal(q.devolucion,'29400.00');assert.equal(q.devolucion_wei,294000000000000n);
  }
  // con el saldo pago no se devuelve nada (decisión #62 del back), salvo una excepción del propietario
  const conSaldo=modelo.normalizarCancelacion(cancelacion({retencion:'210000.00',devolucion:'0.00',devolucion_wei:'0'}),42);
  assert.match(conSaldo.explicacion,/se retiene todo lo que pagaste/);assert.match(conSaldo.explicacion,/48 hs/);
  const sinPago=modelo.normalizarCancelacion(cancelacion({pagado:{sena:'0.00',saldo:'0.00'},retencion:'0.00',devolucion:'0.00',devolucion_wei:'0'}),42);
  assert.match(sinPago.explicacion,/no corresponde devolución/);
  assert.equal(modelo.normalizarCancelacion(cancelacion({devolucion_wei:'9007199254740993123456789'}),42).devolucion_wei,9007199254740993123456789n);
});
test('vista previa ajena, mal formada o sin importes impide confirmar',()=>{
  for(const cambio of [{reserva_id:43},{estado:'cancelada'},{tramo:'otro'},{pagado:null},{devolucion_wei:1974000000000000},{porcentaje_retencion:'101.00'},{devolucion:'NaN'}]){
    assert.throws(()=>modelo.normalizarCancelacion(cancelacion(cambio),42));
  }
});

test('tiempo restante para la cuenta regresiva: minutos y segundos, nunca negativo, y null sin un vencimiento válido', () => {
  const vence = '2026-11-12T20:10:00Z';
  const ahora = Date.parse('2026-11-12T20:00:18Z');
  assert.deepEqual(modelo.tiempoRestante(vence, ahora), { ms: 582000, texto: '09:42' });
  assert.deepEqual(modelo.tiempoRestante(vence, Date.parse('2026-11-12T20:09:59.500Z')), { ms: 500, texto: '00:01' });
  assert.deepEqual(modelo.tiempoRestante(vence, Date.parse('2026-11-12T20:15:00Z')), { ms: 0, texto: '00:00' });
  for (const invalido of [null, undefined, '2026-11-12 20:10:00', 'mañana']) assert.equal(modelo.tiempoRestante(invalido, ahora), null);
});

test('una reserva expirada dice que no se pagó la seña a tiempo', () => {
  assert.equal(modelo.estadoPagoReserva({ estado: 'expirada' }).texto, 'Seña no pagada a tiempo');
});

// ---------- Reserva grupal (US4.4) ----------

// La cotización de la seña de un grupo de dos unidades, como la devuelve GET /pagos/grupo/sena
const pagoGrupal = () => ({
  grupo_id: 7, tipo: 'sena', monto_pesos: '150000.00', monto_wei: '1500000000000000', pesos_por_eth: '100000000', red: 84532,
  reservas: [
    { reserva_id: 41, unidad: 'Casa del Bosque', monto_pesos: '80000.00', monto_wei: '800000000000000' },
    { reserva_id: 42, unidad: 'Cabaña de los Pinos', monto_pesos: '70000.00', monto_wei: '700000000000000' },
  ],
  pago: { contrato: direccion, funcion: 'pagarSenaGrupal', simulado: false },
});
const normalizarGrupal = valor => modelo.normalizarCotizacionGrupal(valor, { grupoId: '7', tipo: 'sena' });

test('la cotización grupal trae cada reserva con su monto en wei y el total es la suma', () => {
  // Arrange y Act
  const cotizacion = normalizarGrupal(pagoGrupal());

  // Assert
  assert.equal(cotizacion.grupo_id, '7');
  assert.equal(cotizacion.funcion, 'pagarSenaGrupal');
  assert.equal(cotizacion.monto_wei, 1500000000000000n);
  assert.deepEqual(cotizacion.reservas.map(r => [r.reserva_id, r.monto_wei]), [['41', 800000000000000n], ['42', 700000000000000n]]);
});

test('la cotización grupal se rechaza si no cierra: otro grupo, otra función, un monto mal convertido o un total distinto', () => {
  const casos = [
    { ...pagoGrupal(), grupo_id: 8 },
    { ...pagoGrupal(), pago: { ...pagoGrupal().pago, funcion: 'pagarSena' } },
    { ...pagoGrupal(), reservas: [{ ...pagoGrupal().reservas[0], monto_wei: '800000000000001' }, pagoGrupal().reservas[1]] },
    { ...pagoGrupal(), monto_wei: '1500000000000001' },
    { ...pagoGrupal(), reservas: [] },
    { ...pagoGrupal(), reservas: [pagoGrupal().reservas[0], pagoGrupal().reservas[0]], monto_wei: '1600000000000000' },
  ];
  for (const caso of casos) {
    assert.throws(() => normalizarGrupal(caso), { codigo: 'DATOS_INVALIDOS' });
  }
});
