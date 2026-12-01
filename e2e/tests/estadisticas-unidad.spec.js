// Las estadísticas de una unidad por temporada (RF-12): cómo le fue, comparar con otra unidad, y qué pasa
// cuando no hay nada que mostrar. Las cuentas se prueban sin navegador (tests/estadisticas-modelo.test.cjs en el
// front y Tests\Unitarios\EstadisticasTest en el back): acá se prueba que la pantalla muestre lo que el back
// calculó, contra el back de verdad.
const { test, expect } = require('../soporte/fixtures');
const { PaginaInicioSesion } = require('../paginas/PaginaInicioSesion');
const { PaginaEstadisticas } = require('../paginas/PaginaEstadisticas');
const { URL_BACK } = require('../soporte/entorno');
const { UNIDADES } = require('../soporte/datos');

// Las unidades de la propietaria logueada, como se las da el back
async function unidadesDe(page) {
  const respuesta = await page.request.get(`${URL_BACK}/unidades/mias`);
  expect(respuesta.ok(), 'el back tiene que responder las unidades de la propietaria').toBe(true);
  return (await respuesta.json()).unidades;
}

// La Cabaña del Mar: es la que tiene temporadas y reservas en los datos de ejemplo
async function cabaniaDe(page) {
  const unidad = (await unidadesDe(page)).find((u) => u.nombre === UNIDADES.cabania.nombre);
  expect(unidad, 'los datos de ejemplo tienen que traer la Cabaña del Mar').toBeTruthy();
  return unidad;
}

// Una temporada de la unidad que haya tenido movimiento, con los números que calculó el back, o null si ninguna
// tuvo. Así el test compara la pantalla contra la cuenta del back en vez de contra números escritos a mano.
async function temporadaConDatos(page, unidadId) {
  const pedir = async (temporadaId) => {
    const url = `${URL_BACK}/unidades/estadisticas?id=${unidadId}` + (temporadaId ? `&temporada_id=${temporadaId}` : '');
    const respuesta = await page.request.get(url);
    expect(respuesta.ok(), 'el back tiene que responder las estadísticas').toBe(true);
    return respuesta.json();
  };

  const primera = await pedir(null);
  for (const temporada of primera.temporadas) {
    const datos = temporada.id === primera.temporada?.id ? primera : await pedir(temporada.id);
    if (datos.estadisticas?.hay_datos) {
      return { temporada, estadisticas: datos.estadisticas };
    }
  }
  return null;
}

test('la pantalla muestra los números que calculó el back para esa temporada', async ({ page }) => {
  // Arrange
  await new PaginaInicioSesion(page).ingresarComo('propietaria');
  const unidad = await cabaniaDe(page);
  const conDatos = await temporadaConDatos(page, unidad.id);
  test.skip(conDatos === null, 'ninguna temporada de la unidad de ejemplo tuvo movimiento');
  const estadisticas = new PaginaEstadisticas(page);

  // Act
  await page.goto(
    `/vistas/unidades/estadisticas-unidad.html?id=${unidad.id}&temporada_id=${conDatos.temporada.id}`,
  );

  // Assert: es la unidad y la temporada que se pidieron
  await expect(estadisticas.titulo).toBeVisible();
  await expect(estadisticas.nombre('a')).toHaveText(unidad.nombre);
  await expect(estadisticas.selectorDeTemporada('a')).toHaveValue(String(conDatos.temporada.id));

  // Assert: están los cinco números, y la ocupación muestra exactamente lo que contó el back
  for (const clave of ['ocupacion', 'tarifa_promedio', 'estadia_promedio', 'huespedes_recurrentes', 'cancelaciones']) {
    await expect(estadisticas.tarjeta('a', clave)).toBeVisible();
  }
  const { noches_ocupadas: ocupadas, noches_disponibles: disponibles } = conDatos.estadisticas;
  await expect(estadisticas.tarjeta('a', 'ocupacion')).toContainText(
    `${ocupadas} de ${disponibles} ${disponibles === 1 ? 'noche' : 'noches'}`,
  );
  await expect(estadisticas.panelA.getByRole('heading', { name: 'Cuándo cancelaron' })).toBeVisible();
});

test('la temporada que se está mirando queda en la URL, para poder compartirla', async ({ page }) => {
  // Arrange
  await new PaginaInicioSesion(page).ingresarComo('propietaria');
  const estadisticas = new PaginaEstadisticas(page);
  await estadisticas.abrir((await cabaniaDe(page)).id);
  await expect(estadisticas.titulo).toBeVisible();

  // Assert: sin pedir ninguna, el back eligió una y la pantalla la dejó en la URL
  const elegida = estadisticas.temporadaDeLaUrl();
  expect(elegida).toMatch(/^\d+$/);
  await expect(estadisticas.selectorDeTemporada('a')).toHaveValue(elegida);

  // Act: elegir otra temporada
  const temporadas = await estadisticas.selectorDeTemporada('a').locator('option')
    .evaluateAll((opciones) => opciones.map((o) => o.value));
  test.skip(temporadas.length < 2, 'la unidad de ejemplo tiene una sola temporada');
  const otra = temporadas.find((valor) => valor !== elegida);
  await estadisticas.elegirTemporada('a', otra);

  // Assert: cambió la URL y la pantalla muestra una de las dos cosas (los números, o que esa temporada no
  // tuvo movimiento). Si no se viera ninguna, la pantalla habría quedado en blanco.
  await expect.poll(() => estadisticas.temporadaDeLaUrl()).toBe(otra);
  await expect(estadisticas.loQueMuestra('a')).toHaveCount(1);
});

test('comparar con otra unidad abre un segundo panel y marca cuál anduvo mejor', async ({ page }) => {
  // Arrange
  await new PaginaInicioSesion(page).ingresarComo('propietaria');
  const unidades = await unidadesDe(page);
  test.skip(unidades.length < 2, 'comparar necesita que la propietaria tenga al menos dos unidades');
  const estadisticas = new PaginaEstadisticas(page);
  await estadisticas.abrir((await cabaniaDe(page)).id);
  await expect(estadisticas.titulo).toBeVisible();
  const nombreA = await estadisticas.nombre('a').innerText();

  // Act
  await estadisticas.botonComparar.click();

  // Assert: el segundo panel mira otra unidad, no la misma
  await expect(estadisticas.panelB).toBeVisible();
  await expect(estadisticas.nombre('b')).not.toBeEmpty();
  await expect(estadisticas.nombre('b')).not.toHaveText(nombreA);
  // se marca a lo sumo un ganador por número (son cinco), nunca los dos paneles en la misma fila
  expect(await estadisticas.mejores.count()).toBeLessThanOrEqual(5);

  // Act: dejar de comparar
  await estadisticas.botonDejarDeComparar.click();

  // Assert
  await expect(estadisticas.panelB).toBeHidden();
  await expect(estadisticas.mejores).toHaveCount(0);
});

test('una unidad que no es suya no muestra números ni una pantalla en blanco', async ({ page }) => {
  // Arrange: un id que para esta sesión "no existe", así nadie averigua datos ajenos probando números
  await new PaginaInicioSesion(page).ingresarComo('propietaria');
  const mias = (await unidadesDe(page)).map((u) => u.id);
  const estadisticas = new PaginaEstadisticas(page);

  // Act
  await estadisticas.abrir(Math.max(...mias) + 1000);

  // Assert: el error se ve (no queda escondido dentro del panel) y no se muestra ningún número
  await expect(estadisticas.error).toHaveText(/No encontramos esa unidad/);
  await expect(estadisticas.tarjeta('a', 'ocupacion')).toHaveCount(0);
});
