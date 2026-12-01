// Page Object de vistas/unidades/datos-unidad.html: los datos básicos de la unidad que edita el propietario.
// Acá solo están los horarios de entrada y salida (US "horario de check-out"); la ubicación tiene su propio
// Page Object (PaginaUbicacionUnidad), porque el formulario es largo y cada test usa lo suyo.
class PaginaDatosUnidad {
  // Guarda la página del navegador y ubica los elementos de la pantalla
  constructor(page) {
    this.page = page;
    this.horaCheckIn = page.getByLabel('Horario de check-in');
    this.horaCheckOut = page.getByLabel('Horario de check-out');
    this.botonGuardar = page.getByRole('button', { name: 'Guardar los cambios' });
    this.guardado = page.getByText('Guardamos los cambios.', { exact: true });
  }

  // Abre los datos de una unidad (la sesión del propietario ya tiene que estar iniciada)
  async abrir(unidadId) {
    await this.page.goto(`/vistas/unidades/datos-unidad.html?id=${unidadId}`);
    await this.horaCheckIn.waitFor();
  }

  // Pone el horario de salida y guarda
  async guardarHoraDeSalida(hora) {
    await this.horaCheckOut.fill(hora);
    await this.botonGuardar.click();
  }
}

module.exports = { PaginaDatosUnidad };
