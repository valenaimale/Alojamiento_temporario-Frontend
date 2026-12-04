// Página central de una unidad (vistas/unidades/configurar-unidad.html?id=5).
// Pide el resumen al backend y muestra el nombre, el estado, lo que le falta para publicarse (con un enlace para
// resolver cada cosa, unidades-comun.js) y el acceso a cada sección. El propietario puede publicarla desde acá cuando
// está completa. Con ?creada=1 (viene del alta) avisa cómo quedó.
// No usa proteger-pagina.js porque la pueden ver dos roles (propietario y administrador): quién puede ver ESTA unidad
// lo decide el backend (responde 404 a cualquier otro).

const mensajeError = document.getElementById("mensaje-error");
let unidadMostrada = null;

// Muestra un error en lugar de la unidad (sin conexión, unidad inexistente o ajena)
function mostrarError(texto) {
  mensajeError.textContent = texto;
  document.body.hidden = false;
}

// Lo que se le dice al usuario según el estado de la unidad: qué puede hacer a continuación
function orientacion(unidad) {
  if (!unidad.es_propietario) return "Consultá reservas y gestioná los bloqueos desde el calendario.";
  if (unidad.estado_publicacion === "publicada") return "Aparece en la búsqueda. Revisá reservas y bloqueos, y ajustá los precios desde el calendario.";
  if (!unidad.disponible) return "Está fuera de servicio: no se puede publicar hasta que vuelva a estar disponible.";
  if (unidad.faltantes.length) return "Todavía no aparece en la búsqueda. Completá lo que falta y publicala desde acá.";
  return unidad.estado_publicacion === "pausada"
    ? "Está pausada: no aparece en la búsqueda. Podés volver a publicarla cuando quieras."
    : "Está completa. Publicala para que aparezca en la búsqueda.";
}

// Llena la página con el resumen de la unidad (se vuelve a llamar después de publicar)
function mostrarUnidad(unidad) {
  unidadMostrada = unidad;
  const publicada = unidad.estado_publicacion === "publicada";
  document.title = `Configurar ${unidad.nombre}`;
  document.getElementById("nombre-unidad").textContent = unidad.nombre;
  document.getElementById("ubicacion-unidad").textContent = `${unidad.localidad}, ${unidad.provincia}`;
  const estado = document.getElementById("estado-unidad");
  estado.textContent = NOMBRES_DE_ESTADO[unidad.estado_publicacion] ?? unidad.estado_publicacion;
  estado.classList.toggle("estado-publicada", publicada);
  estado.classList.toggle("estado-no-publicada", !publicada);
  document.getElementById("orientacion-unidad").textContent = orientacion(unidad);
  document.getElementById("abrir-libro").href = `../reservas/libro-huespedes.html?unidad_id=${unidad.id}`;
  const anuncio = document.getElementById("ver-anuncio");
  anuncio.href = `../alojamientos/detalle.html?id=${unidad.id}`;
  anuncio.hidden = !publicada || !unidad.disponible;

  const aviso = document.getElementById("no-disponible");
  aviso.hidden = unidad.disponible;
  if (!unidad.disponible) {
    // fuera de servicio por un daño (Épica 8)
    aviso.textContent = `No disponible: ${unidad.motivo_no_disponible ?? "fuera de servicio"}.`;
  }

  // hasta cuándo tiene precios: las reglas se exigen al publicar, así que el propietario tiene que ir cargando más
  const preciosHasta = document.getElementById("precios-hasta");
  const textoPrecios = unidad.precios_hasta === null
    ? "Todavía no cargaste el precio de la noche de mañana."
    : `Tenés precios cargados hasta el ${formatearFecha(unidad.precios_hasta)}.`;
  preciosHasta.textContent = textoPrecios;
  preciosHasta.hidden = !unidad.es_propietario;

  // lo que falta para publicarse solo importa mientras no está publicada; cada cosa con su enlace para resolverla
  const faltantes = publicada ? [] : unidad.faltantes;
  document.getElementById("lista-faltantes").replaceChildren(...itemsDeFaltantes(faltantes, unidad.id));
  document.getElementById("faltantes").hidden = faltantes.length === 0;

  // el estado de cada sección, en su tarjeta: así se ve de un vistazo dónde hay algo pendiente
  const faltaFoto = unidad.faltantes.some(faltante => /foto/i.test(faltante));
  const faltaPrecio = unidad.faltantes.some(faltante => /precio/i.test(faltante));
  marcarSeccion("estado-fotos", faltaFoto ? "Falta subir al menos una foto" : "", faltaFoto);
  marcarSeccion("estado-precios", unidad.es_propietario ? (faltaPrecio ? `Faltan precios. ${textoPrecios}` : textoPrecios) : "", faltaPrecio);

  // publicar desde acá: solo el propietario, con la unidad completa, disponible y sin publicar
  const botonPublicar = document.getElementById("publicar-unidad");
  botonPublicar.hidden = !unidad.es_propietario || publicada || !unidad.disponible || unidad.faltantes.length > 0;
  botonPublicar.textContent = unidad.estado_publicacion === "pausada" ? "Volver a publicar" : "Publicar alojamiento";
  // si se puede publicar, publicar es la acción principal; si no, abrir el calendario
  document.getElementById("abrir-calendario").classList.toggle("boton-primario", botonPublicar.hidden);

  // cada enlace lleva el id de la unidad
  for (const enlace of document.querySelectorAll("a[data-seccion]")) {
    enlace.href = `${enlace.getAttribute("href").split("?")[0]}?id=${unidad.id}`;
  }

  // el administrador no ve lo que es solo del propietario, y vuelve a su cartera
  if (!unidad.es_propietario) {
    for (const seccion of document.querySelectorAll("[data-solo-propietario]")) {
      seccion.remove(); // se quita (no solo se oculta) para que el lector de pantalla no la cuente
    }
    const volver = document.getElementById("enlace-volver");
    volver.href = "../homes/index-administrador.html";
    volver.textContent = "Volver a mi cartera";
  }

  document.getElementById("unidad").hidden = false;
  document.body.hidden = false;
}

// El estado de una sección en su tarjeta ("Falta subir al menos una foto"); vacío la esconde
function marcarSeccion(id, texto, pendiente) {
  const elemento = document.getElementById(id);
  elemento.textContent = texto;
  elemento.hidden = texto === "";
  elemento.classList.toggle("pendiente", pendiente);
}

// El aviso de la unidad recién creada desde el alta (?creada=1)
function avisarCreada(unidad) {
  if (new URLSearchParams(window.location.search).get("creada") !== "1") return;
  const aviso = document.getElementById("aviso-creada");
  aviso.textContent = unidad.estado_publicacion === "publicada"
    ? "¡Listo! Creaste tu alojamiento y ya está publicado: aparece en la búsqueda."
    : "Creaste tu alojamiento. Todavía no está publicado: completá lo que falta y publicalo desde acá.";
  aviso.hidden = false;
}

// Publica la unidad (POST /unidades/publicar) y vuelve a mostrar el resumen
async function publicar() {
  const boton = document.getElementById("publicar-unidad");
  const error = document.getElementById("error-publicar");
  error.textContent = "";
  boton.disabled = true;
  try {
    const { respuesta, resultado } = await pedirAlBack("/unidades/publicar", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ unidad_id: unidadMostrada.id }),
    });
    if (!respuesta.ok) {
      error.textContent = resultado.faltantes?.length
        ? `${resultado.error}: ${resultado.faltantes.join("; ")}.`
        : resultado.error;
    }
    const actual = await obtenerResumenUnidad(unidadMostrada.id);
    if (actual.respuesta.ok) mostrarUnidad(actual.resultado.unidad);
    if (respuesta.ok) {
      const aviso = document.getElementById("aviso-creada");
      aviso.textContent = resultado.ok;
      aviso.hidden = false;
    }
  } catch (problema) {
    console.error("No se pudo conectar con el back:", problema);
    error.textContent = MENSAJE_SIN_CONEXION;
  } finally {
    boton.disabled = false;
  }
}

// Arma la página: controla la sesión, arma el menú y pide el resumen de la unidad
async function cargarPagina() {
  let usuario;
  try {
    usuario = await obtenerSesion();
  } catch (error) {
    mostrarPantallaSinConexion(error);
    return;
  }
  if (usuario === null) {
    // sin sesión: al login
    window.location.href = "../sesion/inicio-sesion.html";
    return;
  }
  armarMenu(usuario.rol);

  const id = idUnidadDeLaUrl();
  if (id === null) {
    mostrarError("No encontramos esa unidad.");
    return;
  }

  let respuesta;
  let resultado;
  try {
    ({ respuesta, resultado } = await obtenerResumenUnidad(id));
  } catch (error) {
    console.error("No se pudo conectar con el back:", error);
    mostrarError(MENSAJE_SIN_CONEXION);
    return;
  }
  if (!respuesta.ok) {
    mostrarError(resultado.error);
    return;
  }
  mostrarUnidad(resultado.unidad);
  avisarCreada(resultado.unidad);
}

document.getElementById("publicar-unidad").addEventListener("click", publicar);
cargarPagina();
