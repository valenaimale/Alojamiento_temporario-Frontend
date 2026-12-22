// Búsqueda en el mapa desde una pantalla de celular, con el seeder del back del mapa.
const { test, expect } = require('../soporte/fixtures');
const { PaginaListado } = require('../paginas/PaginaListado');
const { PaginaInicioSesion } = require('../paginas/PaginaInicioSesion');
const { PaginaUbicacionUnidad } = require('../paginas/PaginaUbicacionUnidad');
const { PaginaDetalle } = require('../paginas/PaginaDetalle');
const { URL_BACK } = require('../soporte/entorno');
const { diasDesdeHoy, GRUPAL } = require('../soporte/datos');

// El id de una localidad por su nombre, desde la API pública
async function idLocalidad(page, nombre) {
  const {localidades} = await (await page.request.get(URL_BACK + '/localidades')).json();
  return localidades.find(l => l.nombre === nombre).id;
}

// Con destino, el mapa queda a la derecha con un pin de precio por alojamiento ubicado; el pin abre su tarjetita
// y el mapa se puede pasar a pantalla completa (y salir con Escape).
test('con destino el mapa muestra el precio de cada alojamiento y se puede ver en pantalla completa', async ({page}) => {
  // Arrange
  // Las teselas son externas; los puntos, importes y enlaces sí se prueban contra el back.
  await page.route('https://tile.openstreetmap.org/**', ruta => ruta.fulfill({status: 204}));
  const listado = new PaginaListado(page);
  const localidadId = await idLocalidad(page, 'Mar de las Pampas');

  // Act
  await listado.abrir({ingreso: diasDesdeHoy(10), egreso: diasDesdeHoy(13), localidadId});

  // Assert
  await expect(listado.mapa).toBeVisible();
  await expect(listado.pines).toHaveCount(1);
  await expect(listado.pines).toHaveText(/240\.000/);
  await listado.pines.click();
  await expect(page.locator('.tarjeta-pin').getByRole('link', {name: 'Casa del Bosque'})).toHaveAttribute('href', /detalle.html.*ingreso=/);
  await listado.pantallaCompleta();
  await expect(listado.mapa).toHaveClass(/pantalla-completa/);
  await page.keyboard.press('Escape');
  await expect(listado.mapa).not.toHaveClass(/pantalla-completa/);
});

// Con destino, al mover el mapa busca solo en lo que se ve, sin tocar ningún botón (como en Airbnb): acercarlo deja
// el alojamiento a la vista; arrastrarlo lejos lo saca de la lista.
test('al mover el mapa busca solo en lo que se ve', async ({page}) => {
  // Arrange
  await page.route('https://tile.openstreetmap.org/**', ruta => ruta.fulfill({status: 204}));
  const listado = new PaginaListado(page);
  await listado.abrir({ingreso: diasDesdeHoy(10), egreso: diasDesdeHoy(13), localidadId: await idLocalidad(page, 'Mar de las Pampas')});
  await expect(listado.pines).toHaveCount(1);
  await expect(page.getByRole('button', {name: /Buscar en esta zona|Quitar zona/})).toHaveCount(0);

  // Act
  await listado.ruedaSobreElMapa(1);

  // Assert
  await expect(page).toHaveURL(/cerca_lat=.*radio_km=/);
  await expect(listado.tarjeta('Casa del Bosque')).toBeVisible();
  await expect(listado.pines).toHaveCount(1);
  await listado.arrastrarMapa(500, 300);
  await expect(page.getByRole('heading', {name: 'No hay lugar en esta parte del mapa'})).toBeVisible();
  await expect(listado.pines).toHaveCount(0);
  await expect(listado.mapa).toBeVisible();
});

// El punto de una unidad en borrador se puede guardar y volver a abrir sin afectar las búsquedas.
test('la propietaria marca un punto y su barrio persiste al reabrir la unidad', async ({page}) => {
  // Arrange
  await page.route('https://tile.openstreetmap.org/**', ruta => ruta.fulfill({status: 204}));
  await new PaginaInicioSesion(page).ingresarComo('propietaria');
  const datos = await (await page.request.get(URL_BACK + '/unidades/mias')).json();
  const unidad = datos.unidades.find(u => u.estado_publicacion === 'borrador');
  const editor = new PaginaUbicacionUnidad(page);
  await editor.abrir(unidad.id);

  // Act
  await editor.guardarPunto('Costanera');

  // Assert
  await expect(editor.guardado).toBeVisible();
  const punto = [await editor.latitud.inputValue(), await editor.longitud.inputValue()];
  expect(punto.every(v => v !== '')).toBe(true);
  await editor.abrir(unidad.id);
  await expect(editor.barrio).toHaveValue('Costanera');
  await expect(editor.latitud).toHaveValue(punto[0]);
  await expect(editor.longitud).toHaveValue(punto[1]);
});

// El huésped ve en el detalle dónde queda la unidad (el punto público, no la dirección); sin ubicación no hay mapa.
test('el detalle muestra el mapa con el barrio y lo oculta si la unidad no tiene ubicación', async ({page}) => {
  // Arrange
  await page.route('https://tile.openstreetmap.org/**', ruta => ruta.fulfill({status: 204}));
  const busqueda = new URLSearchParams({ingreso: diasDesdeHoy(10), egreso: diasDesdeHoy(13), personas: '2'});
  const {unidades} = await (await page.request.get(`${URL_BACK}/buscar?${busqueda}`)).json();
  const conMapa = unidades.find(u => u.nombre === 'Casa del Bosque');
  const sinMapa = unidades.find(u => !u.ubicacion);
  const detalle = new PaginaDetalle(page);

  // Act
  await detalle.abrir(conMapa.id);

  // Assert
  await expect(detalle.cercania).toHaveText('Barrio Bosque · a 400 m de la playa · a 600 m del centro');
  await expect(detalle.marcador('Casa del Bosque')).toBeVisible();
  await expect(detalle.enlaceGoogleMaps).toHaveAttribute('href',
    `https://www.google.com/maps/search/?api=1&query=${Number(conMapa.ubicacion.latitud)},${Number(conMapa.ubicacion.longitud)}`);
  await expect(detalle.enlaceGoogleMaps).toHaveAttribute('target', '_blank');
  await detalle.abrir(sinMapa.id);
  await expect(detalle.nombre).toHaveText(sinMapa.nombre);
  await expect(detalle.ubicacion).toBeHidden();
});

// Sin destino no hay mapa (como en Airbnb): se ofrece "Cerca de mí". Desde lejos (Luján) no hay nada a 5 km, pero
// alejando el mapa con la rueda aparecen los alojamientos de la costa, sin tocar ningún botón.
test('sin destino cerca de mí abre el mapa y alejándolo aparecen los alojamientos de otro lado', async ({page, context}) => {
  // Arrange
  await page.route('https://tile.openstreetmap.org/**', ruta => ruta.fulfill({status: 204}));
  await context.grantPermissions(['geolocation']);
  await context.setGeolocation({latitude: -34.5703, longitude: -59.1050}); // Luján, a unos 300 km de Mar de las Pampas
  const listado = new PaginaListado(page);
  await listado.abrir({ingreso: diasDesdeHoy(10), egreso: diasDesdeHoy(13)});
  await expect(listado.tarjetas).toHaveCount(3);
  await expect(listado.mapa).toBeHidden();

  // Act
  await listado.buscarCercaDeMi();
  await expect(listado.mapa).toBeVisible();
  await expect(page.getByRole('heading', {name: 'No hay lugar en esta parte del mapa'})).toBeVisible();
  await expect(listado.estadoZona).toContainText('de tu ubicación');
  await listado.ruedaSobreElMapa(-6);

  // Assert
  await expect(listado.tarjeta('Casa del Bosque')).toBeVisible({timeout: 15000});
  await expect(listado.pines.filter({hasText: '240.000'})).toHaveCount(1);
  await expect(listado.tarjeta('Casa del Bosque')).not.toContainText(/ a \d+(,\d)? k?m/); // la distancia, solo cerca de uno
});

// Con una reserva grupal en los resultados, cada unidad suya que tiene punto cargado aparece en el mapa con su pin;
// la tarjetita dice de qué grupal es y lleva a la grupal, no al detalle de la unidad suelta.
test('las unidades de una reserva grupal aparecen en el mapa y llevan a la grupal', async ({page}) => {
  // Arrange
  await page.route('https://tile.openstreetmap.org/**', ruta => ruta.fulfill({status: 204}));
  const listado = new PaginaListado(page);
  const localidadId = await idLocalidad(page, 'Mar de las Pampas');

  // Act: para 8 personas ninguna unidad alcanza sola, así que solo aparece la grupal
  await listado.abrir({ingreso: diasDesdeHoy(10), egreso: diasDesdeHoy(14), personas: 8, localidadId});

  // Assert
  await expect(page.getByTestId('tarjeta-grupal')).toContainText(GRUPAL.titulo);
  await expect(listado.pines).toHaveCount(0);
  await expect(listado.pinesGrupales.first()).toBeVisible();
  await listado.pinesGrupales.first().click();
  await expect(page.locator('.tarjeta-pin')).toContainText(`Reserva grupal · ${GRUPAL.titulo}`);
  await expect(page.locator('.tarjeta-pin').getByRole('link')).toHaveAttribute('href', /grupal.html.*personas=8/);
});
