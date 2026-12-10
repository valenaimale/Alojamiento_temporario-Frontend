// Page Object de la campanita del encabezado (funcionalidades/notificaciones.js), en cualquier página con menú.
class Campanita {
  // Guarda la página del navegador y ubica la campanita
  constructor(page) {
    this.page = page;
    this.boton = page.getByTestId('campanita');
    this.globito = page.getByTestId('campanita-globito');
    this.avisos = page.getByTestId('notificacion');
  }

  // Abre el panel y espera a que carguen los avisos
  async abrir() {
    await this.boton.click();
    await this.avisos.first().waitFor();
  }

  // El aviso más nuevo
  ultimo() {
    return this.avisos.first();
  }
}

module.exports = { Campanita };
