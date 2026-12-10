// Page Object de vistas/backoffice/estado-sistema.html: la salud de la API, la base, los crons y los backups.
class PaginaEstadoSistema {
  // Guarda la página del navegador y ubica los elementos de la pantalla
  constructor(page) {
    this.page = page;
    this.api = page.getByTestId('estado-api');
    this.base = page.getByTestId('estado-base');
    this.tareas = page.getByTestId('estado-tareas');
    this.negocio = page.getByTestId('estado-negocio');
    this.workflows = page.getByTestId('estado-workflows');
    this.disponibilidad = page.getByTestId('estado-disponibilidad');
    this.replicas = page.getByTestId('estado-replicas');
    this.botonReplicas = page.getByRole('button', { name: 'Probar réplicas' });
  }

  // Entra desde el menú (la sesión del backoffice ya tiene que estar iniciada) y espera a que cargue el estado
  async abrirDesdeElMenu() {
    await this.page.getByRole('navigation', { name: 'Principal' }).getByRole('link', { name: 'Estado del sistema' }).click();
    await this.api.waitFor();
  }

  // La tarjeta de un workflow de GitHub ("backup-bd.yml"…)
  workflow(archivo) {
    return this.workflows.locator(`[data-workflow="${archivo}"]`);
  }

  // La tarjeta de un grupo de tareas ("frecuentes" o "diarias")
  grupo(nombre) {
    return this.tareas.locator(`[data-grupo="${nombre}"]`);
  }
}

module.exports = { PaginaEstadoSistema };
