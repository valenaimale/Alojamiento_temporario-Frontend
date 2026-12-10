// Page Object de vistas/backoffice/actividad.html: el registro de eventos del backoffice, con sus filtros.
class PaginaActividad {
  // Guarda la página del navegador y ubica los elementos de la pantalla
  constructor(page) {
    this.page = page;
    this.tipo = page.getByLabel('Qué pasó');
    this.botonFiltrar = page.getByRole('button', { name: 'Filtrar' });
    this.mensaje = page.getByTestId('actividad-mensaje');
    this.filas = page.getByTestId('fila-evento');
  }

  // Entra desde el menú (la sesión del backoffice ya tiene que estar iniciada) y espera la primera fila
  async abrirDesdeElMenu() {
    await this.page.getByRole('navigation', { name: 'Principal' }).getByRole('link', { name: 'Actividad' }).click();
    await this.filas.first().waitFor();
  }

  // Elige qué pasó ("Inicio de sesión fallido"…) y filtra
  async filtrarPorTipo(titulo) {
    await this.tipo.selectOption({ label: titulo });
    await this.botonFiltrar.click();
  }
}

module.exports = { PaginaActividad };
