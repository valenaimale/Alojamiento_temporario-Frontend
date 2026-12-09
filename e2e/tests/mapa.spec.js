// Búsqueda en el mapa desde una pantalla de celular, con el seeder del back del mapa.
const { test, expect } = require('../soporte/fixtures');
const { PaginaListado } = require('../paginas/PaginaListado');
const { PaginaInicioSesion } = require('../paginas/PaginaInicioSesion');
const { PaginaUbicacionUnidad } = require('../paginas/PaginaUbicacionUnidad');
const { PaginaDetalle } = require('../paginas/PaginaDetalle');
const { URL_BACK } = require('../soporte/entorno');
const { diasDesdeHoy } = require('../soporte/datos');

// Las unidades sin ubicación siguen disponibles en la lista común.
test('el mapa móvil muestra el precio del barrio y conserva el listado completo', async ({page}) => {
  // Arrange
  // Las teselas son externas; los puntos, filtros, importes y enlaces sí se prueban contra el back.
  await page.route('https://tile.openstreetmap.org/**', ruta => ruta.fulfill({status: 204}));
  await page.setViewportSize({width: 375, height: 740});
  const listado = new PaginaListado(page);
  await listado.abrir({ingreso: diasDesdeHoy(10), egreso: diasDesdeHoy(13)});

  // Act
  await listado.filtrarMapaPorBarrio('Bosque');

  // Assert
  await expect(listado.enlacesMapa).toHaveCount(1);
  await expect(listado.enlacesMapa).toHaveText(/Casa del Bosque.*240.000/);
  await expect(listado.enlacesMapa).toHaveAttribute('href', /detalle.html.*ingreso=/);
  await expect(listado.tarjetas).toHaveCount(3);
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

// Búsqueda por cercanía: "Buscar en esta zona" deja solo lo que está en lo que se ve del mapa, con su distancia,
// ordenado por cercanía; "Quitar zona" vuelve a la búsqueda completa.
test('buscar en esta zona deja los alojamientos cercanos con su distancia y quitar zona vuelve a todos', async ({page}) => {
  // Arrange
  await page.route('https://tile.openstreetmap.org/**', ruta => ruta.fulfill({status: 204}));
  const listado = new PaginaListado(page);
  await listado.abrir({ingreso: diasDesdeHoy(10), egreso: diasDesdeHoy(13)});
  await expect(listado.tarjetas).toHaveCount(3);
  await listado.abrirMapa();

  // Act
  await listado.buscarEnEstaZona();

  // Assert
  await expect(listado.tarjetas).toHaveCount(1);
  await expect(listado.tarjeta('Casa del Bosque')).toContainText(/a \d+ m/);
  await expect(listado.orden).toHaveValue('distancia');
  await expect(listado.estadoZona).toContainText('del punto marcado en el mapa');
  await expect(page).toHaveURL(/cerca_lat=.*radio_km=/);
  await listado.quitarZona();
  await expect(listado.tarjetas).toHaveCount(3);
  await expect(page).not.toHaveURL(/cerca_lat/);
});
