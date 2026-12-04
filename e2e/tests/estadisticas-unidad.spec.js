// Las estadísticas de una unidad en un período (RF-12): cómo le fue en unas fechas o en una temporada, comparar con
// otra unidad (aunque no tenga temporadas), y qué pasa cuando no hay nada que mostrar. Las cuentas se prueban sin navegador (tests/estadisticas-modelo.test.cjs en el
// front y Tests\Unitarios\EstadisticasTest en el back): acá se prueba que la pantalla muestre lo que el back
// calculó, contra el back de verdad.
const { test, expect } = require('../soporte/fixtures');
const { PaginaInicioSesion } = require('../paginas/PaginaInicioSesion');
const { PaginaEstadisticas } = require('../paginas/PaginaEstadisticas');
const { URL_BACK } = require('../soporte/entorno');
const { UNIDADES, diasDesdeHoy } = require('../soporte/datos');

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

// Lo que calcula el back para una unidad, con los parámetros que se le pasen (fechas o temporada)
async function estadisticasDelBack(page, unidadId, parametros = {}) {
  const respuesta = await page.request.get(`${URL_BACK}/unidades/estadisticas?${new URLSearchParams({ id: unidadId, ...parametros })}`);
  expect(respuesta.ok(), 'el back tiene que responder las estadísticas').toBe(true);
  return respuesta.json();
}

// Una temporada de la unidad que haya tenido movimiento, con los números que calculó el back, o null si ninguna
// tuvo. Así el test compara la pantalla contra la cuenta del back en vez de contra números escritos a mano.
async function temporadaConDatos(page, unidadId) {
  const primera = await estadisticasDelBack(page, unidadId);
  for (const temporada of primera.temporadas) {
    const datos = temporada.id === primera.temporada?.id
      ? primera
      : await estadisticasDelBack(page, unidadId, { temporada_id: temporada.id });
    if (datos.estadisticas.hay_datos) {
      return { temporada, estadisticas: datos.estadisticas };
    }
  }
  return null;
}

// Lo que tiene que decir la tarjeta de la ocupación: las noches que ya pasaron o, si el período es todo futuro,
// cuántas de las que vienen ya están reservadas
function nochesPasadas(e) {
  if (e.noches_disponibles === 0) return `${e.noches_reservadas_por_venir} de ${e.noches_por_venir}`;
  return `${e.noches_ocupadas} de ${e.noches_disponibles} ${e.noches_disponibles === 1 ? 'noche' : 'noches'}`;
}

test('un enlace con la temporada muestra sus fechas y los números que calculó el back', async ({ page }) => {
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

  // Assert: es la unidad que se pidió, y el período son las fechas de esa temporada
  await expect(estadisticas.titulo).toBeVisible();
  await expect(estadisticas.nombre('a')).toHaveText(unidad.nombre);
  await expect(estadisticas.desde).toHaveValue(conDatos.temporada.fecha_inicio);
  await expect(estadisticas.hasta).toHaveValue(conDatos.temporada.fecha_fin);
  await expect(estadisticas.textoPeriodo).toContainText(`Temporada ${conDatos.temporada.nombre}`);

  // Assert: están los cinco números, y la ocupación muestra exactamente lo que contó el back
  for (const clave of ['ocupacion', 'tarifa_promedio', 'estadia_promedio', 'huespedes_recurrentes', 'cancelaciones']) {
    await expect(estadisticas.tarjeta('a', clave)).toBeVisible();
  }
  await expect(estadisticas.tarjeta('a', 'ocupacion')).toContainText(nochesPasadas(conDatos.estadisticas));
  await expect(estadisticas.panelA.getByRole('heading', { name: 'Cuándo cancelaron' })).toBeVisible();
});

test('se eligen fechas cualquiera, quedan en la URL y la pantalla muestra lo que calcula el back', async ({ page }) => {
  // Arrange
  await new PaginaInicioSesion(page).ingresarComo('propietaria');
  const unidad = await cabaniaDe(page);
  const estadisticas = new PaginaEstadisticas(page);
  await estadisticas.abrir(unidad.id);
  await expect(estadisticas.titulo).toBeVisible();
  // sin pedir nada, el back eligió un período y la pantalla lo dejó en la URL
  await expect.poll(() => estadisticas.periodoDeLaUrl().desde).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  const desde = diasDesdeHoy(-100);
  const hasta = diasDesdeHoy(-20);
  const delBack = await estadisticasDelBack(page, unidad.id, { desde, hasta });

  // Act
  await estadisticas.verPeriodo(desde, hasta);

  // Assert
  await expect.poll(() => estadisticas.periodoDeLaUrl()).toEqual({ desde, hasta });
  await expect(estadisticas.loQueMuestra('a')).toHaveCount(1);
  if (delBack.estadisticas.hay_datos) {
    await expect(estadisticas.tarjeta('a', 'ocupacion')).toContainText(nochesPasadas(delBack.estadisticas));
  } else {
    await expect(estadisticas.vacio('a')).toContainText('Todavía no hay datos en estas fechas');
  }
});

test('un período al revés se explica y no cambia lo que se está mirando', async ({ page }) => {
  // Arrange
  await new PaginaInicioSesion(page).ingresarComo('propietaria');
  const estadisticas = new PaginaEstadisticas(page);
  await estadisticas.abrir((await cabaniaDe(page)).id);
  await expect(estadisticas.titulo).toBeVisible();
  await expect.poll(() => estadisticas.periodoDeLaUrl().desde).not.toBeNull();
  const antes = estadisticas.periodoDeLaUrl();

  // Act
  await estadisticas.verPeriodo(diasDesdeHoy(10), diasDesdeHoy(1));

  // Assert
  await expect(estadisticas.errorPeriodo).toHaveText('La fecha hasta no puede ser anterior a la fecha desde');
  expect(estadisticas.periodoDeLaUrl()).toEqual(antes);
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
  const desde = diasDesdeHoy(-60);
  const hasta = diasDesdeHoy(30);
  await estadisticas.verPeriodo(desde, hasta);
  await expect.poll(() => estadisticas.periodoDeLaUrl()).toEqual({ desde, hasta });

  // Act
  await estadisticas.botonComparar.click();

  // Assert: el segundo panel mira otra unidad, no la misma
  await expect(estadisticas.panelB).toBeVisible();
  await expect(estadisticas.nombre('b')).not.toBeEmpty();
  await expect(estadisticas.nombre('b')).not.toHaveText(nombreA);
  await expect(estadisticas.loQueMuestra('b')).toHaveCount(1);
  // el período es el mismo para las dos: no se cambió al abrir el segundo panel
  expect(estadisticas.periodoDeLaUrl()).toEqual({ desde, hasta });
  // se marca a lo sumo un ganador por número (son cinco), nunca los dos paneles en la misma fila
  expect(await estadisticas.mejores.count()).toBeLessThanOrEqual(5);

  // Act: dejar de comparar
  await estadisticas.botonDejarDeComparar.click();

  // Assert
  await expect(estadisticas.panelB).toBeHidden();
  await expect(estadisticas.mejores).toHaveCount(0);
});

test('una unidad sin temporadas también se puede comparar', async ({ page }) => {
  // Arrange: el Departamento Costanera (en borrador) no tiene temporadas en los datos de ejemplo
  await new PaginaInicioSesion(page).ingresarComo('propietaria');
  const unidades = await unidadesDe(page);
  const sinTemporadas = unidades.find((u) => u.nombre === UNIDADES.borrador.nombre);
  test.skip(!sinTemporadas, 'los datos de ejemplo tienen que traer el Departamento Costanera');
  const estadisticas = new PaginaEstadisticas(page);
  await estadisticas.abrir((await cabaniaDe(page)).id);
  await expect(estadisticas.titulo).toBeVisible();
  await estadisticas.botonComparar.click();
  await expect(estadisticas.panelB).toBeVisible();

  // Act
  await estadisticas.elegirUnidad('b', sinTemporadas.id);

  // Assert: se ve el panel con lo que corresponde, y se puede dejar de comparar
  await expect(estadisticas.nombre('b')).toHaveText(sinTemporadas.nombre);
  await expect(estadisticas.loQueMuestra('b')).toHaveCount(1);
  await expect(estadisticas.botonDejarDeComparar).toBeVisible();
  await estadisticas.botonDejarDeComparar.click();
  await expect(estadisticas.panelB).toBeHidden();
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
