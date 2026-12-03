// Mis liquidaciones del propietario: el desglose de cada liquidación tiene que cerrar. Cuidaba un bug: si el
// propietario le devolvió algo al huésped de su parte (la excepción, #65 del back), el desglose no lo mostraba y la
// cuenta no daba: $900 − $55,79 − $74,38 no es "Te queda $369,83". El comprobante sí lo mostraba.
const { test, expect } = require('../soporte/fixtures');
const { PaginaInicioSesion } = require('../paginas/PaginaInicioSesion');

// Una liquidación de una cancelación con excepción, con los importes de la prueba en producción (reserva 31)
const CON_EXCEPCION = {
  id: 11, estado: 'pagada', motivo: 'cancelacion', creado_en: '2026-12-03T15:00:00Z', liquidada_en: '2026-12-03T15:05:00Z',
  transaccion: null,
  reserva: {
    id: 31, ingreso: '2026-12-14', egreso: '2026-12-17', noches: 3, personas: 4, importe_total: '3000.00',
    huesped: 'Carolina Méndez', extiende_reserva_id: null,
    unidad: { id: 4, nombre: 'Médanos del Sur · Dúplex 1', localidad: 'Mar de las Pampas', provincia: 'Buenos Aires' },
  },
  cobra_iva: true,
  importe_cobrado: '900.00', porcentaje_iva: '21.00', importe_iva: '156.20', base_comisiones: '743.80',
  porcentaje_comision_plataforma: '7.50', comision_plataforma: '55.79',
  administrador: { nombre: 'Silvina Ortiz', cuit: null, cobra_iva: false, porcentaje: '10.00', billetera: null },
  comision_administrador: '74.38',
  excepcion: '400.00',
  importe_propietario: '369.83',
  faltante: null,
  billetera: '0x70997970c51812dc3a010c7d01b50e0d17dc79c8',
  faltan_billeteras: [],
};

test('el desglose muestra lo que el propietario le devolvió al huésped', async ({ page }) => {
  // Arrange: la lista trae la liquidación con excepción (armarla en la base pide toda una cancelación pagada)
  await new PaginaInicioSesion(page).ingresarComo('propietaria');
  await page.route('**/liquidaciones/mias', (ruta) => ruta.fulfill({ json: { liquidaciones: [CON_EXCEPCION] } }));

  // Act
  await page.goto('/vistas/liquidaciones/mis-liquidaciones.html');
  const desglose = page.locator('.desglose-liquidacion').first();
  await desglose.locator('summary').click();

  // Assert: el renglón de la excepción está, y con él la cuenta cierra hasta "Te queda"
  await expect(desglose).toContainText('Excepción devuelta al huésped');
  await expect(desglose.locator('.linea-detalle', { hasText: 'Excepción devuelta al huésped' })).toContainText('400,00');
});
