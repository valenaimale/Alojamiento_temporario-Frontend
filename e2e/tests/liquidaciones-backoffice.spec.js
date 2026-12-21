// Las liquidaciones del backoffice: generarlas y pagarlas a mano, sin esperar al cron de cada 10 minutos.
// Los datos de ejemplo traen tres estadías terminadas sin liquidar (una por cada caso de la cuenta); el firmador
// del back de prueba es el simulado, así que "pagar" no manda nada a ninguna red.
const { test, expect } = require('../soporte/fixtures');
const { PaginaInicioSesion } = require('../paginas/PaginaInicioSesion');
const { PaginaLiquidacionesBackoffice } = require('../paginas/PaginaLiquidacionesBackoffice');
const { USUARIOS, UNIDADES } = require('../soporte/datos');

// Juan se alojó en la Cabaña del Mar (autogestión de Marisa, con su billetera cargada): es la que se paga acá
const CABANIA = [UNIDADES.cabania.nombre, USUARIOS.huesped.nombre];

test('el backoffice genera las liquidaciones y paga una en el momento', async ({ page }) => {
  // Arrange
  await new PaginaInicioSesion(page).ingresarComo('backoffice');
  const liquidaciones = new PaginaLiquidacionesBackoffice(page);
  await liquidaciones.abrir();

  // Act: generar
  await liquidaciones.botonGenerar.click();

  // Assert: se generaron y ya no queda ninguna reserva esperando
  await expect(liquidaciones.mensaje).toContainText(/Se liquidaron \d+ estadías|No había estadías sin liquidar/);
  await expect(liquidaciones.sinLiquidar).toHaveText('No hay reservas esperando su liquidación.');
  const fila = liquidaciones.fila(...CABANIA);
  await expect(liquidaciones.situacion(fila)).toHaveText(/Para pagar|Pagada/);

  // Act: pagar (si un reintento del test ya la pagó, el paso se saltea)
  if (await liquidaciones.botonPagar(fila).count() > 0) {
    await liquidaciones.botonPagar(fila).click();
    await expect(liquidaciones.mensaje).toContainText('Liquidación pagada');
  }

  // Assert: quedó pagada y ya no tiene el botón
  await expect(liquidaciones.situacion(fila)).toHaveText('Pagada');
  await expect(liquidaciones.botonPagar(fila)).toHaveCount(0);
});

test('desde una liquidación se abre el comprobante y "Volver" regresa al backoffice', async ({ page }) => {
  // Arrange
  await new PaginaInicioSesion(page).ingresarComo('backoffice');
  const liquidaciones = new PaginaLiquidacionesBackoffice(page);
  await liquidaciones.abrir();
  await liquidaciones.botonGenerar.click();   // es idempotente: si ya estaban generadas no cambia nada
  const fila = liquidaciones.fila(...CABANIA);
  await expect(fila).toBeVisible();

  // Act
  await fila.getByRole('link', { name: /^Ver el comprobante/ }).click();
  await expect(page.getByRole('button', { name: 'Imprimir' })).toBeVisible();   // aparece cuando el comprobante cargó
  await page.getByRole('link', { name: 'Volver', exact: true }).click();

  // Assert
  await expect(page).toHaveURL(/\/vistas\/backoffice\/liquidaciones\.html$/);
});

// Una cancelación por saldo impago: el huésped pagó la seña ($4), se le devolvió una parte ($1,20) y se reparte el resto
const CANCELADA = {
  id: 21, estado: 'pagada', situacion: 'pagada', motivo: 'cancelacion',
  creado_en: '2026-12-21T15:00:00Z', liquidada_en: '2026-12-21T15:05:00Z', transaccion: null,
  reserva: {
    id: 40, estado: 'cancelada', ingreso: '2026-12-27', egreso: '2026-12-28', noches: 1, personas: 2, importe_total: '20.00',
    huesped: 'Juan Pérez', extiende_reserva_id: null, cambio_de_reserva_id: null,
    unidad: { id: 9, nombre: 'La casa de Trini 3', localidad: 'Villa Gesell', provincia: 'Buenos Aires' },
  },
  propietario: 'Marisa Gómez', administrador: 'Silvina Ortiz',
  pagado_huesped: '4.00', devuelto_huesped: '1.20', importe_cobrado: '2.80',
  importe_propietario: '2.17', comision_administrador: '0.42', comision_plataforma: '0.21', excepcion: '0.00',
  faltante: null, faltan_billeteras: [],
};

test('una cancelación muestra lo que pagó el huésped, lo que se le devolvió y lo que se reparte', async ({ page }) => {
  // Arrange: armar una cancelación liquidada en la base pide todo el circuito de pago y devolución en la red
  await new PaginaInicioSesion(page).ingresarComo('backoffice');
  await page.route('**/backoffice/liquidaciones', (ruta) => ruta.fulfill({ json: { liquidaciones: [CANCELADA], sin_liquidar: 0 } }));
  const liquidaciones = new PaginaLiquidacionesBackoffice(page);

  // Act
  await liquidaciones.abrir();

  // Assert: con la devolución, la fila cierra ($4 = $1,20 devueltos + $2,80 que se reparten)
  const fila = liquidaciones.fila('La casa de Trini 3', 'Juan Pérez');
  await expect(page.getByRole('columnheader', { name: 'Pagó el huésped' })).toBeVisible();
  await expect(fila).toContainText('4,00');
  await expect(fila.getByTestId('detalle-pago')).toHaveText([/^Devuelto al huésped: .*1,20$/, /^Se reparte: .*2,80$/]);
});
