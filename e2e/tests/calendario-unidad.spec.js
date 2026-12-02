// "Calendario y precios" de una unidad: la pantalla a la que lleva "Administrar" → "Calendario y precios".
// Cuidaba un bug: el script de la pantalla (calendario-unidad.js) busca la sección de los calendarios de Booking y
// Airbnb, que solo estaba en disponibilidad-unidad.html. En temporadas-unidad.html no la encontraba, fallaba al
// arrancar y la pantalla decía "No pudimos conectarnos", aunque el back respondía bien.
const { test, expect } = require('../soporte/fixtures');
const { PaginaInicioSesion } = require('../paginas/PaginaInicioSesion');
const { PaginaCalendarioUnidad } = require('../paginas/PaginaCalendarioUnidad');
const { URL_BACK } = require('../soporte/entorno');
const { UNIDADES } = require('../soporte/datos');

// El id de la Cabaña del Mar de la propietaria logueada, como se la da el back
async function idDeLaCabania(page) {
  const respuesta = await page.request.get(`${URL_BACK}/unidades/mias`);
  expect(respuesta.ok(), 'el back tiene que responder las unidades de la propietaria').toBe(true);
  const unidad = (await respuesta.json()).unidades.find((u) => u.nombre === UNIDADES.cabania.nombre);
  expect(unidad, 'los datos de ejemplo tienen que traer la Cabaña del Mar').toBeTruthy();
  return unidad.id;
}

test('el calendario de la unidad carga y muestra los calendarios de Booking y Airbnb', async ({ page }) => {
  // Arrange
  await new PaginaInicioSesion(page).ingresarComo('propietaria');
  const unidadId = await idDeLaCabania(page);
  const calendario = new PaginaCalendarioUnidad(page);

  // Act
  await calendario.abrir(unidadId);
  await calendario.verCalendariosExternos();

  // Assert: el mes se dibuja, no aparece el aviso de "sin conexión" y se puede conectar un calendario
  await expect(calendario.diasDelMes.locator('td').first()).toBeVisible();
  await expect(calendario.errorDeCarga).toBeEmpty();
  await expect(calendario.errorDelCalendario).toBeEmpty();
  await expect(calendario.formularioCalendario()).toBeVisible();
});
