// El alta de una unidad en una sola página (US2.1): las fotos y el precio se cargan desde el principio, y si falta
// algo para publicar se explica y se lleva a la unidad para completarlo. No sube fotos de verdad (irían a Cloudinary).
// Entra con Elsa: las unidades que crea no cambian las de Marisa, que usan otros tests (las estadísticas comparan dos).
const { test, expect } = require('../soporte/fixtures');
const { PaginaInicioSesion } = require('../paginas/PaginaInicioSesion');
const { PaginaAltaUnidad } = require('../paginas/PaginaAltaUnidad');

// Las fotos elegidas se ven antes de crear el alojamiento, y se pueden quitar
test('las fotos elegidas se ven en miniatura y se pueden quitar antes de crear', async ({page}) => {
  // Arrange.
  await new PaginaInicioSesion(page).ingresarComo('propietariaConIva');
  const alta = new PaginaAltaUnidad(page);
  await alta.abrir();
  // Act.
  await alta.elegirFoto('frente.png');
  await alta.elegirFoto('cocina.png');
  // Assert.
  await expect(alta.miniaturas).toHaveCount(2);
  await expect(alta.miniaturas.first()).toContainText('Principal');
  await expect(alta.listoFotos).toHaveClass(/hecho/);
  await page.getByRole('button', {name: 'Hacer principal la foto 2'}).click();
  await expect(alta.miniaturas.first().getByRole('img')).toHaveAttribute('alt', /cocina.png/);
  await page.getByRole('button', {name: 'Quitar la foto 1'}).click();
  await page.getByRole('button', {name: 'Quitar la foto 1'}).click();
  await expect(alta.miniaturas).toHaveCount(0);
  await expect(alta.listoFotos).not.toHaveClass(/hecho/);
});

// Con precio y sin fotos se crea, se guarda el precio y queda sin publicar, con el enlace para subir fotos
test('crear con precio y sin fotos guarda el precio y explica que falta una foto para publicar', async ({page}) => {
  // Arrange.
  await new PaginaInicioSesion(page).ingresarComo('propietariaConIva');
  const alta = new PaginaAltaUnidad(page);
  await alta.abrir();
  const nombre = `Casa de prueba ${Date.now()}`;
  await alta.completarDatos(nombre);
  await alta.precio.fill('50000');
  await expect(alta.listoPrecio).toHaveClass(/hecho/);
  // Act.
  await alta.crear();
  // Assert: el progreso dice qué salió y qué no, y no se puede volver a crear.
  await expect(alta.progreso.locator('[data-paso="crear"]')).toHaveAttribute('data-estado', 'ok');
  await expect(alta.progreso.locator('[data-paso="precio"]')).toHaveAttribute('data-estado', 'ok');
  await expect(alta.progreso.locator('[data-paso="fotos"]')).toHaveAttribute('data-estado', 'salteado');
  await expect(alta.progreso).toContainText('Te falta: Subí al menos una foto; Marcá en el mapa dónde queda el alojamiento');
  await expect(page.getByRole('button', {name: 'Crear alojamiento'})).toBeHidden();
  await alta.irALaUnidad.click();
  // En la unidad: el aviso, lo que falta con su enlace, y los precios ya cargados.
  await expect(page.getByRole('heading', {name: nombre})).toBeVisible();
  await expect(page.getByRole('status').filter({hasText: 'Creaste tu alojamiento'})).toBeVisible();
  await expect(page.locator('#lista-faltantes li')).toHaveCount(2);
  await expect(page.getByRole('link', {name: 'Subir fotos'})).toHaveAttribute('href', /datos-unidad\.html\?id=\d+#titulo-fotos/);
  await expect(page.getByRole('link', {name: 'Marcar en el mapa'})).toHaveAttribute('href', /datos-unidad\.html\?id=\d+#ubicacion-publica/);
  await expect(page.locator('#precios-hasta')).toContainText('Tenés precios cargados hasta el');
  await expect(page.getByRole('button', {name: 'Publicar alojamiento'})).toBeHidden();
});
