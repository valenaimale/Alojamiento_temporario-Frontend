// Page Object de vistas/unidades/estadisticas-unidad.html: cómo le fue a una unidad en cada temporada (RF-12).
// La pantalla tiene dos paneles iguales: el de la izquierda ("a") y el de comparar ("b").
class PaginaEstadisticas {
  // Guarda la página del navegador y ubica los elementos de la pantalla
  constructor(page) {
    this.page = page;
    this.titulo = page.getByRole('heading', { name: 'Estadísticas', level: 1 });
    this.panelA = page.locator('#panel-a');
    this.panelB = page.locator('#panel-b');
    this.botonComparar = page.getByRole('button', { name: 'Comparar con otra unidad' });
    this.botonDejarDeComparar = page.getByRole('button', { name: 'Dejar de comparar' });
    this.error = page.locator('#mensaje-error');
    this.mejores = page.locator('.aclaracion-mejor');
  }

  // Abre las estadísticas de una unidad (la sesión ya tiene que estar iniciada)
  async abrir(unidadId) {
    await this.page.goto(`/vistas/unidades/estadisticas-unidad.html?id=${unidadId}`);
  }

  // El nombre de la unidad que mira ese panel ("a" o "b")
  nombre(lado) {
    return this[lado === 'a' ? 'panelA' : 'panelB'].locator('[data-nombre]');
  }

  // La tarjeta de un número: ocupacion, tarifa_promedio, estadia_promedio, huespedes_recurrentes, cancelaciones
  tarjeta(lado, clave) {
    return this[lado === 'a' ? 'panelA' : 'panelB'].locator(`.tarjeta-numero[data-clave="${clave}"]`);
  }

  selectorDeTemporada(lado) {
    return this[lado === 'a' ? 'panelA' : 'panelB'].locator('[data-temporada]');
  }

  selectorDeUnidad(lado) {
    return this[lado === 'a' ? 'panelA' : 'panelB'].locator('[data-unidad]');
  }

  // Lo que el panel está mostrando: o los números, o el estado vacío. Nunca los dos, y nunca ninguno:
  // si no se ve ninguno de los dos, la pantalla quedó en blanco.
  loQueMuestra(lado) {
    return this.page.locator(`#panel-${lado} [data-numeros]:not([hidden]), #panel-${lado} [data-vacio]:not([hidden])`);
  }

  // El estado vacío del panel (ni temporadas cargadas, ni movimiento en la temporada)
  vacio(lado) {
    return this[lado === 'a' ? 'panelA' : 'panelB'].locator('[data-vacio]');
  }

  // La temporada que quedó en la URL: así el enlace se puede compartir o recargar sin perder lo que se mira
  temporadaDeLaUrl() {
    return new URL(this.page.url()).searchParams.get('temporada_id');
  }

  // Elige otra temporada en ese panel y espera a que se dibuje
  async elegirTemporada(lado, valor) {
    await this.selectorDeTemporada(lado).selectOption(valor);
    await this.page.waitForFunction(
      ([seleccion, esperado]) => document.querySelector(seleccion).value === esperado,
      [`#panel-${lado} [data-temporada]`, String(valor)],
    );
  }
}

module.exports = { PaginaEstadisticas };
