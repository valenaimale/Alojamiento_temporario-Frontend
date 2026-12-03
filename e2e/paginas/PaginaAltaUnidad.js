// El alta de una unidad (vistas/unidades/alta-unidad.html): datos, fotos, precio y publicación en una sola página.
class PaginaAltaUnidad {
  constructor(page) {
    this.page = page;
    this.nombre = page.getByLabel('Nombre del alojamiento');
    this.capacidad = page.getByLabel('Hasta cuántas personas');
    this.localidad = page.locator('#localidad');
    this.direccion = page.getByLabel('Dirección exacta');
    this.fotos = page.locator('#archivos-fotos');
    this.miniaturas = page.getByRole('list', {name: 'Fotos elegidas'}).getByRole('listitem');
    this.precio = page.getByLabel('Precio por noche, en pesos');
    this.listoFotos = page.locator('#listo-fotos');
    this.listoPrecio = page.locator('#listo-precio');
    this.progreso = page.locator('#progreso-alta');
    this.irALaUnidad = page.getByRole('link', {name: 'Ir a mi alojamiento'});
  }

  // Abre el alta (con la sesión del propietario ya iniciada)
  async abrir() {
    await this.page.goto('/vistas/unidades/alta-unidad.html');
    await this.localidad.locator('option', {hasText: 'Las Grutas'}).waitFor({state: 'attached'});
  }

  // Completa los datos obligatorios
  async completarDatos(nombre) {
    await this.nombre.fill(nombre);
    await this.capacidad.fill('4');
    await this.localidad.selectOption({label: 'Las Grutas'});
    await this.direccion.fill('Calle Falsa 123');
  }

  // Elige una foto chica generada en el momento (un PNG de 1×1), sin subirla
  async elegirFoto(nombre) {
    const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
    await this.fotos.setInputFiles({name: nombre, mimeType: 'image/png', buffer: png});
  }

  // Manda el formulario
  async crear() {
    await this.page.getByRole('button', {name: 'Crear alojamiento'}).click();
  }
}

module.exports = { PaginaAltaUnidad };
