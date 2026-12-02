// Page Object de vistas/unidades/temporadas-unidad.html: "Calendario y precios" de una unidad, la pantalla a la que
// lleva "Administrar" → "Calendario y precios" (precios, reservas, bloqueos y los calendarios de Booking y Airbnb).
class PaginaCalendarioUnidad {
  // Guarda la página del navegador y ubica los elementos de la pantalla
  constructor(page) {
    this.page = page;
    this.diasDelMes = page.locator('#dias-del-mes');
    this.errorDeCarga = page.locator('#mensaje-error');
    this.errorDelCalendario = page.locator('#error-calendario');
    this.seccionCalendarios = page.locator('#seccion-calendarios');
  }

  // Abre el calendario de la unidad (la sesión ya tiene que estar iniciada)
  async abrir(unidadId) {
    await this.page.goto(`/vistas/unidades/temporadas-unidad.html?id=${unidadId}`);
  }

  // Despliega la sección de los calendarios de Booking y Airbnb
  async verCalendariosExternos() {
    await this.seccionCalendarios.locator('summary').click();
  }

  // El formulario para conectar un calendario iCal
  formularioCalendario() {
    return this.seccionCalendarios.getByRole('button', { name: 'Conectar calendario' });
  }
}

module.exports = { PaginaCalendarioUnidad };
