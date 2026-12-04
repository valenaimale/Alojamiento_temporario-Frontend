// Tests de cómo se leen en pantalla las estadísticas de una unidad (funcionalidades/estadisticas-modelo.js, RF-12)
const { test } = require('node:test');
const assert = require('node:assert/strict');
const modelo = require('../funcionalidades/estadisticas-modelo.js');

const PESOS = '$ '; // Intl separa el signo con un espacio que no se parte de renglón

const temporada = { id: 3, nombre: 'alta', fecha_inicio: '2027-01-01', fecha_fin: '2027-02-19' };

// Los números de la pantalla del documento de la entrega: 50 noches, 78 % de ocupación, $81.400 de tarifa
const laTemporadaDelDisenio = {
  noches_disponibles: 50,
  noches_ocupadas: 39,
  ocupacion: '78.0',
  tarifa_promedio: '81400.00',
  estadia_promedio: '4.2',
  reservas: 10,
  cancelaciones: { mas_de_30: 1, de_15_a_30: 2, menos_de_15: 0, otras: 0 },
  huespedes_recurrentes: 3,
  hay_datos: true,
};

const sinMovimiento = {
  noches_disponibles: 50,
  noches_ocupadas: 0,
  ocupacion: '0.0',
  tarifa_promedio: '0.00',
  estadia_promedio: '0.0',
  reservas: 0,
  cancelaciones: { mas_de_30: 0, de_15_a_30: 0, menos_de_15: 0, otras: 0 },
  huespedes_recurrentes: 0,
  hay_datos: false,
};

test('sin movimiento en el período se avisa con el texto de la temporada o el de las fechas', () => {
  // Arrange
  const porFechas = { temporadas: [], temporada: null, estadisticas: sinMovimiento };
  // Act / Assert
  assert.equal(modelo.estado(porFechas), modelo.SIN_DATOS); // una unidad sin temporadas ya no es un caso aparte
  assert.equal(modelo.estado({ temporada, estadisticas: sinMovimiento }), modelo.SIN_DATOS);
  assert.equal(modelo.estado({ temporada, estadisticas: laTemporadaDelDisenio }), modelo.CON_DATOS);
  assert.equal(modelo.estado(null), modelo.SIN_DATOS); // ante una respuesta rara, el estado más prudente
  assert.equal(modelo.textoSinDatos({ temporada }), 'Todavía no hay datos de esta temporada'); // el texto exacto que pide el documento
  assert.equal(modelo.textoSinDatos(porFechas), 'Todavía no hay datos en estas fechas');
});

test('las noches que vienen se cuentan aparte de la ocupación', () => {
  // Arrange: el 04/12, del 01/12 al 01/03: 3 noches pasadas y 88 por venir
  const enCurso = { ...laTemporadaDelDisenio, noches_disponibles: 3, noches_ocupadas: 2, noches_por_venir: 88, noches_reservadas_por_venir: 30 };
  const todoFuturo = { ...enCurso, noches_disponibles: 0, noches_ocupadas: 0 };
  // Act / Assert
  assert.equal(modelo.tarjetas(enCurso)[0].detalle, '2 de 3 noches hasta anoche · 30 de 88 noches que vienen ya reservadas');
  assert.equal(modelo.tarjetas(todoFuturo)[0].detalle, '30 de 88 noches que vienen ya reservadas');
});

test('los atajos completan fechas comunes y las de cada temporada', () => {
  // Arrange / Act
  const atajos = modelo.atajos('2026-01-15', [temporada]);
  const fechas = Object.fromEntries(atajos.map((atajo) => [atajo.valor, [atajo.desde, atajo.hasta]]));
  // Assert: "hasta" es la última noche, incluida; el mes pasado de enero es diciembre del año anterior
  assert.deepEqual(fechas['ultimos-30'], ['2025-12-16', '2026-01-14']);
  assert.deepEqual(fechas['este-mes'], ['2026-01-01', '2026-01-31']);
  assert.deepEqual(fechas['mes-pasado'], ['2025-12-01', '2025-12-31']);
  assert.deepEqual(fechas['proximos-90'], ['2026-01-15', '2026-04-14']);
  assert.deepEqual(fechas['este-anio'], ['2026-01-01', '2026-12-31']);
  assert.deepEqual(fechas['temporada-3'], ['2027-01-01', '2027-02-19']);
  assert.equal(atajos.at(-1).texto, 'Temporada alta · 01/01/2027 al 19/02/2027');
  assert.deepEqual(modelo.atajos('2028-03-10')[2], { valor: 'mes-pasado', texto: 'El mes pasado', desde: '2028-02-01', hasta: '2028-02-29' }); // bisiesto
});

test('el período tiene que tener las dos fechas, en orden y de hasta dos años', () => {
  assert.equal(modelo.errorDelPeriodo('2026-12-01', '2027-03-01'), null);
  assert.equal(modelo.errorDelPeriodo('2026-12-01', '2026-12-01'), null); // una sola noche
  assert.equal(modelo.errorDelPeriodo('', '2027-03-01'), 'Elegí las fechas desde y hasta');
  assert.equal(modelo.errorDelPeriodo('2026-02-30', '2026-03-10'), 'Elegí las fechas desde y hasta'); // no existe
  assert.equal(modelo.errorDelPeriodo('2026-12-10', '2026-12-01'), 'La fecha hasta no puede ser anterior a la fecha desde');
  assert.equal(modelo.errorDelPeriodo('2024-01-02', '2026-01-01'), null); // 731 noches, el máximo
  assert.equal(modelo.errorDelPeriodo('2024-01-01', '2026-01-01'), 'El período puede ser de hasta dos años');
});

test('el período se lee con sus fechas, y con la temporada si es una', () => {
  const periodo = { desde: '2027-01-01', hasta: '2027-02-19' };
  assert.equal(modelo.textoPeriodo(periodo), 'Del 01/01/2027 al 19/02/2027');
  assert.equal(modelo.textoPeriodo(periodo, temporada), 'Del 01/01/2027 al 19/02/2027 · Temporada alta');
});

test('las tarjetas dicen los números de la pantalla del diseño', () => {
  const tarjetas = modelo.tarjetas(laTemporadaDelDisenio);
  assert.deepEqual(
    tarjetas.map((tarjeta) => [tarjeta.etiqueta, tarjeta.valor]),
    [
      ['Ocupación', '78 %'],
      ['Tarifa promedio', `${PESOS}81.400`],
      ['Estadía promedio', '4,2 noches'],
      ['Huéspedes recurrentes', '3'],
      ['Cancelaciones', '3'], // 1 + 2 + 0 + 0: el total de los cuatro tramos
    ],
  );
  assert.equal(tarjetas[0].detalle, '39 de 50 noches');
  assert.equal(tarjetas[2].detalle, '10 reservas en el período');
});

test('los tres tramos del huésped se muestran aunque estén en cero y el cuarto solo si hubo alguna', () => {
  assert.deepEqual(
    modelo.cancelaciones(laTemporadaDelDisenio).map((tramo) => [tramo.etiqueta, tramo.cantidad]),
    [
      ['Con más de 30 días', 1],
      ['De 15 a 30 días', 2],
      ['Con menos de 15 días', 0], // que nadie haya cancelado sobre la fecha también es información
    ],
  );

  const conOtras = { ...laTemporadaDelDisenio, cancelaciones: { mas_de_30: 1, de_15_a_30: 2, menos_de_15: 0, otras: 2 } };
  assert.deepEqual(modelo.cancelaciones(conOtras).at(-1), {
    clave: 'otras',
    etiqueta: 'Por vos o por la plataforma',
    cantidad: 2,
  });
  assert.equal(modelo.totalCancelaciones(conOtras), 5);
  assert.equal(modelo.totalCancelaciones(sinMovimiento), 0);
});

test('comparar dos unidades marca cuál anduvo mejor, y en las cancelaciones gana la que menos tuvo', () => {
  const otra = {
    ...laTemporadaDelDisenio,
    ocupacion: '90.0',
    tarifa_promedio: '70000.00',
    estadia_promedio: '4.2',
    huespedes_recurrentes: 1,
    cancelaciones: { mas_de_30: 0, de_15_a_30: 0, menos_de_15: 1, otras: 0 },
  };
  const filas = modelo.comparar(laTemporadaDelDisenio, otra);

  assert.deepEqual(
    filas.map((fila) => [fila.clave, fila.mejor]),
    [
      ['ocupacion', 'b'], // 90 % contra 78 %
      ['tarifa_promedio', 'a'], // $81.400 contra $70.000
      ['estadia_promedio', 'iguales'],
      ['huespedes_recurrentes', 'a'],
      ['cancelaciones', 'b'], // 1 contra 3: acá menos es mejor
    ],
  );
  assert.deepEqual(filas[0], { clave: 'ocupacion', etiqueta: 'Ocupación', a: '78 %', b: '90 %', mejor: 'b' });
});

test('no se compara contra una unidad que no tuvo una sola reserva en el período', () => {
  for (const filas of [
    modelo.comparar(laTemporadaDelDisenio, sinMovimiento),
    modelo.comparar(sinMovimiento, laTemporadaDelDisenio),
  ]) {
    assert.deepEqual(filas.map((fila) => fila.mejor), [null, null, null, null, null]);
  }
  // los números se muestran igual: la pantalla pone los dos al lado, pero sin coronar a ninguna
  assert.equal(modelo.comparar(laTemporadaDelDisenio, sinMovimiento)[0].b, '0 %');
});

test('cada número se escribe como se lee en castellano', () => {
  assert.equal(modelo.textoPorcentaje('78.50'), '78,5 %');
  assert.equal(modelo.textoPorcentaje('0.0'), '0 %');
  assert.equal(modelo.textoNoches('1.0'), '1 noche');
  assert.equal(modelo.textoNoches('4.2'), '4,2 noches');
  assert.equal(modelo.textoNoches('0.0'), '0 noches');
  assert.equal(modelo.textoPesos('81400.00'), `${PESOS}81.400`); // sin centavos: en un promedio son ruido
  assert.equal(modelo.textoPesos('0.00'), `${PESOS}0`);
  assert.equal(modelo.textoTemporada(temporada), 'Temporada alta · 01/01/2027 al 19/02/2027');
});

test('una noche sola no se cuenta en plural', () => {
  const unaNoche = { ...laTemporadaDelDisenio, noches_disponibles: 1, noches_ocupadas: 1, reservas: 1 };
  const tarjetas = modelo.tarjetas(unaNoche);
  assert.equal(tarjetas[0].detalle, '1 de 1 noche');
  assert.equal(tarjetas[2].detalle, '1 reserva en el período');
});
