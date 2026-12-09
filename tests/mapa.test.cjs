// Visibilidad y orden del mapa a partir de los resultados que el back ya filtró.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { unidadesEnMapa, textoCercania, textoDistancia } = require('../funcionalidades/mapa');

// Conserva el listado común y ordena las distancias desconocidas al final.
test('filtra el barrio y ordena por cercanía solo las unidades ubicadas', () => {
  // Arrange
  const unidades = [null, {barrio: 'Sur'}, {barrio: 'Norte', metros_playa: 1},
    {barrio: 'Sur', metros_playa: 25}, {barrio: 'Sur', metros_playa: 0}]
    .map((ubicacion, id) => ({id, ubicacion}));
  // Act
  const visibles = unidadesEnMapa(unidades, 'Sur', 'metros_playa');
  // Assert
  assert.deepEqual(visibles.map(u => u.id), [4, 3, 1]);
  assert.equal(unidades.length, 5);
});

// El detalle muestra solo lo que el propietario cargó, con los miles separados por punto.
test('el texto de cercanía junta barrio y distancias, y omite lo que falta', () => {
  // Arrange
  const completa = {barrio: 'Bosque', metros_playa: 400, metros_centro: 1200};
  const soloPlaya = {barrio: null, metros_playa: 0, metros_centro: null};
  // Act
  const textos = [textoCercania(completa), textoCercania(soloPlaya), textoCercania({})];
  // Assert
  assert.deepEqual(textos, ['Barrio Bosque · a 400 m de la playa · a 1.200 m del centro', 'a 0 m de la playa', '']);
});

// La distancia al punto de la búsqueda por cercanía: metros enteros hasta 1 km, después km con un decimal.
test('el texto de distancia usa metros hasta 1 km y después kilómetros', () => {
  // Arrange
  const distancias = [0, 749.6, 1000, 1240, 12000];
  // Act
  const textos = distancias.map(textoDistancia);
  // Assert
  assert.deepEqual(textos, ['a 0 m', 'a 750 m', 'a 1 km', 'a 1,2 km', 'a 12 km']);
});
