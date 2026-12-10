// La pantalla Actividad del backoffice: el registro de quién hizo qué y cuándo. Acá se prueba con los inicios de
// sesión (los genera el mismo test); la historia de las reservas y las cancelaciones automáticas la prueba el back.
const { test, expect } = require('../soporte/fixtures');
const { PaginaInicioSesion } = require('../paginas/PaginaInicioSesion');
const { PaginaActividad } = require('../paginas/PaginaActividad');
const { USUARIOS } = require('../soporte/datos');

test('el backoffice ve el intento fallido de entrar, filtra por tipo y abre la actividad de la cuenta', async ({ page }) => {
  // Arrange: un intento con la contraseña equivocada y después la entrada de verdad
  const inicio = new PaginaInicioSesion(page);
  await inicio.abrir();
  await inicio.ingresar(USUARIOS.backoffice.mail, 'no-es-la-contraseña');
  await expect(inicio.error).toBeVisible();
  await inicio.ingresarComo('backoffice');
  const actividad = new PaginaActividad(page);
  await actividad.abrirDesdeElMenu();

  // Act: filtrar los inicios de sesión fallidos
  await actividad.filtrarPorTipo('Inicio de sesión fallido');

  // Assert: el más nuevo es el de recién, sin sesión, con el motivo y la cuenta afectada; el filtro queda en la URL
  await expect(page).toHaveURL(/tipo=cuenta\.inicio_sesion_fallido/);
  const fallido = actividad.filas.first();
  await expect(fallido).toContainText('Inicio de sesión fallido');
  await expect(fallido).toContainText('Motivo: contraseña incorrecta');
  await expect(fallido).toContainText('Sin sesión iniciada');

  // Act: desde la cuenta afectada, "Ver su actividad"
  await fallido.getByRole('link', { name: USUARIOS.backoffice.nombre }).click();
  await page.getByRole('link', { name: 'Ver su actividad' }).click();

  // Assert: lo último que hizo es entrar, con su nombre y su rol
  await expect(page).toHaveURL(/usuario_id=\d+/);
  const ultimo = actividad.filas.first();
  await expect(ultimo).toContainText('Inició sesión');
  await expect(ultimo).toContainText(`${USUARIOS.backoffice.nombre} (Backoffice)`);
  await expect(ultimo).toContainText('Con contraseña');
});
