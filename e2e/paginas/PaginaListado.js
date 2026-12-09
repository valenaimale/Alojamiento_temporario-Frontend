// Page Object de vistas/alojamientos/listado.html: los resultados de una búsqueda.
class PaginaListado {
  // Guarda la página del navegador y ubica los elementos de la pantalla
  constructor(page) {
    this.page = page;
    this.enlacesMapa = page.getByRole('list', { name: 'Alojamientos en el mapa' }).getByRole('link');
    this.resumen = page.getByTestId('resumen-busqueda');
    this.tarjetas = page.getByTestId('tarjeta-alojamiento');
    this.tarjetasGrupales = page.getByTestId('tarjeta-grupal');   // las reservas grupales (US4.4)
    this.orden = page.getByLabel('Ordenar alojamientos', { exact: true });
    this.resultadosOrdenados = page.locator('#resultados > li');
    // El título cambia al terminar: "N alojamientos disponibles", "Busquemos otras fechas" o, si el back falló, "Alojamientos"
    this.titulo = page.getByRole('heading', { level: 1 });
    this.botonReintentar = page.getByRole('button', { name: 'Reintentar' });
    this.estadoZona = page.getByTestId('estado-zona');   // qué zona se está buscando en el mapa
    this.mapa = page.getByTestId('mapa-listado');   // el mapa fijo a la derecha (solo con destino o zona)
    this.pines = page.getByTestId('pin-precio');   // un pin con el precio por alojamiento ubicado
  }

  // Si la búsqueda terminó bien, con o sin resultados (un error del back deja el título "Alojamientos")
  busquedaTerminada() {
    return this.page.getByRole('heading', { level: 1, name: /alojamientos? disponibles?$|^Busquemos otras fechas$/ });
  }

  // Abre el detalle del primer resultado y devuelve su nombre
  async abrirPrimerAlojamiento() {
    const enlace = this.tarjetas.first().getByRole('link');
    const nombre = (await enlace.textContent()).trim();
    await enlace.click();
    return nombre;
  }

  // Abre los resultados de una búsqueda directamente por la URL, como si viniera del buscador
  async abrir({ ingreso, egreso, personas = 2, localidadId = '' }) {
    const busqueda = new URLSearchParams({ ingreso, egreso, personas: String(personas), localidad_id: String(localidadId) });
    await this.page.goto(`/vistas/alojamientos/listado.html?${busqueda}`);
  }

  // Busca cerca de la ubicación del navegador (el test la fija antes con setGeolocation), desde el aviso sin destino
  async buscarCercaDeMi() {
    await this.page.getByRole('button', { name: 'Ver cerca de mí' }).click();
  }

  // Acerca el mapa con la rueda del mouse (como un huésped): después aparece "Buscar en esta zona"
  async acercarMapaConLaRueda() {
    await this.mapa.hover();
    await this.page.mouse.wheel(0, -300);
  }

  // Busca solo en lo que se ve del mapa (búsqueda por cercanía)
  async buscarEnEstaZona() {
    await this.page.getByRole('button', { name: 'Buscar en esta zona' }).click();
  }

  // Pasa el mapa a pantalla completa (o sale de ella)
  async pantallaCompleta() {
    await this.page.getByRole('button', { name: /pantalla completa/ }).click();
  }

  // Saca la zona y vuelve a la búsqueda sin cercanía
  async quitarZona() {
    await this.page.getByRole('button', { name: 'Quitar zona' }).click();
  }

  // La tarjeta del alojamiento con ese nombre
  tarjeta(nombre) {
    return this.tarjetas.filter({ has: this.page.getByRole('link', { name: nombre, exact: true }) });
  }

  // La tarjeta de la reserva grupal con ese título
  tarjetaGrupal(titulo) {
    return this.tarjetasGrupales.filter({ has: this.page.getByRole('link', { name: titulo, exact: true }) });
  }

  // Abre el detalle de la reserva grupal con ese título (lleva las mismas fechas y personas)
  async abrirGrupal(titulo) {
    await this.tarjetaGrupal(titulo).getByRole('link', { name: titulo, exact: true }).click();
  }

  // Abre el detalle del alojamiento con ese nombre (lleva las mismas fechas y personas)
  async abrirAlojamiento(nombre) {
    await this.tarjeta(nombre).getByRole('link', { name: nombre, exact: true }).click();
  }
}

module.exports = { PaginaListado };
