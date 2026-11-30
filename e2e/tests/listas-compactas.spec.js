// Objetivo: listas densas utilizables sin perder registros, importes, permisos ni navegación.
const { test, expect } = require('../soporte/fixtures');
const { PaginaInicioSesion } = require('../paginas/PaginaInicioSesion');
const { PaginaListasCompactas } = require('../paginas/PaginaListasCompactas');
const { URL_BACK } = require('../soporte/entorno');
const { diasDesdeHoy } = require('../soporte/datos');
const { PaginaListado } = require('../paginas/PaginaListado');
const { PaginaGrupalesAdministrador } = require('../paginas/PaginaGrupalesAdministrador');
const { GRUPAL } = require('../soporte/datos');

async function ampliarRespuesta(page, ruta, campo, transformar) {
  await page.route('**' + ruta, async route => {
    const respuesta = await route.fetch({ url: URL_BACK + ruta });
    const datos = await respuesta.json();
    if (!respuesta.ok()) throw new Error('No se pudo preparar ' + ruta);
    await route.fulfill({ response: respuesta, json: { ...datos, [campo]: transformar(datos[campo]) } });
  });
}

test('agenda densa: páginas, búsqueda sin tildes, períodos y estados', async ({ page }, testInfo) => {
  // Arrange: nueve reservas próximas, una lejana y un ingreso registrado hoy.
  await new PaginaInicioSesion(page).ingresarComo('operadora');
  await ampliarRespuesta(page, '/operador/agenda', 'reservas', originales => {
    const reserva = originales[0];
    return [
      ...Array.from({ length: 9 }, (_, i) => ({ ...reserva, id: 800 + i, huesped: `Huésped ${i + 1}`, ingreso: diasDesdeHoy(1), egreso: diasDesdeHoy(3), estadia: null })),
      { ...reserva, id: 820, huesped: 'Lejana', ingreso: diasDesdeHoy(20), egreso: diasDesdeHoy(23), estadia: null },
      { ...reserva, id: 821, huesped: 'Registrada', ingreso: diasDesdeHoy(0), egreso: diasDesdeHoy(4), estadia: { ingreso_en: `${diasDesdeHoy(0)}T10:00:00-03:00` } },
    ];
  });
  const lista = new PaginaListasCompactas(page, 'agenda');
  await page.setViewportSize({ width: 1440, height: 1000 });
  await lista.abrir();
  await expect(lista.resumen).toContainText('19 movimientos');
  await expect(lista.tarjetas).toHaveCount(8);
  await lista.captura(testInfo, 'agenda-desktop.png');

  // Act / Assert: paginar no pierde movimientos; los filtros vuelven a la primera página.
  await lista.siguiente.click();
  await expect(lista.resumen).toContainText('Mostrando 9 a 16');
  await lista.buscar.fill('huesped 9');
  await expect(lista.tarjetas).toHaveCount(2);
  await expect(lista.paginas).toBeHidden();
  await lista.buscar.fill('inexistente');
  await expect(lista.sinResultados).toBeVisible();
  await lista.limpiar.click();
  await expect(lista.resumen).toContainText('22 movimientos');
  await lista.periodoHoy.click();
  await lista.estado.selectOption('registrados');
  await expect(lista.tarjetas).toHaveCount(1);
  await expect(lista.tarjetas.first()).toContainText('Registrada');
  await lista.desplegar();
  await expect(lista.detalle()).toHaveAttribute('open', '');
  await page.setViewportSize({ width: 390, height: 844 });
  expect(await lista.desbordeHorizontal()).toBe(false);
  await lista.captura(testInfo, 'agenda-mobile.png');
});

test('agenda: recuperar una carga fallida borra el error anterior', async ({ page }) => {
  // Arrange: falla temporal y recuperación con la respuesta real del backend.
  await new PaginaInicioSesion(page).ingresarComo('operadora');
  let fallar = true;
  await page.route('**/operador/agenda', route => fallar
    ? route.fulfill({ status: 503, json: { error: 'Agenda temporalmente no disponible' } })
    : route.fallback());
  const lista = new PaginaListasCompactas(page, 'agenda');
  await lista.abrir();
  await expect(lista.error).toContainText('temporalmente no disponible');
  // Act.
  fallar = false;
  await lista.reintentar.click();
  // Assert.
  await expect(lista.tarjetas.first()).toBeVisible();
  await expect(lista.error).toBeEmpty();
  await expect(lista.reintentar).toBeHidden();
});

test('alojamientos: paginar, filtrar publicación y limpiar búsqueda vacía', async ({ page }, testInfo) => {
  // Arrange: trece unidades, incluyendo una sin publicar en la última página.
  await new PaginaInicioSesion(page).ingresarComo('propietaria');
  await ampliarRespuesta(page, '/unidades/mias', 'unidades', originales => Array.from({ length: 13 }, (_, i) => ({
    ...originales[0], id: 900 + i, nombre: `Cabaña ${i + 1}`, foto_principal: null,
    estado_publicacion: i === 12 ? 'borrador' : 'publicada',
  })));
  const lista = new PaginaListasCompactas(page, 'unidades');
  await page.setViewportSize({ width: 1440, height: 1000 });
  await lista.abrir();
  await expect(lista.tarjetas).toHaveCount(6);
  await lista.captura(testInfo, 'alojamientos-desktop.png');
  // Act / Assert.
  await lista.siguiente.click();
  await lista.siguiente.click();
  await expect(lista.tarjetas).toHaveCount(1);
  await expect(lista.tarjetas.first()).toContainText('Cabaña 13');
  await lista.estado.selectOption('borrador');
  await expect(lista.tarjetas).toHaveCount(1);
  await expect(lista.paginas).toBeHidden();
  await lista.buscar.fill('cabana 13');
  await expect(lista.tarjetas).toHaveCount(1);
  await lista.buscar.fill('inexistente');
  await expect(lista.sinResultados).toBeVisible();
  await lista.limpiar.click();
  await expect(lista.tarjetas).toHaveCount(6);
  await expect(lista.buscar).toBeFocused();
  await page.setViewportSize({ width: 390, height: 844 });
  expect(await lista.desbordeHorizontal()).toBe(false);
  await lista.captura(testInfo, 'alojamientos-mobile.png');
});

test('liquidaciones: el filtro conserva los totales y permite abrir el desglose', async ({ page }, testInfo) => {
  // Arrange: se usan importes reales del contrato, multiplicados solo para probar la lista.
  await new PaginaInicioSesion(page).ingresarComo('backoffice');
  const generacion = await page.request.post(URL_BACK + '/liquidaciones/generar');
  expect(generacion.ok()).toBe(true);
  await new PaginaInicioSesion(page).ingresarComo('propietaria');
  await ampliarRespuesta(page, '/liquidaciones/mias', 'liquidaciones', originales => {
    if (!originales.length) throw new Error('El seed necesita liquidaciones para esta prueba');
    return Array.from({ length: 13 }, (_, i) => ({ ...originales[0], id: 950 + i,
      estado: i === 12 ? 'pagada' : 'pendiente',
      reserva: { ...originales[0].reserva, huesped: `Huésped ${i + 1}` },
    }));
  });
  const lista = new PaginaListasCompactas(page, 'liquidaciones');
  await page.setViewportSize({ width: 1440, height: 1000 });
  await lista.abrir();
  await expect(lista.tarjetas).toHaveCount(6);
  const totales = await lista.totales.innerText();
  await lista.captura(testInfo, 'liquidaciones-desktop.png');
  // Act / Assert.
  await lista.siguiente.click();
  await expect(lista.resumen).toContainText('Mostrando 7 a 12');
  await lista.estado.selectOption('pagada');
  await expect(lista.tarjetas).toHaveCount(1);
  await expect(lista.tarjetas.first()).toContainText('Huésped 13');
  expect(await lista.totales.innerText()).toBe(totales);
  await expect(lista.detalle()).not.toHaveAttribute('open');
  await lista.desplegar();
  await expect(lista.detalle()).toContainText('Importe cobrado al huésped');
  await expect(lista.detalle()).toHaveAttribute('open', '');
  await lista.buscar.fill('nadie');
  await expect(lista.sinResultados).toBeVisible();
  await lista.buscar.fill('huesped 13');
  await expect(lista.tarjetas).toHaveCount(1);
  await page.setViewportSize({ width: 390, height: 844 });
  expect(await lista.desbordeHorizontal()).toBe(false);
  await lista.captura(testInfo, 'liquidaciones-mobile.png');
});

test('búsqueda: el orden mezcla unidades y grupos por precio o capacidad', async ({ page }) => {
  // Arrange: tres resultados con precios y capacidades deliberadamente fuera de orden.
  await page.route('**/buscar?*', async route => {
    const respuesta = await route.fetch({ url: URL_BACK + new URL(route.request().url()).pathname + new URL(route.request().url()).search });
    const datos = await respuesta.json();
    const base = datos.unidades[0];
    await route.fulfill({ response: respuesta, json: { ...datos,
      unidades: [
        { ...base, id: 901, nombre: 'Mediana', precio_total: '200000.00', capacidad: 4 },
        { ...base, id: 902, nombre: 'Económica', precio_total: '100000.00', capacidad: 2 },
      ],
      grupales: [{ id: 903, titulo: 'Grupo amplio', precio_total: '300000.00', capacidad: 10,
        localidad: base.localidad, provincia: base.provincia, noches: 3, unidades: [base, base] }],
    } });
  });
  const listado = new PaginaListado(page);
  await listado.abrir({ ingreso: diasDesdeHoy(35), egreso: diasDesdeHoy(38) });
  // Act / Assert: cambia el orden, conserva los tres destinos y sus enlaces.
  await expect(listado.resultadosOrdenados).toHaveCount(3);
  await expect(listado.resultadosOrdenados.first()).toContainText('Económica');
  await listado.orden.selectOption('precio-desc');
  await expect(listado.resultadosOrdenados.first()).toContainText('Grupo amplio');
  await expect(listado.resultadosOrdenados.last()).toContainText('Económica');
  await listado.orden.selectOption('capacidad');
  await expect(listado.resultadosOrdenados.first()).toContainText('Grupo amplio');
  await expect(listado.resultadosOrdenados.nth(1)).toContainText('Mediana');
  await expect(listado.resultadosOrdenados).toHaveCount(3);
});

test('grupales: editar abre el formulario y cancelar devuelve foco sin modificar datos', async ({ page }) => {
  // Arrange.
  await new PaginaInicioSesion(page).ingresarComo('administrador');
  const grupales = new PaginaGrupalesAdministrador(page);
  await grupales.abrir();
  await expect(grupales.tituloFormulario).toBeHidden();
  // Act.
  await grupales.editar(GRUPAL.titulo);
  // Assert: datos originales y controles siguen accesibles dentro del desplegable.
  await expect(grupales.tituloFormulario).toHaveValue(GRUPAL.titulo);
  await expect(grupales.tituloFormulario).toBeFocused();
  await expect(grupales.guardarCambios).toBeVisible();
  await grupales.tituloFormulario.fill('Edición descartada');
  await grupales.cancelarEdicion.click();
  await expect(grupales.editor).not.toHaveAttribute('open');
  await expect(grupales.abrirEditor).toBeFocused();
  await expect(grupales.grupal(GRUPAL.titulo)).toBeVisible();
});
