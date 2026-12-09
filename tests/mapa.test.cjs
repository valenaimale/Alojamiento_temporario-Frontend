// Visibilidad y orden del mapa a partir de los resultados que el back ya filtró.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { textoCercania, textoDistancia, listadoConMapa, enlaceGoogleMaps } = require('../funcionalidades/mapa');

// Como en Airbnb: el listado lleva mapa si se buscó en un destino o cerca de un punto; sin ubicación, no.
test('el listado lleva mapa solo con destino o con zona', () => {
  // Arrange
  const busquedas = ['ingreso=2027-01-10', 'localidad_id=3', 'cerca_lat=-36.7&cerca_lng=-56.6', 'localidad_id=&cerca_lat=-36.7'];
  // Act
  const conMapa = busquedas.map(b => listadoConMapa(new URLSearchParams(b)));
  // Assert
  assert.deepEqual(conMapa, [false, true, true, false]);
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

// El enlace a Google Maps lleva el punto del alojamiento (sin ceros de más que vienen del back como texto)
test('el enlace de Google Maps abre la búsqueda del punto del alojamiento', () => {
  // Arrange
  const ubicacion = { latitud: '-36.7228000', longitud: '-56.6772000' };
  // Act
  const enlace = enlaceGoogleMaps(ubicacion);
  // Assert
  assert.equal(enlace, 'https://www.google.com/maps/search/?api=1&query=-36.7228,-56.6772');
});
