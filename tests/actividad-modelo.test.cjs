// Tests de actividad-modelo.js: cómo se leen los eventos de la pantalla Actividad del backoffice.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const ActividadModelo = require('../funcionalidades/actividad-modelo');

// Intl separa el signo del número con un espacio duro (U+00A0)
const $ = (texto) => texto.replace('$ ', '$\u00a0');

// El momento llega en UTC y se muestra en hora de Argentina (3 horas menos), con el día que corresponde
test('el momento se muestra en hora de Argentina', () => {
  // Arrange
  const momentos = ['2026-12-10T15:04:05Z', '2026-12-11T01:30:00Z'];
  // Act
  const textos = momentos.map(ActividadModelo.momento);
  // Assert
  assert.deepEqual(textos, ['10/12/2026 12:04', '10/12/2026 22:30']);
});

// Quién lo hizo: el usuario con su rol, el sistema (un cron) o alguien sin sesión
test('quién lo hizo distingue al usuario, al sistema y al que no tenía sesión', () => {
  // Arrange
  const eventos = [
    { actor: { id: 3, nombre: 'Rocío Paz', rol: 'backoffice' }, actor_rol: 'backoffice' },
    { actor: null, actor_rol: 'sistema' },
    { actor: null, actor_rol: 'anonimo' },
  ];
  // Act
  const textos = eventos.map(ActividadModelo.quien);
  // Assert
  assert.deepEqual(textos, ['Rocío Paz (Backoffice)', 'Sistema (automático)', 'Sin sesión iniciada']);
});

// La cancelación automática se lee entera: quién, el límite del saldo, cuánto se retuvo y cuánto se devolvió
test('el detalle de una cancelación por saldo vencido se lee en palabras', () => {
  // Arrange
  const evento = {
    tipo: 'reserva.cancelada_por_saldo_vencido',
    detalle: { por: 'plataforma', limite_saldo: '2026-12-10', retencion: '29400.00', devolucion: '12600.00' },
  };
  // Act
  const frases = ActividadModelo.detalle(evento);
  // Assert
  assert.deepEqual(frases, [
    'Por la plataforma', $('Retenido $ 29.400,00'), $('Devuelto $ 12.600,00'), 'Límite para pagar el saldo: 10/12/2026',
  ]);
});

// Una reserva nueva muestra las fechas y los importes; un pago, el hash acortado; lo que no se conoce, tal cual
test('el detalle muestra fechas, importes, el hash acortado y lo desconocido tal cual', () => {
  // Arrange
  const creada = { tipo: 'reserva.creada', detalle: { ingreso: '2026-12-05', egreso: '2026-12-06', importe_total: '140000.00', sena: '28000.00', grupo_id: null } };
  const fallido = { tipo: 'reserva.pago_fallido', detalle: { tipo: 'saldo', monto_pesos: '1000.00', tx_hash: '0x' + 'ab'.repeat(32), red: 84532, motivo: 'monto insuficiente', nuevo: 'x' } };
  // Act
  const frases = [ActividadModelo.detalle(creada), ActividadModelo.detalle(fallido)];
  // Assert
  assert.deepEqual(frases, [
    ['Del 05/12/2026 al 06/12/2026', $('Total $ 140.000,00'), $('Seña $ 28.000,00')],
    ['Motivo: monto insuficiente', 'Del saldo', $('Monto $ 1.000,00'), 'Transacción 0xababab…abab', 'nuevo: x'],
  ]);
});

// Un cambio de fechas y una sincronización con Booking también se leen en palabras
test('el detalle de un cambio de fechas y de una sincronización', () => {
  // Arrange
  const cambio = { tipo: 'reserva.fechas_cambiadas', detalle: { antes: '2026-12-05 al 2026-12-06', ahora: '2026-12-07 al 2026-12-09', importe_total: '210000.00', cambio_id: 4 } };
  const calendario = { tipo: 'calendario.sincronizado', detalle: { calendario: 'Booking', bloqueadas: 3, liberadas: 1, conflictos: 0 } };
  // Act
  const frases = [ActividadModelo.detalle(cambio), ActividadModelo.detalle(calendario)];
  // Assert
  assert.deepEqual(frases, [
    ['Antes: 05/12/2026 al 06/12/2026 · Ahora: 07/12/2026 al 09/12/2026', $('Total $ 210.000,00')],
    ['Booking: 3 noches bloqueadas, 1 noche liberada'],
  ]);
});

// Los filtros de la URL, sin los vacíos y sin lo que no es un filtro
test('los filtros salen de la URL sin los vacíos', () => {
  // Arrange
  const busqueda = '?reserva_id=47&tipo=&desde=2026-12-01&otra=1';
  // Act
  const filtros = ActividadModelo.filtrosDe(busqueda);
  // Assert
  assert.deepEqual(filtros, { reserva_id: '47', desde: '2026-12-01' });
});
