// Cómo se leen los datos de la pantalla "Estado del sistema" del backoffice, sin tocar el DOM ni la red: hace cuánto
// corrió cada cron, las duraciones, las ejecuciones de GitHub Actions (backup, restauración y monitor), el % de
// disponibilidad y las réplicas que contestaron. Separado de la página para probarlo con Node
// (tests/estado-sistema-modelo.test.cjs).
const EstadoSistemaModelo = (() => {
  // El repo del back en GitHub: ahí corren el backup, la restauración y el monitor
  const REPO_BACK = "valenaimale/Alojamiento_temporario-Backend";

  // Los workflows que se muestran, con su nombre en la pantalla
  const WORKFLOWS = [
    { archivo: "backup-bd.yml", titulo: "Backup de la base (programado cada hora)" },
    { archivo: "restaurar-bd.yml", titulo: "Restauración de un backup (a mano)" },
    { archivo: "monitor.yml", titulo: "Monitor externo de /estado (programado cada 15 minutos)" },
  ];

  // Cómo se llama cada contador del negocio que manda el back
  const CONTADORES = {
    reservas_esperando_sena: "Reservas esperando la seña",
    devoluciones_pendientes: "Devoluciones pendientes",
    liquidaciones_sin_pagar: "Liquidaciones sin pagar",
    calendarios_con_error: "Calendarios externos con error",
    eventos_24h: "Eventos en las últimas 24 h",
    inicios_sesion_fallidos_24h: "Inicios de sesión fallidos (24 h)",
  };

  // La dirección de la API de GitHub con las últimas ejecuciones de un workflow (es pública: no hace falta token)
  function urlEjecuciones(archivo, cantidad = 10) {
    return `https://api.github.com/repos/${REPO_BACK}/actions/workflows/${archivo}/runs?per_page=${cantidad}`;
  }

  // Minutos en palabras: "recién", "hace 7 min", "hace 3 h 5 min", "hace 2 días"
  function haceCuanto(minutos) {
    if (minutos === null || minutos === undefined) return "nunca";
    if (minutos < 1) return "recién";
    if (minutos < 60) return `hace ${minutos} min`;
    if (minutos < 48 * 60) {
      const horas = Math.floor(minutos / 60);
      const resto = minutos % 60;
      return resto ? `hace ${horas} h ${resto} min` : `hace ${horas} h`;
    }
    return `hace ${Math.floor(minutos / (24 * 60))} días`;
  }

  // Milisegundos en palabras: "850 ms", "12,3 s", "2 min 5 s"
  function duracion(ms) {
    if (ms === null || ms === undefined) return "—";
    if (ms < 1000) return `${ms} ms`;
    if (ms < 60000) return `${(ms / 1000).toFixed(1).replace(".", ",")} s`;
    const segundos = Math.round(ms / 1000);
    return `${Math.floor(segundos / 60)} min ${segundos % 60} s`;
  }

  // El estado de un grupo de tareas en una frase, y su color: "ok", "error" o "atrasado"
  function estadoDelGrupo(grupo) {
    if (grupo.ultima_corrida === null) return { clase: "atrasado", texto: "Todavía no corrió nunca" };
    const cuando = haceCuanto(grupo.hace_minutos);
    if (grupo.atrasado) return { clase: "atrasado", texto: `Atrasado: la última corrida fue ${cuando}` };
    const conError = grupo.tareas.filter((t) => t.resultado === "error").length;
    if (conError) return { clase: "error", texto: `${conError} con error en la última corrida (${cuando})` };
    return { clase: "ok", texto: `Todo bien: la última corrida fue ${cuando}` };
  }

  // Una ejecución de GitHub Actions, lista para mostrar
  function ejecucion(run) {
    let resultado = "en curso";
    if (run.status === "completed") {
      resultado = run.conclusion === "success" ? "ok" : run.conclusion === "cancelled" ? "cancelada" : "error";
    }
    const inicio = new Date(run.run_started_at ?? run.created_at);
    const fin = new Date(run.updated_at);
    return {
      id: run.id,
      resultado,
      inicio: run.run_started_at ?? run.created_at,
      duracion_ms: run.status === "completed" ? Math.max(0, fin - inicio) : null,
      url: run.html_url,
      manual: run.event === "workflow_dispatch",
    };
  }

  // El % de disponibilidad según las ejecuciones terminadas del monitor (cada una que salió bien = la API respondía).
  // null si todavía no hay ninguna. Con un decimal: 97.5
  function disponibilidad(runs) {
    const terminadas = runs.filter((r) => r.status === "completed" && r.conclusion !== "cancelled");
    if (terminadas.length === 0) return null;
    const bien = terminadas.filter((r) => r.conclusion === "success").length;
    return Math.round((bien / terminadas.length) * 1000) / 10;
  }

  // De las respuestas de /estado (una por llamada), cuántas contestó cada réplica: [{ replica, veces }], la que más primero
  function replicas(respuestas) {
    const veces = new Map();
    for (const r of respuestas) veces.set(r.replica, (veces.get(r.replica) ?? 0) + 1);
    return [...veces].map(([replica, n]) => ({ replica, veces: n })).sort((a, b) => b.veces - a.veces);
  }

  // Los contadores del negocio, con su nombre y si conviene mirarlos (destacado: hay algo esperando)
  function contadores(negocio) {
    const conAviso = ["devoluciones_pendientes", "calendarios_con_error"];
    return Object.entries(CONTADORES).map(([clave, titulo]) => ({
      clave,
      titulo,
      valor: negocio[clave] ?? null,
      destacado: conAviso.includes(clave) && (negocio[clave] ?? 0) > 0,
    }));
  }

  return { REPO_BACK, WORKFLOWS, urlEjecuciones, haceCuanto, duracion, estadoDelGrupo, ejecucion, disponibilidad, replicas, contadores };
})();

if (typeof module !== "undefined") module.exports = EstadoSistemaModelo;
