// Pantalla "Estado del sistema" del backoffice: pide GET /backoffice/estado-sistema y lo dibuja (API, base, tareas
// programadas y pendientes del negocio); "Probar réplicas" llama varias veces a /estado; y las últimas ejecuciones del
// backup, la restauración y el monitor se leen de la API pública de GitHub. Cómo se lee cada dato está en
// estado-sistema-modelo.js. Todo lo que viene de afuera se inserta con textContent, nunca con innerHTML.

const mensajeEstado = document.getElementById('mensaje-estado');
const contenidoEstado = document.getElementById('contenido-estado');
const textoActualizado = document.getElementById('texto-actualizado');
const listaGrupos = document.getElementById('lista-grupos');
const listaContadores = document.getElementById('lista-contadores');
const listaWorkflows = document.getElementById('lista-workflows');
const textoDisponibilidad = document.getElementById('disponibilidad');
const botonReplicas = document.getElementById('boton-replicas');
const resultadoReplicas = document.getElementById('resultado-replicas');

const VECES_PRUEBA_REPLICAS = 10;
const CADA_CUANTO_GITHUB_MS = 5 * 60 * 1000;   // la API de GitHub deja 60 consultas por hora sin token

// Crea un elemento con su texto (y su clase, si se pasa)
function elemento(etiqueta, texto = '', clase = '') {
    const nodo = document.createElement(etiqueta);
    nodo.textContent = texto;
    if (clase) nodo.className = clase;
    return nodo;
}

// Pide el estado al back y lo dibuja
async function cargarEstado() {
    let respuesta;
    let datos;
    try {
        respuesta = await fetch(URL_BACK + '/backoffice/estado-sistema', { credentials: 'include', cache: 'no-store' });
        datos = await respuesta.json();
    } catch (error) {//el back no respondió: eso ya es un dato
        console.error('No se pudo conectar con el back:', error);
        mensajeEstado.hidden = false;
        mensajeEstado.textContent = MENSAJE_SIN_CONEXION;
        contenidoEstado.hidden = true;
        return;
    }
    if (respuesta.status === 401) {
        window.location.href = '../sesion/inicio-sesion.html';
        return;
    }
    if (respuesta.status === 403) {
        window.location.href = '../errores/acceso-denegado.html';
        return;
    }
    if (!respuesta.ok) {
        mensajeEstado.textContent = datos.error ?? 'No se pudo obtener el estado del sistema';
        return;
    }

    document.getElementById('dato-version').textContent = datos.api.version;
    document.getElementById('dato-replica').textContent = datos.api.replica;
    document.getElementById('dato-sesiones').textContent = datos.api.sesiones;
    document.getElementById('dato-php').textContent = datos.api.php;
    document.getElementById('dato-base').textContent = `Responde (${datos.base_de_datos.latencia_ms} ms)`;
    dibujarGrupos(datos.tareas);
    dibujarContadores(datos.negocio);
    textoActualizado.textContent = `Actualizado: ${ActividadModelo.momento(datos.generado_en)}.`;
    mensajeEstado.hidden = true;
    contenidoEstado.hidden = false;
}

// Una tarjeta por grupo de tareas: el estado, cada tarea de la última corrida y las fallas de las últimas 24 horas
function dibujarGrupos(grupos) {
    listaGrupos.replaceChildren();
    for (const grupo of grupos) {
        const tarjeta = elemento('article', '', 'tarjeta panel-estado');
        tarjeta.dataset.grupo = grupo.grupo;
        const estado = EstadoSistemaModelo.estadoDelGrupo(grupo);
        tarjeta.append(
            elemento('h3', `Tareas ${grupo.grupo} (${grupo.cada})`),
            elemento('p', estado.texto, `indicador ${estado.clase}`),
        );

        const lista = elemento('ul', '', 'lista-tareas');
        for (const tarea of grupo.tareas) {
            const fila = document.createElement('li');
            fila.append(
                elemento('span', tarea.tarea.replace(/\.php$/, ''), `indicador ${tarea.resultado === 'corriendo' ? 'en-curso' : tarea.resultado}`),
                elemento('span', tarea.resultado === 'corriendo' ? 'corriendo…' : EstadoSistemaModelo.duracion(tarea.duracion_ms), 'dato'),
            );
            lista.append(fila);
        }
        tarjeta.append(lista);

        for (const falla of grupo.fallas_24h) {
            const detalle = elemento('details', '', 'falla');
            detalle.append(
                elemento('summary', `${falla.tarea} falló (código ${falla.codigo}) el ${ActividadModelo.momento(falla.empezo_en)}`),
                elemento('pre', falla.salida || '(no imprimió nada: ver los logs de Railway a esa hora)'),
            );
            tarjeta.append(detalle);
        }
        listaGrupos.append(tarjeta);
    }
}

// Los contadores del negocio; los que tienen algo esperando, destacados
function dibujarContadores(negocio) {
    listaContadores.replaceChildren();
    for (const contador of EstadoSistemaModelo.contadores(negocio)) {
        const item = elemento('li', '', contador.destacado ? 'destacado' : '');
        item.append(elemento('strong', contador.valor === null ? '—' : String(contador.valor)), elemento('span', contador.titulo));
        listaContadores.append(item);
    }
}

// Llama varias veces a /estado y muestra qué réplicas contestaron (para ver el balanceo entre los contenedores)
async function probarReplicas() {
    botonReplicas.disabled = true;
    resultadoReplicas.textContent = 'Probando…';
    const respuestas = [];
    let fallaron = 0;
    for (let i = 0; i < VECES_PRUEBA_REPLICAS; i++) {
        try {
            const respuesta = await fetch(URL_BACK + '/estado', { cache: 'no-store' });
            respuestas.push(await respuesta.json());
        } catch {
            fallaron++;
        }
    }
    const replicas = EstadoSistemaModelo.replicas(respuestas);
    const detalle = replicas.map((r) => `${r.replica} (${r.veces})`).join(', ');
    resultadoReplicas.textContent = `${replicas.length} réplica${replicas.length === 1 ? '' : 's'} en ${VECES_PRUEBA_REPLICAS} llamadas: ${detalle}`
        + (fallaron ? `. ${fallaron} sin respuesta.` : '.');
    botonReplicas.disabled = false;
}

// Las últimas ejecuciones de cada workflow de GitHub Actions, y la disponibilidad según el monitor
async function cargarWorkflows() {
    listaWorkflows.replaceChildren();
    for (const workflow of EstadoSistemaModelo.WORKFLOWS) {
        const tarjeta = elemento('article', '', 'tarjeta panel-estado');
        tarjeta.dataset.workflow = workflow.archivo;
        tarjeta.append(elemento('h3', workflow.titulo));
        listaWorkflows.append(tarjeta);

        let runs;
        try {
            const cantidad = workflow.archivo === 'monitor.yml' ? 96 : 5;   // del monitor, más ejecuciones: con ellas se calcula la disponibilidad
            const respuesta = await fetch(EstadoSistemaModelo.urlEjecuciones(workflow.archivo, cantidad));
            if (respuesta.status === 404) {
                tarjeta.append(elemento('p', 'Todavía no está en GitHub (se agrega al mergear a main).', 'indicador'));
                continue;
            }
            if (!respuesta.ok) throw new Error(`GitHub respondió ${respuesta.status}`);
            runs = (await respuesta.json()).workflow_runs;
        } catch (error) {
            console.error('No se pudo consultar GitHub:', error);
            tarjeta.append(elemento('p', 'No se pudo consultar GitHub (puede ser el límite de consultas por hora).', 'indicador atrasado'));
            continue;
        }

        if (workflow.archivo === 'monitor.yml') {
            const porcentaje = EstadoSistemaModelo.disponibilidad(runs);
            textoDisponibilidad.hidden = porcentaje === null;
            textoDisponibilidad.className = `indicador ${porcentaje === 100 ? 'ok' : porcentaje >= 95 ? 'atrasado' : 'error'}`;
            textoDisponibilidad.textContent = `Disponibilidad de la API según el monitor: ${String(porcentaje).replace('.', ',')} % (últimas ${runs.length} comprobaciones)`;
        }
        if (runs.length === 0) {
            tarjeta.append(elemento('p', 'Todavía no se corrió nunca.', 'indicador'));
            continue;
        }

        const lista = elemento('ul', '', 'lista-tareas');
        for (const run of runs.slice(0, 5).map(EstadoSistemaModelo.ejecucion)) {
            const fila = document.createElement('li');
            const enlace = elemento('a', `${ActividadModelo.momento(run.inicio)}${run.manual ? ' (a mano)' : ''}`);
            enlace.href = run.url;
            enlace.target = '_blank';
            enlace.rel = 'noopener';
            const estado = elemento('span', '', `indicador ${run.resultado === 'en curso' ? 'en-curso' : run.resultado === 'cancelada' ? '' : run.resultado}`);
            estado.append(enlace);
            fila.append(estado, elemento('span', run.resultado === 'ok' ? EstadoSistemaModelo.duracion(run.duracion_ms) : run.resultado, 'dato'));
            lista.append(fila);
        }
        tarjeta.append(lista);
    }
}

document.getElementById('boton-actualizar').addEventListener('click', () => {
    cargarEstado();
    cargarWorkflows();
});
botonReplicas.addEventListener('click', probarReplicas);

cargarEstado();
cargarWorkflows();
setInterval(cargarWorkflows, CADA_CUANTO_GITHUB_MS);
