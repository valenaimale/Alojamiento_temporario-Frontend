// Page Object de vistas/reservas/mis-reservas.html: las reservas del huésped, con su estado y sus pagos.
class PaginaMisReservas {
  // Guarda la página del navegador y ubica los elementos de la pantalla
  constructor(page) {
    this.page = page;
    this.tarjetas = page.getByTestId('tarjeta-reserva');
    this.botonHistorial = page.getByRole('button', { name: /Historial/ });
  }

  // Abre Mis reservas (la sesión ya tiene que estar iniciada)
  async abrir() {
    await this.page.goto('/vistas/reservas/mis-reservas.html');
  }

  // Cambia al filtro Historial (las reservas terminadas, canceladas o vencidas)
  async verHistorial() {
    await this.botonHistorial.click();
  }

  // Las tarjetas que se ven con ese estado ("Finalizada", "Confirmada", ...)
  tarjetasConEstado(texto) {
    return this.tarjetas.filter({ has: this.page.getByTestId('estado-reserva').getByText(texto, { exact: true }) });
  }

  // La tarjeta de una reserva, por su id
  tarjeta(reservaId) {
    return this.page.locator(`[data-testid="tarjeta-reserva"][data-reserva-id="${reservaId}"]`);
  }

  // Consulta las fechas nuevas desde la tarjeta que corresponde a la reserva.
  async cotizarFechas(id, ingreso, egreso) {
    const tarjeta = this.tarjeta(id);
    await tarjeta.getByText('Modificar fechas', {exact: true}).click();
    await tarjeta.getByLabel('Nuevo ingreso').fill(ingreso);
    await tarjeta.getByLabel('Nuevo egreso').fill(egreso);
    await tarjeta.getByRole('button', {name: 'Consultar diferencia'}).click();
  }

  // Muestra los importes de la cotización antes de autorizar un cambio.
  resumenCambio(id) {
    return this.tarjeta(id).getByTestId('cotizacion-cambio-fechas');
  }

  // Una línea de la cuenta de la cotización: 'pagado', 'retencion', 'a_pagar_ahora' o 'saldo_nuevo'
  lineaCambio(id, campo) {
    return this.resumenCambio(id).locator(`[data-campo="${campo}"] dd`);
  }

  // El enlace a la ayuda del cambio de fechas, dentro de "Modificar fechas"
  ayudaCambio(id) {
    return this.tarjeta(id).getByRole('link', {name: 'Todo lo que necesitás saber sobre la modificación de fechas'});
  }

  async abrirCambio(id) { await this.tarjeta(id).getByText('Modificar fechas', {exact: true}).click(); }
  egresoCambio(id) { return this.tarjeta(id).getByLabel('Nuevo egreso'); }
  ingresoCambio(id) { return this.tarjeta(id).getByLabel('Nuevo ingreso'); }
  estadoCambio(id) { return this.tarjeta(id).getByTestId('estado-cambio-fechas'); }
  accionPago(id) { return this.tarjeta(id).getByTestId('accion-pago-reserva'); }
  accionPagoDelGrupo(id) { return this.grupo(id).getByTestId('accion-pago-grupo'); }
  controlCambio(id) { return this.tarjeta(id).getByText('Modificar fechas', {exact: true}); }
  pagarCambio(id) { return this.tarjeta(id).getByRole('link', {name: 'Pagar el cambio'}); }
  actualizarCambio(id) { return this.tarjeta(id).getByRole('link', {name: 'Actualizar Mis reservas'}); }
  botonConfirmarCambio(id) { return this.tarjeta(id).getByRole('button', {name: 'Confirmar cambio', exact: true}); }

  // Confirma una reducción cuya cotización indica que no hay pago adicional.
  async confirmarCambioSinPago(id) {
    await this.tarjeta(id).getByRole('button', {name: 'Confirmar cambio', exact: true}).click();
  }

  // Confirma la cotización positiva para pasar al pago de la reserva vinculada.
  async confirmarCambioConPago(id) {
    await this.tarjeta(id).getByRole('button', {name: 'Confirmar y pasar al pago'}).click();
  }

  // El estado de la reserva ("Confirmada", "Pendiente de pago", ...)
  estado(reservaId) {
    return this.tarjeta(reservaId).getByTestId('estado-reserva');
  }

  // El estado de sus pagos ("Pago: Saldo pendiente", ...)
  estadoPago(reservaId) {
    return this.tarjeta(reservaId).getByTestId('estado-pago-reserva');
  }

  // La tarjeta de una reserva grupal (US4.4), por el id del grupo: adentro están las tarjetas de sus unidades
  grupo(grupoId) {
    return this.page.locator(`[data-testid="tarjeta-grupo"][data-grupo-id="${grupoId}"]`);
  }

  // Cada unidad del grupo dispone de su propio control de fechas si el back lo habilita.
  controlesCambioDelGrupo(grupoId) {
    return this.grupo(grupoId).getByTestId('tarjeta-reserva').getByText('Modificar fechas', {exact: true});
  }

  // La tarjeta de una unidad dentro de un grupo, por el nombre de la unidad
  unidadDelGrupo(grupoId, nombre) {
    return this.grupo(grupoId).getByTestId('tarjeta-reserva')
      .filter({ has: this.page.getByRole('link', { name: nombre, exact: true }) });
  }

  // Cancela una unidad de un grupo, confirmando en el diálogo
  async cancelarUnidadDelGrupo(grupoId, nombre) {
    const unidad = this.unidadDelGrupo(grupoId, nombre);
    await unidad.getByText('Importes y opciones').click();
    await unidad.getByRole('button', { name: `Cancelar reserva en ${nombre}` }).click();
    await this.page.getByRole('alertdialog').getByRole('button', { name: 'Cancelar reserva' }).click();
  }

  // Toca el botón de pago de la tarjeta ("Pagar la seña", "Pagar el saldo", ...): lleva a la pantalla de pago
  async irAPagar(reservaId) {
    await this.tarjeta(reservaId).getByTestId('accion-pago-reserva').click();
  }
}

module.exports = { PaginaMisReservas };
