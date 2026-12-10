// Tests de las partes puras de notificaciones.js (la campanita): hace cuánto, el globito y el nombre del botón.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { haceCuanto, textoDelGlobito, nombreDelBoton } = require('../funcionalidades/notificaciones');

// Hace cuánto llegó: minutos, horas, ayer y, más atrás, la fecha (en hora de Argentina)
test('hace cuánto llegó cada notificación', () => {
  // Arrange
  const ahora = new Date('2026-12-10T15:00:00Z');
  const momentos = ['2026-12-10T14:59:40Z', '2026-12-10T14:55:00Z', '2026-12-10T12:00:00Z', '2026-12-09T10:00:00Z', '2026-12-07T02:00:00Z'];
  // Act
  const textos = momentos.map((momento) => haceCuanto(momento, ahora));
  // Assert
  assert.deepEqual(textos, ['recién', 'hace 5 min', 'hace 3 h', 'ayer', '06/12/2026']);
});

// El globito muestra hasta 9 y después "9+"; sin ninguna, nada
test('el globito y el nombre del botón dicen cuántas hay sin leer', () => {
  // Act
  const globitos = [0, 3, 9, 12].map(textoDelGlobito);
  const nombres = [0, 3].map(nombreDelBoton);
  // Assert
  assert.deepEqual(globitos, ['', '3', '9', '9+']);
  assert.deepEqual(nombres, ['Notificaciones', 'Notificaciones, 3 sin leer']);
});
