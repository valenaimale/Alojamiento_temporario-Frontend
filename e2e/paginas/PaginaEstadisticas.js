// Page Object de vistas/unidades/estadisticas-unidad.html: cómo le fue a una unidad en un período (RF-12).
// Arriba, el período (desde, hasta y los atajos), que es el mismo para toda la página. Abajo, dos paneles iguales:
// el de la izquierda ("a") y el de comparar ("b").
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
    this.desde = page.locator('#periodo-desde');
    this.hasta = page.locator('#periodo-hasta');
    this.atajo = page.locator('#periodo-atajo');
    this.textoPeriodo = page.locator('#texto-periodo');
    this.errorPeriodo = page.locator('#error-periodo');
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

  selectorDeUnidad(lado) {
    return this[lado === 'a' ? 'panelA' : 'panelB'].locator('[data-unidad]');
  }

  // Lo que el panel está mostrando: o los números, o el estado vacío. Nunca los dos, y nunca ninguno:
  // si no se ve ninguno de los dos, la pantalla quedó en blanco.
  loQueMuestra(lado) {
    return this.page.locator(`#panel-${lado} [data-numeros]:not([hidden]), #panel-${lado} [data-vacio]:not([hidden])`);
  }

  // El estado vacío del panel: en el período no hubo movimiento
  vacio(lado) {
    return this[lado === 'a' ? 'panelA' : 'panelB'].locator('[data-vacio]');
  }

  // El período que quedó en la URL ({desde, hasta}): así el enlace se puede compartir o recargar
  periodoDeLaUrl() {
    const parametros = new URL(this.page.url()).searchParams;
    return { desde: parametros.get('desde'), hasta: parametros.get('hasta') };
  }

  // Escribe un período y lo aplica con "Ver estadísticas"
  async verPeriodo(desde, hasta) {
    await this.desde.fill(desde);
    await this.hasta.fill(hasta);
    await this.page.getByRole('button', { name: 'Ver estadísticas' }).click();
  }

  // Elige otra unidad en ese panel (el de comparar, por ejemplo)
  async elegirUnidad(lado, unidadId) {
    await this.selectorDeUnidad(lado).selectOption(String(unidadId));
  }
}

module.exports = { PaginaEstadisticas };
