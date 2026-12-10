// La pantalla "Estado del sistema" del backoffice (observabilidad). El estado de la API, la base, los crons y los
// pendientes los da el back de prueba de verdad; las ejecuciones de GitHub Actions se simulan (los E2E no salen a
// internet). Cómo se anotan las corridas de los crons lo prueba el back (EstadoSistemaTest).
const { test, expect } = require('../soporte/fixtures');
const { PaginaInicioSesion } = require('../paginas/PaginaInicioSesion');
const { PaginaEstadoSistema } = require('../paginas/PaginaEstadoSistema');

// Una ejecución de GitHub Actions terminada, de hace un rato
function ejecucion(id, conclusion, evento = 'schedule') {
  return {
    id, status: 'completed', conclusion, event: evento,
    html_url: `https://github.com/ejemplo/actions/runs/${id}`,
    run_started_at: '2026-12-10T13:17:00Z', created_at: '2026-12-10T13:17:00Z', updated_at: '2026-12-10T13:18:30Z',
  };
}

// Lo que responde la API de GitHub para cada workflow: el backup anduvo, la restauración todavía no está en main y
// el monitor tuvo una caída en cuatro comprobaciones
const GITHUB = {
  'backup-bd.yml': { status: 200, runs: [ejecucion(11, 'success'), ejecucion(10, 'success')] },
  'restaurar-bd.yml': { status: 404, runs: [] },
  'monitor.yml': { status: 200, runs: [ejecucion(4, 'success'), ejecucion(3, 'failure'), ejecucion(2, 'success'), ejecucion(1, 'success')] },
};

test('el backoffice ve la API, la base, los crons, los pendientes y los backups', async ({ page }) => {
  // Arrange: GitHub simulado
  await page.route('https://api.github.com/**', (ruta) => {
    const archivo = Object.keys(GITHUB).find((a) => ruta.request().url().includes(`/workflows/${a}/`));
    const { status, runs } = GITHUB[archivo];
    return ruta.fulfill({ status, json: status === 200 ? { total_count: runs.length, workflow_runs: runs } : { message: 'Not Found' } });
  });
  await new PaginaInicioSesion(page).ingresarComo('backoffice');
  const estado = new PaginaEstadoSistema(page);

  // Act
  await estado.abrirDesdeElMenu();

  // Assert: la API y la base responden
  await expect(estado.api).toContainText('Versión desplegada');
  await expect(estado.base).toContainText(/Responde \(\d+(\.\d+)? ms\)/);
  // en la base de prueba los crons nunca corrieron: se avisa
  await expect(estado.grupo('frecuentes')).toContainText('Todavía no corrió nunca');
  await expect(estado.grupo('diarias')).toContainText('Todavía no corrió nunca');
  await expect(estado.negocio).toContainText('Reservas esperando la seña');
  await expect(estado.negocio).toContainText('Devoluciones pendientes');
  // los workflows de GitHub
  await expect(estado.workflow('backup-bd.yml').getByRole('listitem')).toHaveCount(2);
  await expect(estado.workflow('backup-bd.yml')).toContainText('1 min 30 s');
  await expect(estado.workflow('restaurar-bd.yml')).toContainText('Todavía no está en GitHub');
  await expect(estado.disponibilidad).toHaveText('Disponibilidad de la API según el monitor: 75 % (últimas 4 comprobaciones)');

  // Act: probar las réplicas
  await estado.botonReplicas.click();

  // Assert: en los E2E hay un solo back
  await expect(estado.replicas).toHaveText(/^1 réplica en 10 llamadas: .+ \(10\)\.$/);
});
