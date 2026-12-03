// Los formularios muestran sus propios mensajes de error, con el estilo de HayLugar, en lugar del globito del
// navegador ("Rellene este campo"). Lo hace funcionalidades/interfaz.js, que cargan todas las páginas.
const { test, expect } = require('../soporte/fixtures');
const { PaginaRegistro } = require('../paginas/PaginaRegistro');

// Cuenta los avisos del navegador que NO se cancelaron: si alguno queda sin cancelar, aparece el globito nativo.
// Se escucha en cada campo (fase del propio campo), que corre después del manejador de captura de interfaz.js.
async function contarGlobitosDelNavegador(page) {
  await page.evaluate(() => {
    window.globitosSinCancelar = 0;
    document.querySelectorAll('input, select, textarea').forEach(campo => campo.addEventListener('invalid', evento => {
      if (!evento.defaultPrevented) window.globitosSinCancelar++;
    }));
  });
}

// Enviar el registro vacío muestra mensajes en castellano, uno por campo, y el cursor va al primero
test('el registro vacío muestra mensajes propios y no el globito del navegador', async ({ page }) => {
  // Arrange
  const registro = new PaginaRegistro(page);
  await registro.abrir('propietario');
  await contarGlobitosDelNavegador(page);

  // Act
  await registro.botonRegistrarme.click();

  // Assert
  await expect(registro.nombre).toBeFocused();
  await expect(registro.nombre).toHaveAttribute('aria-invalid', 'true');
  await expect(page.locator('label', { has: registro.nombre }).locator('+ .campo-error')).toHaveText('Completá este campo');
  // las dos opciones de "¿Cobrás IVA?" comparten un solo mensaje
  await expect(page.locator('fieldset', { hasText: '¿Cobrás IVA?' }).locator('.campo-error')).toHaveText(['Elegí una opción']);
  expect(await page.evaluate(() => window.globitosSinCancelar)).toBe(0);
});

// Un formato mal escrito explica qué se espera, y el error se va solo al corregirlo
test('un mail mal escrito explica el formato y el error se borra al corregirlo', async ({ page }) => {
  // Arrange
  const registro = new PaginaRegistro(page);
  await registro.abrir('huesped');
  await registro.nombre.fill('Sofía Acosta');
  await registro.dni.fill('30123456');
  await registro.mail.fill('sofia.acosta');
  const error = page.locator('label', { has: registro.mail }).locator('+ .campo-error');

  // Act
  await registro.botonRegistrarme.click();

  // Assert
  await expect(error).toHaveText('Escribí un mail válido, por ejemplo nombre@mail.com');
  await expect(registro.mail).toHaveAccessibleName('Mail'); // el mensaje no se mete en el nombre del campo
  await registro.mail.fill('sofia.acosta@mail.com');
  await expect(error).toBeHidden();
  await expect(registro.mail).not.toHaveAttribute('aria-invalid', 'true');
});
