// Tests de estado-sistema-modelo.js: cómo se leen los datos de la pantalla "Estado del sistema" del backoffice.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const EstadoSistemaModelo = require('../funcionalidades/estado-sistema-modelo');

// Hace cuánto corrió, en palabras
test('hace cuánto se dice en minutos, horas o días', () => {
  // Arrange
  const minutos = [null, 0, 7, 60, 185, 3 * 24 * 60];
  // Act
  const textos = minutos.map(EstadoSistemaModelo.haceCuanto);
  // Assert
  assert.deepEqual(textos, ['nunca', 'recién', 'hace 7 min', 'hace 1 h', 'hace 3 h 5 min', 'hace 3 días']);
});

// Las duraciones de las tareas, en la unidad que se lee mejor
test('la duración se muestra en ms, segundos o minutos', () => {
  // Arrange
  const duraciones = [null, 850, 12345, 125000];
  // Act
  const textos = duraciones.map(EstadoSistemaModelo.duracion);
  // Assert
  assert.deepEqual(textos, ['—', '850 ms', '12,3 s', '2 min 5 s']);
});

// El grupo atrasado gana a todo; después, si alguna tarea falló; si no, todo bien
test('el estado del grupo distingue atrasado, con error y bien', () => {
  // Arrange
  const tareas = [{ resultado: 'ok' }, { resultado: 'error' }];
  const grupos = [
    { ultima_corrida: null, hace_minutos: null, atrasado: true, tareas: [] },
    { ultima_corrida: 'x', hace_minutos: 40, atrasado: true, tareas },
    { ultima_corrida: 'x', hace_minutos: 5, atrasado: false, tareas },
    { ultima_corrida: 'x', hace_minutos: 5, atrasado: false, tareas: [{ resultado: 'ok' }] },
  ];
  // Act
  const estados = grupos.map(EstadoSistemaModelo.estadoDelGrupo);
  // Assert
  assert.deepEqual(estados, [
    { clase: 'atrasado', texto: 'Todavía no corrió nunca' },
    { clase: 'atrasado', texto: 'Atrasado: la última corrida fue hace 40 min' },
    { clase: 'error', texto: '1 con error en la última corrida (hace 5 min)' },
    { clase: 'ok', texto: 'Todo bien: la última corrida fue hace 5 min' },
  ]);
});

// Una ejecución de GitHub Actions: resultado, cuánto tardó y si la corrió una persona
test('una ejecución de GitHub se lee con su resultado y su duración', () => {
  // Arrange
  const base = { id: 1, html_url: 'https://github.com/x', run_started_at: '2026-12-10T10:00:00Z', updated_at: '2026-12-10T10:01:30Z' };
  const runs = [
    { ...base, status: 'completed', conclusion: 'success', event: 'schedule' },
    { ...base, status: 'completed', conclusion: 'failure', event: 'workflow_dispatch' },
    { ...base, status: 'in_progress', conclusion: null, event: 'schedule' },
  ];
  // Act
  const ejecuciones = runs.map(EstadoSistemaModelo.ejecucion);
  // Assert
  assert.deepEqual(ejecuciones.map((e) => [e.resultado, e.duracion_ms, e.manual]), [
    ['ok', 90000, false], ['error', 90000, true], ['en curso', null, false],
  ]);
});

// La disponibilidad sale de las ejecuciones terminadas del monitor; las canceladas no cuentan
test('la disponibilidad es el % de ejecuciones del monitor que salieron bien', () => {
  // Arrange
  const run = (conclusion, status = 'completed') => ({ status, conclusion });
  const runs = [run('success'), run('success'), run('success'), run('failure'), run('cancelled'), run(null, 'in_progress')];
  // Act
  const porcentaje = EstadoSistemaModelo.disponibilidad(runs);
  // Assert
  assert.equal(porcentaje, 75);
  assert.equal(EstadoSistemaModelo.disponibilidad([]), null);
});

// Las réplicas que contestaron, de la que más veces a la que menos
test('las réplicas se cuentan por las veces que contestaron', () => {
  // Arrange
  const respuestas = [{ replica: 'b' }, { replica: 'a' }, { replica: 'b' }];
  // Act
  const replicas = EstadoSistemaModelo.replicas(respuestas);
  // Assert
  assert.deepEqual(replicas, [{ replica: 'b', veces: 2 }, { replica: 'a', veces: 1 }]);
});

// Los contadores del negocio: se destaca lo que está esperando a alguien (devoluciones, calendarios con error)
test('los contadores llevan su nombre y se destacan los que tienen algo pendiente', () => {
  // Arrange
  const negocio = { devoluciones_pendientes: 2, calendarios_con_error: 0, eventos_24h: 40, liquidaciones_sin_pagar: null };
  // Act
  const contadores = EstadoSistemaModelo.contadores(negocio);
  // Assert
  const porClave = Object.fromEntries(contadores.map((c) => [c.clave, c]));
  assert.deepEqual(porClave.devoluciones_pendientes, { clave: 'devoluciones_pendientes', titulo: 'Devoluciones pendientes', valor: 2, destacado: true });
  assert.equal(porClave.calendarios_con_error.destacado, false);
  assert.equal(porClave.liquidaciones_sin_pagar.valor, null);
  assert.equal(contadores.length, 6);
});
