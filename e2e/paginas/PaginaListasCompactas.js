// Controles compartidos por las listas largas de agenda, alojamientos y liquidaciones.
// Los selectores quedan en el Page Object, también los usados para comprobar el diseño.
class PaginaListasCompactas {
  constructor(page, tipo) {
    this.page = page;
    const opciones = {
      agenda: ['homes/index-operador.html', 'buscar-agenda', 'estado-agenda', 'resumen-agenda', 'paginacion-agenda', '[data-testid="movimiento-agenda"]'],
      unidades: ['homes/index-propietario.html', 'buscar-unidades', 'estado-unidades', 'cantidad-unidades', 'paginas-unidades', '#lista-unidades > li'],
      liquidaciones: ['liquidaciones/mis-liquidaciones.html', 'buscar-liquidaciones', 'estado-liquidaciones', 'cantidad-liquidaciones', 'paginas-liquidaciones', '#lista-liquidaciones > li'],
    };
    const [ruta, buscar, estado, resumen, paginas, tarjetas] = opciones[tipo];
    this.ruta = '/vistas/' + ruta;
    this.buscar = page.locator('#' + buscar);
    this.estado = page.locator('#' + estado);
    this.resumen = page.locator('#' + resumen);
    this.paginas = page.locator('#' + paginas);
    this.siguiente = this.paginas.getByRole('button', { name: 'Siguiente' });
    this.anterior = this.paginas.getByRole('button', { name: 'Anterior' });
    this.tarjetas = page.locator(tarjetas);
    this.error = page.locator('#mensaje-error');
    this.reintentar = page.getByRole('button', { name: /Reintentar/ });
    this.periodoTodos = page.getByRole('button', { name: 'Todos', exact: true });
    this.periodoHoy = page.getByRole('button', { name: 'Hoy', exact: true });
    this.tipoMovimiento = page.getByLabel('Movimiento', { exact: true });
    this.limpiar = page.getByRole('button', { name: /Limpiar filtros|Ver todos los movimientos/ });
    this.sinResultados = page.getByText(/No hay (movimientos|alojamientos|liquidaciones) con (estos|esos) filtros/);
    this.totales = page.locator('#resumen-liquidaciones');
  }

  async abrir() { await this.page.goto(this.ruta); }
  detalle(indice = 0) { return this.tarjetas.nth(indice).locator('details'); }
  async desplegar(indice = 0) { await this.detalle(indice).locator('summary').click(); }
  async desbordeHorizontal() {
    return this.page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
  }
  async captura(testInfo, nombre) {
    await this.page.screenshot({ path: testInfo.outputPath(nombre), fullPage: true });
  }
}

module.exports = { PaginaListasCompactas };
