// La campanita: cuando un huésped paga la seña, a la propietaria le llega "Nueva reserva" en la app.
// Al tocar el aviso la lleva a las reservas de la unidad y queda leído.
const { test, expect } = require('../soporte/fixtures');
const { PaginaInicioSesion } = require('../paginas/PaginaInicioSesion');
const { PaginaListado } = require('../paginas/PaginaListado');
const { PaginaDetalle } = require('../paginas/PaginaDetalle');
const { PaginaPago } = require('../paginas/PaginaPago');
const { Campanita } = require('../paginas/Campanita');
const { UNIDADES, diasDesdeHoy } = require('../soporte/datos');

// Reservar deja las noches ocupadas: si el CI reintenta el test, usa otras fechas (testInfo.retry)
test('a la propietaria le llega la reserva nueva a la campanita y al tocarla queda leída', async ({ page }, testInfo) => {
  // Arrange: Juan reserva la Cabaña del Mar (de Marisa) y paga la seña
  // temporada baja, después de la reserva pendiente del 40 al 45 y antes de las del pago del saldo (desde el 50)
  const desde = 46 + testInfo.retry * 2;
  await new PaginaInicioSesion(page).ingresarComo('huesped');
  await new PaginaListado(page).abrir({ ingreso: diasDesdeHoy(desde), egreso: diasDesdeHoy(desde + 2), personas: 2 });
  await new PaginaListado(page).abrirAlojamiento(UNIDADES.cabania.nombre);
  await new PaginaDetalle(page).reservar();
  const pago = new PaginaPago(page);
  await expect(pago.montoPesos).toBeVisible();
  await pago.pagarSimulado();
  await page.context().clearCookies();

  // Act: entra Marisa
  await new PaginaInicioSesion(page).ingresarComo('propietaria');
  const campanita = new Campanita(page);

  // Assert: el globito avisa y el aviso más nuevo es esa reserva, sin leer
  await expect(campanita.globito).toBeVisible();
  await campanita.abrir();
  await expect(campanita.ultimo()).toContainText(`Nueva reserva en ${UNIDADES.cabania.nombre}`);
  await expect(campanita.ultimo()).toContainText('El huésped ya pagó la seña.');
  await expect(campanita.ultimo()).toHaveClass(/sin-leer/);

  // Act: tocarla
  await campanita.ultimo().getByRole('link').click();

  // Assert: la llevó a las reservas de la unidad y, al volver a abrir la campanita, ya está leída
  await expect(page).toHaveURL(/\/vistas\/unidades\/disponibilidad-unidad\.html\?id=\d+$/);
  await campanita.abrir();
  await expect(campanita.ultimo()).toContainText(`Nueva reserva en ${UNIDADES.cabania.nombre}`);
  await expect(campanita.ultimo()).not.toHaveClass(/sin-leer/);
});

// Con Escape se cierra y el foco vuelve a la campanita
test('la campanita se cierra con Escape', async ({ page }) => {
  // Arrange
  await new PaginaInicioSesion(page).ingresarComo('huesped');
  const campanita = new Campanita(page);
  await campanita.boton.click();
  await expect(campanita.boton).toHaveAttribute('aria-expanded', 'true');

  // Act
  await page.keyboard.press('Escape');

  // Assert
  await expect(campanita.boton).toHaveAttribute('aria-expanded', 'false');
  await expect(page.getByRole('region', { name: 'Notificaciones' })).toBeHidden();
  await expect(campanita.boton).toBeFocused();
});
