// "Calendario y precios" de una unidad: la pantalla a la que lleva "Administrar" → "Calendario y precios".
// Cuidaba un bug: el script de la pantalla (calendario-unidad.js) busca la sección de los calendarios de Booking y
// Airbnb, que solo estaba en disponibilidad-unidad.html. En temporadas-unidad.html no la encontraba, fallaba al
// arrancar y la pantalla decía "No pudimos conectarnos", aunque el back respondía bien.
const { test, expect } = require('../soporte/fixtures');
const { PaginaInicioSesion } = require('../paginas/PaginaInicioSesion');
const { PaginaCalendarioUnidad } = require('../paginas/PaginaCalendarioUnidad');
const { URL_BACK, URL_BACK_DEL_FRONT } = require('../soporte/entorno');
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

// La vuelta de la sincronización: el propietario crea el enlace iCal de su unidad para pegarlo en Booking o Airbnb.
// Lo lee cualquiera que lo tenga, sin sesión. Al cambiarlo, el anterior deja de andar.
test('el propietario crea el enlace iCal de la unidad y al cambiarlo el anterior deja de andar', async ({ page, playwright }) => {
  // Arrange: en otro navegador sin sesión se lee el enlace, como lo haría Booking
  const booking = await playwright.request.newContext();
  const leer = (enlace) => booking.get(enlace.replace(URL_BACK_DEL_FRONT, URL_BACK));
  await new PaginaInicioSesion(page).ingresarComo('propietaria');
  const calendario = new PaginaCalendarioUnidad(page);
  await calendario.abrir(await idDeLaCabania(page));
  await calendario.verCalendariosExternos();

  // Act: crear el enlace
  await calendario.botonCrearEnlace.click();

  // Assert: se muestra completo y devuelve un calendario iCal
  await expect(calendario.enlacePropio).toHaveValue(/\/calendario\.ics\?token=[0-9a-f]{32}$/);
  const primero = await calendario.enlacePropio.inputValue();
  const respuesta = await leer(primero);
  expect(respuesta.headers()['content-type']).toContain('text/calendar');
  expect(await respuesta.text()).toContain('BEGIN:VCALENDAR');

  // Act: cambiarlo, confirmando el aviso
  await calendario.botonCambiarEnlace.click();
  await page.getByRole('button', { name: 'Cambiar', exact: true }).click();

  // Assert: hay otro enlace y el primero ya no anda
  await expect(calendario.enlacePropio).not.toHaveValue(primero);
  expect((await leer(primero)).status()).toBe(404);
  expect((await leer(await calendario.enlacePropio.inputValue())).status()).toBe(200);
  await booking.dispose();
});
