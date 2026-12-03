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

// Las noches que bloqueó un calendario de Booking o Airbnb no se liberan acá (el back responde 409): la próxima
// lectura las volvería a bloquear. Ni la lista ni el panel de las fechas elegidas ofrecen "Liberar".
test('un bloqueo que viene de un calendario externo no se ofrece para liberar', async ({ page }) => {
  // Arrange: la lista de bloqueos trae uno sincronizado (en el E2E no se baja un calendario de internet)
  await new PaginaInicioSesion(page).ingresarComo('propietaria');
  const unidadId = await idDeLaCabania(page);
  const noche = new Date(Date.now() + 20 * 24 * 3600 * 1000).toISOString().slice(0, 10);
  await page.route('**/unidades/bloqueos?id=*', (ruta) => ruta.fulfill({
    json: {
      bloqueos: [{
        id: 9001, fecha_desde: noche, fecha_hasta: noche, motivo: 'reserva_externa',
        detalle: 'Airbnb: Reservado', creado_por: 'Ana Pérez', calendario: 'Airbnb',
      }],
    },
  }));
  const calendario = new PaginaCalendarioUnidad(page);

  // Act: elige esas noches desde la lista de fechas bloqueadas
  await calendario.abrir(unidadId);
  await calendario.verFechasDelBloqueo();

  // Assert
  await expect(calendario.panelDeLaSeleccion).toContainText('Viene del calendario de Airbnb');
  await expect(calendario.panelDeLaSeleccion.getByRole('button', { name: /Liberar/ })).toHaveCount(0);
  await expect(calendario.listaDeBloqueos.getByRole('button', { name: /Liberar/ })).toHaveCount(0);
});
