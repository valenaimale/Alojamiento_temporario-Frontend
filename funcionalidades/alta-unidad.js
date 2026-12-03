// Alta de una unidad (vistas/unidades/alta-unidad.html), con todo lo necesario para publicarla en la misma página.
// Al enviar, hace los pasos en orden y los va mostrando:
//   1. crea la unidad (POST /unidades/crear): si falla, no se creó nada y el formulario se puede corregir y reenviar;
//   2. sube las fotos elegidas (subir-fotos.js: Cloudinary con la firma del back, y POST /unidades/fotos/agregar);
//   3. carga el precio por noche del período (POST /unidades/precios/cargar);
//   4. si se pidió, la publica (POST /unidades/publicar; si le falta algo, el back dice qué).
// Desde el paso 2 la unidad ya existe: si algo falla, NO se vuelve a enviar (crearía otra), sino que se explica qué
// faltó y se ofrece ir a la unidad para completarlo. Si todo sale bien, va directo a la página central de la unidad.
// Las reglas sin página (fotos aceptadas, período del precio, resumen) están en alta-unidad-modelo.js.
// La página la protege proteger-pagina.js (solo propietarios).

const formAlta = document.getElementById('form-alta');
const mensajeError = document.getElementById('mensaje-error');
const mensajeProgreso = document.getElementById('mensaje-progreso');
const botonAlta = formAlta.querySelector('button[type="submit"]');
const entradaFotos = document.getElementById('archivos-fotos');
const zonaFotos = document.querySelector('.zona-fotos');
const errorFotos = document.getElementById('error-fotos');

let fotosElegidas = [];   // los archivos, en el orden en que se van a subir (el primero es la foto principal)
const vistasPrevias = new Map();   // archivo → URL local para la miniatura (se libera al quitarlo)
const periodo = AltaUnidadModelo.periodoDePrecio(hoyEnArgentina());

// La fecha de hoy en Argentina ("AAAA-MM-DD"), como la usa el back
function hoyEnArgentina() {
    return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Argentina/Buenos_Aires' }).format(new Date());
}

// ---------- lo que falta para publicar ----------

// Marca en el recuadro "Para publicarlo necesitás" lo que ya está completo
function actualizarListo() {
    const { nombre, capacidad, localidad_id, direccion, precio, precio_hasta } = formAlta.elements;
    const datosListos = [nombre, capacidad, localidad_id, direccion].every(campo => campo.value !== '' && campo.validity.valid);
    const precioListo = Number(precio.value) > 0 && precio_hasta.value >= periodo.minimoParaPublicar;
    marcarListo('listo-datos', datosListos);
    marcarListo('listo-fotos', fotosElegidas.length > 0);
    marcarListo('listo-precio', precioListo);
}

// Marca un punto del recuadro como listo o pendiente, también para el lector de pantalla
function marcarListo(id, listo) {
    const item = document.getElementById(id);
    item.classList.toggle('hecho', listo);
    let estado = item.querySelector('.estado-listo');
    if (!estado) {
        estado = document.createElement('span');
        estado.className = 'visualmente-oculto estado-listo';
        item.append(estado);
    }
    estado.textContent = listo ? ' (listo)' : ' (falta)';
}

// ---------- fotos ----------

// Suma las fotos elegidas (con el botón o arrastrándolas) y avisa las que quedaron afuera
function agregarFotos(archivos) {
    const { fotos, errores } = AltaUnidadModelo.sumarFotos(fotosElegidas, archivos);
    fotosElegidas = fotos;
    errorFotos.textContent = errores.join(' ');
    dibujarFotos();
}

// Dibuja las miniaturas, con "Principal" en la primera y los botones para quitar o elegir la principal
function dibujarFotos() {
    const lista = document.getElementById('vista-fotos');
    lista.replaceChildren(...fotosElegidas.map((archivo, indice) => {
        if (!vistasPrevias.has(archivo)) vistasPrevias.set(archivo, URL.createObjectURL(archivo));
        const item = document.createElement('li');
        const imagen = document.createElement('img');
        imagen.src = vistasPrevias.get(archivo);
        imagen.alt = `Foto ${indice + 1}: ${archivo.name}`;
        item.append(imagen);
        if (indice === 0) {
            const marca = document.createElement('span');
            marca.className = 'marca-principal';
            marca.textContent = 'Principal';
            item.append(marca);
        }
        const acciones = document.createElement('div');
        acciones.className = 'acciones-foto';
        if (indice > 0) {
            acciones.append(botonDeFoto('Hacer principal', `Hacer principal la foto ${indice + 1}`, () => {
                fotosElegidas = [archivo, ...fotosElegidas.filter(otro => otro !== archivo)];
                dibujarFotos();
            }));
        }
        acciones.append(botonDeFoto('Quitar', `Quitar la foto ${indice + 1}`, () => {
            URL.revokeObjectURL(vistasPrevias.get(archivo));
            vistasPrevias.delete(archivo);
            fotosElegidas = fotosElegidas.filter(otro => otro !== archivo);
            dibujarFotos();
        }));
        item.append(acciones);
        return item;
    }));
    const cantidad = fotosElegidas.length;
    document.getElementById('cantidad-fotos').textContent = cantidad === 0
        ? 'Todavía no elegiste fotos.'
        : `${cantidad} de ${AltaUnidadModelo.MAXIMO_FOTOS} fotos elegidas. Se suben al crear el alojamiento.`;
    entradaFotos.disabled = cantidad >= AltaUnidadModelo.MAXIMO_FOTOS;
    actualizarListo();
}

// Un botón chico de una miniatura (el texto visible es corto; el nombre accesible dice de qué foto)
function botonDeFoto(texto, nombre, alHacerClic) {
    const boton = document.createElement('button');
    boton.type = 'button';
    boton.className = 'boton boton-chico';
    boton.textContent = texto;
    boton.setAttribute('aria-label', nombre);
    boton.addEventListener('click', alHacerClic);
    return boton;
}

// ---------- el envío ----------

// Marca un paso del progreso: 'en-curso', 'ok', 'aviso' (salió a medias), 'error' o 'salteado', con un detalle opcional
function marcarPaso(paso, estado, detalle = '') {
    const item = document.querySelector(`[data-paso="${paso}"]`);
    item.dataset.estado = estado;
    let texto = item.querySelector('.detalle-paso');
    if (!texto) {
        texto = document.createElement('span');
        texto.className = 'detalle-paso';
        item.append(texto);
    }
    texto.textContent = detalle ? ` · ${detalle}` : '';
}

// Manda un POST con JSON al back. Devuelve {respuesta, resultado}, o {resultado: {error}} si el back no respondió.
async function enviarAlBack(ruta, datos) {
    try {
        return await pedirAlBack(ruta, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(datos),
        });
    } catch (error) {
        console.error('No se pudo conectar con el back:', error);
        return { respuesta: null, resultado: { error: MENSAJE_SIN_CONEXION } };
    }
}

// Deshabilita (o habilita) todos los campos del formulario mientras se crea la unidad
function bloquearFormulario(bloquear) {
    for (const control of formAlta.elements) control.disabled = bloquear;
    if (!bloquear) entradaFotos.disabled = fotosElegidas.length >= AltaUnidadModelo.MAXIMO_FOTOS;
}

// Controla lo que el HTML no puede: si hay precio, el período tiene que estar dentro de lo que acepta el back
function validarPrecio() {
    const { precio, precio_hasta: hasta } = formAlta.elements;
    hasta.setCustomValidity('');
    if (precio.value === '') return;
    if (hasta.value === '') {
        hasta.setCustomValidity('Elegí hasta qué fecha vale el precio');
    } else if (hasta.value < periodo.desde || hasta.value > periodo.maximo) {
        hasta.setCustomValidity(`Elegí una fecha entre hoy y el ${formatearFecha(periodo.maximo)} (un año como máximo)`);
    }
}

// Crea la unidad y después hace los demás pasos. Ver el comentario del principio.
async function crearAlojamiento(evento) {
    evento.preventDefault();   // frena el envío clásico del form: lo manejamos nosotros
    validarPrecio();
    if (!formAlta.reportValidity()) return;
    mensajeError.textContent = '';

    const todo = Object.fromEntries(new FormData(formAlta));
    const { precio, precio_hasta: hasta, publicar, ...datos } = todo;   // datos: lo que espera POST /unidades/crear
    const quierePublicar = publicar === 'on';

    bloquearFormulario(true);
    const progreso = document.getElementById('progreso-alta');
    progreso.hidden = false;
    marcarPaso('crear', 'en-curso');
    const creada = await enviarAlBack('/unidades/crear', datos);
    if (!creada.respuesta?.ok) {
        // no se creó nada: se puede corregir y volver a enviar
        progreso.hidden = true;
        mensajeError.textContent = creada.resultado.error;
        bloquearFormulario(false);
        return;
    }
    const unidadId = creada.resultado.id;
    marcarPaso('crear', 'ok');
    const irALaUnidad = document.getElementById('ir-a-la-unidad');
    irALaUnidad.href = `configurar-unidad.html?id=${encodeURIComponent(unidadId)}&creada=1`;

    // 2. las fotos
    const pasos = { fotos: { errores: [] }, precio: {}, publicacion: { pedida: quierePublicar } };
    if (fotosElegidas.length > 0) {
        marcarPaso('fotos', 'en-curso');
        const subida = await subirFotos(unidadId, fotosElegidas, texto => marcarPaso('fotos', 'en-curso', texto));
        pasos.fotos.errores = subida.errores;
        marcarPaso('fotos', subida.errores.length === 0 ? 'ok' : subida.fotos ? 'aviso' : 'error',
            subida.errores.length === 0 ? `${fotosElegidas.length} subidas` : 'algunas no se subieron');
    } else {
        marcarPaso('fotos', 'salteado', 'no elegiste fotos');
    }

    // 3. el precio
    if (precio) {
        marcarPaso('precio', 'en-curso');
        const cargado = await enviarAlBack('/unidades/precios/cargar', { unidad_id: unidadId, desde: periodo.desde, hasta, precio });
        pasos.precio = cargado.respuesta?.ok ? { cargado: true } : { error: cargado.resultado.error };
        marcarPaso('precio', pasos.precio.cargado ? 'ok' : 'error',
            pasos.precio.cargado ? `hasta el ${formatearFecha(hasta)}` : 'no se guardó');
    } else {
        marcarPaso('precio', 'salteado', 'no cargaste un precio');
    }

    // 4. la publicación
    if (quierePublicar) {
        marcarPaso('publicar', 'en-curso');
        const publicada = await enviarAlBack('/unidades/publicar', { unidad_id: unidadId });
        pasos.publicacion = publicada.respuesta?.ok
            ? { pedida: true, ok: true }
            : { pedida: true, ok: false, faltantes: publicada.resultado.faltantes, error: publicada.resultado.error };
        marcarPaso('publicar', pasos.publicacion.ok ? 'ok' : 'aviso', pasos.publicacion.ok ? 'ya aparece en la búsqueda' : 'quedó sin publicar');
    } else {
        marcarPaso('publicar', 'salteado', 'elegiste publicarlo después');
    }

    const resumen = AltaUnidadModelo.resumenDelAlta(pasos);
    if (resumen.todoBien) {
        window.location.href = irALaUnidad.href;
        return;
    }
    // algo no salió: se explica y se ofrece completar desde la unidad (no se reenvía: crearía otra)
    document.getElementById('titulo-progreso').textContent = 'Creamos tu alojamiento, pero falta algo';
    document.getElementById('avisos-alta').replaceChildren(...resumen.avisos.map(texto => {
        const item = document.createElement('li');
        item.textContent = texto;
        return item;
    }));
    mensajeProgreso.textContent = 'Podés completarlo desde la página de tu alojamiento.';
    botonAlta.hidden = true;
    irALaUnidad.hidden = false;
    irALaUnidad.focus();
}

// Prepara la página: el período del precio, la lista de localidades, el mapa y los eventos
async function prepararFormulario() {
    const hasta = formAlta.elements.precio_hasta;
    hasta.min = periodo.desde;
    hasta.max = periodo.maximo;
    hasta.value = periodo.hasta;
    document.getElementById('minimo-para-publicar').textContent = formatearFecha(periodo.minimoParaPublicar);
    prepararMapaPropietario(formAlta);
    actualizarListo();
    try {
        await cargarLocalidades(document.getElementById('localidad'));
    } catch (error) {
        console.error('No se pudo conectar con el back:', error);
        mensajeError.textContent = MENSAJE_SIN_CONEXION;
        botonAlta.disabled = true;
    }
}

entradaFotos.addEventListener('change', () => {
    agregarFotos([...entradaFotos.files]);
    entradaFotos.value = '';   // así se puede volver a elegir el mismo archivo después de quitarlo
});
// arrastrar fotos hasta el recuadro
zonaFotos.addEventListener('dragover', evento => {
    evento.preventDefault();
    zonaFotos.classList.add('arrastrando');
});
zonaFotos.addEventListener('dragleave', () => zonaFotos.classList.remove('arrastrando'));
zonaFotos.addEventListener('drop', evento => {
    evento.preventDefault();
    zonaFotos.classList.remove('arrastrando');
    if (!entradaFotos.disabled) agregarFotos([...evento.dataTransfer.files]);
});
formAlta.addEventListener('input', actualizarListo);
formAlta.addEventListener('change', actualizarListo);
formAlta.addEventListener('submit', crearAlojamiento);

prepararFormulario();
