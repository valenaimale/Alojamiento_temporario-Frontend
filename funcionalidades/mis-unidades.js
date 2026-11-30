// "Mis hospedajes" del propietario (vistas/homes/index-propietario.html).
// Pide al backend las unidades del propietario y arma una tarjeta por cada una, copiando el <template> de la página:
// la foto principal, el nombre, la localidad, el estado (y qué le falta para publicarse), quién la gestiona,
// el depósito y el enlace para configurarla. La página la protege proteger-pagina.js (solo propietarios).

const estadoCarga = document.getElementById("estado-carga");
let unidadesCargadas = [], paginaUnidades = 1;
const UNIDADES_POR_PAGINA = 6;

function mostrarUnidades() {
  const normalizar = valor => String(valor || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase('es-AR');
  const buscar = normalizar(document.getElementById('buscar-unidades').value).trim();
  const estado = document.getElementById('estado-unidades').value;
  const visibles = unidadesCargadas.filter(u => (estado === 'todos' || u.estado_publicacion === estado) && (!buscar || normalizar(`${u.nombre} ${u.localidad}`).includes(buscar)));
  const paginas = Math.max(1, Math.ceil(visibles.length / UNIDADES_POR_PAGINA));
  paginaUnidades = Math.min(paginaUnidades, paginas);
  const desde = (paginaUnidades - 1) * UNIDADES_POR_PAGINA;
  document.getElementById('lista-unidades').replaceChildren(...visibles.slice(desde, desde + UNIDADES_POR_PAGINA).map(armarTarjeta));
  document.getElementById('cantidad-unidades').textContent = visibles.length ? `${visibles.length} alojamientos · Mostrando ${desde + 1} a ${Math.min(desde + UNIDADES_POR_PAGINA, visibles.length)}` : '0 alojamientos';
  document.getElementById('sin-coincidencias-unidades').hidden = visibles.length > 0;
  document.getElementById('paginas-unidades').hidden = paginas < 2;
  document.getElementById('pagina-unidades').textContent = `Página ${paginaUnidades} de ${paginas}`;
  document.getElementById('unidades-anterior').disabled = paginaUnidades === 1;
  document.getElementById('unidades-siguiente').disabled = paginaUnidades === paginas;
}

for (const id of ['buscar-unidades', 'estado-unidades']) document.getElementById(id).addEventListener(id === 'buscar-unidades' ? 'input' : 'change', () => {
  paginaUnidades = 1; mostrarUnidades();
});
document.getElementById('limpiar-unidades').addEventListener('click', () => {
  document.getElementById('buscar-unidades').value = ''; document.getElementById('estado-unidades').value = 'todos';
  paginaUnidades = 1; mostrarUnidades(); document.getElementById('buscar-unidades').focus();
});
for (const [id, paso] of [['unidades-anterior', -1], ['unidades-siguiente', 1]]) document.getElementById(id).addEventListener('click', () => {
  paginaUnidades += paso; mostrarUnidades(); document.getElementById('cantidad-unidades').focus();
});

// Un elemento de la tarjeta por su data-campo
function campo(tarjeta, nombre) {
  return tarjeta.querySelector(`[data-campo="${nombre}"]`);
}

// Arma la tarjeta de una unidad a partir de la plantilla. Todo lo que escribió el propietario va con textContent.
function armarTarjeta(unidad) {
  const tarjeta = document
    .getElementById("plantilla-unidad")
    .content.cloneNode(true);

  if (unidad.foto_principal !== null) {
    const foto = campo(tarjeta, "foto");
    foto.src = fotoConAncho(unidad.foto_principal, 600);
    foto.alt = `Foto de ${unidad.nombre}`;
    campo(tarjeta, "sin-fotos").remove();
  } else {
    campo(tarjeta, "foto").remove();
  }

  campo(tarjeta, "nombre").textContent = unidad.nombre;
  const estado = campo(tarjeta, "estado");
  estado.textContent =
    NOMBRES_DE_ESTADO[unidad.estado_publicacion] ?? unidad.estado_publicacion;
  estado.classList.add(
    unidad.estado_publicacion === "publicada"
      ? "estado-publicada"
      : "estado-no-publicada",
  );
  campo(tarjeta, "ubicacion").textContent =
    `${unidad.localidad}, ${unidad.provincia}`;

  if (unidad.disponible) {
    // fuera de servicio por un daño (Épica 8)
    campo(tarjeta, "no-disponible").remove();
  }

  // por qué no está publicada (solo importa mientras no lo está)
  if (
    unidad.faltantes.length > 0 &&
    unidad.estado_publicacion !== "publicada"
  ) {
    const lista = campo(tarjeta, "lista-faltantes");
    for (const faltante of unidad.faltantes) {
      const item = document.createElement("li");
      item.textContent = faltante;
      lista.appendChild(item);
    }
  } else {
    campo(tarjeta, "faltantes").remove();
  }

  campo(tarjeta, "gestion").textContent =
    unidad.administrador === null
      ? "Autogestión"
      : `${unidad.administrador.nombre}, con una comisión del ${Number(unidad.administrador.porcentaje_comision).toLocaleString("es-AR")} %`;
  campo(tarjeta, "deposito").textContent =
    unidad.deposito_garantia === null
      ? "Sin depósito"
      : formatearPrecio(unidad.deposito_garantia);

  // el nombre oculto completa el enlace para el lector de pantalla: "Configurar Cabaña del Mar"
  campo(tarjeta, "configurar").href =
    `../unidades/configurar-unidad.html?id=${unidad.id}`;
  campo(tarjeta, "calendario").href =
    `../unidades/temporadas-unidad.html?id=${unidad.id}`;
  campo(tarjeta, "calendario").setAttribute(
    "aria-label",
    `Calendario de ${unidad.nombre}`,
  );
  campo(tarjeta, "nombre-oculto").textContent = ` ${unidad.nombre}`;

  return tarjeta;
}

// Pide las unidades al backend y las muestra (o el aviso de que todavía no tiene ninguna)
async function cargarUnidades() {
  let respuesta;
  let resultado;
  try {
    ({ respuesta, resultado } = await pedirAlBack("/unidades/mias"));
  } catch (error) {
    console.error("No se pudo conectar con el back:", error);
    estadoCarga.textContent = "";
    document.getElementById("mensaje-error").textContent = MENSAJE_SIN_CONEXION;
    return;
  }
  estadoCarga.textContent = "";
  if (!respuesta.ok) {
    // sin sesión u otro rol: proteger-pagina.js ya lo está llevando a otra página
    document.getElementById("mensaje-error").textContent = resultado.error;
    return;
  }

  if (resultado.unidades.length === 0) {
    document.getElementById("sin-unidades").hidden = false;
    return;
  }
  unidadesCargadas = resultado.unidades;
  document.getElementById('controles-unidades').hidden = false;
  const publicadas = unidadesCargadas.filter(u => u.estado_publicacion === 'publicada').length;
  document.getElementById('resumen-unidades').textContent = `${unidadesCargadas.length} alojamientos · ${publicadas} publicados · ${unidadesCargadas.length - publicadas} sin publicar o pausados`;
  mostrarUnidades();
}

cargarUnidades();
