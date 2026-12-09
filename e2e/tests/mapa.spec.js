// Búsqueda en el mapa desde una pantalla de celular, con el seeder del back del mapa.
const { test, expect } = require('../soporte/fixtures');
const { PaginaListado } = require('../paginas/PaginaListado');
const { PaginaInicioSesion } = require('../paginas/PaginaInicioSesion');
const { PaginaUbicacionUnidad } = require('../paginas/PaginaUbicacionUnidad');
const { PaginaDetalle } = require('../paginas/PaginaDetalle');
const { URL_BACK } = require('../soporte/entorno');
const { diasDesdeHoy } = require('../soporte/datos');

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

// Con destino, si el huésped acerca el mapa con la rueda del mouse aparece "Buscar en esta zona", que busca ahí.
test('al acercar el mapa con la rueda aparece buscar en esta zona y busca en lo que se ve', async ({page}) => {
  // Arrange
  await page.route('https://tile.openstreetmap.org/**', ruta => ruta.fulfill({status: 204}));
  const listado = new PaginaListado(page);
  await listado.abrir({ingreso: diasDesdeHoy(10), egreso: diasDesdeHoy(13), localidadId: await idLocalidad(page, 'Mar de las Pampas')});
  await expect(listado.pines).toHaveCount(1);
  await expect(page.getByRole('button', {name: 'Buscar en esta zona'})).toBeHidden();

  // Act
  await listado.acercarMapaConLaRueda();
  await listado.buscarEnEstaZona();

  // Assert
  await expect(page).toHaveURL(/cerca_lat=.*radio_km=/);
  await expect(listado.tarjeta('Casa del Bosque')).toContainText(/a \d+ m/);
  await expect(listado.estadoZona).toContainText('del punto marcado en el mapa');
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
  await detalle.abrir(sinMapa.id);
  await expect(detalle.nombre).toHaveText(sinMapa.nombre);
  await expect(detalle.ubicacion).toBeHidden();
});

// Sin destino no hay mapa (como en Airbnb): se ofrece "Cerca de mí". Al usarlo aparece el mapa con los alojamientos
// cercanos, ordenados por cercanía; "Quitar zona" vuelve a la búsqueda sin mapa.
test('sin destino cerca de mí abre el mapa con los cercanos y quitar zona vuelve a todos', async ({page, context}) => {
  // Arrange
  await page.route('https://tile.openstreetmap.org/**', ruta => ruta.fulfill({status: 204}));
  await context.grantPermissions(['geolocation']);
  await context.setGeolocation({latitude: -37.3275, longitude: -57.0210}); // a unos 50 m de la Casa del Bosque
  const listado = new PaginaListado(page);
  await listado.abrir({ingreso: diasDesdeHoy(10), egreso: diasDesdeHoy(13)});
  await expect(listado.tarjetas).toHaveCount(3);
  await expect(listado.mapa).toBeHidden();

  // Act
  await listado.buscarCercaDeMi();

  // Assert
  await expect(listado.mapa).toBeVisible();
  await expect(listado.tarjetas).toHaveCount(1);
  await expect(listado.tarjeta('Casa del Bosque')).toContainText(/a \d+ m/);
  await expect(listado.orden).toHaveValue('distancia');
  await listado.quitarZona();
  await expect(listado.tarjetas).toHaveCount(3);
  await expect(listado.mapa).toBeHidden();
  await expect(page).not.toHaveURL(/cerca_lat/);
});
