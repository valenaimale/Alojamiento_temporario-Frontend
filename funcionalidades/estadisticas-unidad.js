// Las estadísticas de una unidad por temporada (vistas/unidades/estadisticas-unidad.html?id=5), RF-12.
// Pide GET /unidades/estadisticas y dibuja la ocupación, la tarifa promedio, la estadía promedio, los huéspedes
// recurrentes y las cancelaciones por tramo. Las cuentas vienen hechas del back; cómo se leen, de EstadisticasModelo.
//
// Lo que pidió Marisa: "Comparar con otra unidad" abre un segundo panel igual al primero. Los dos paneles son la
// misma ruta pedida dos veces, cada uno con su temporada, y la tarjeta que anduvo mejor queda marcada.
//
// La ven el propietario y el administrador asignado. El selector de unidades es del propietario (son las suyas);
// el administrador entra desde su cartera, con la unidad ya en la URL.

const paneles = {
  a: { unidadId: null, datos: null },
  b: { unidadId: null, datos: null }, // el de comparar: vacío hasta que elija una unidad
};
let unidades = []; // las del propietario, para los selectores; vacío si entra el administrador

// Muestra un error que impide seguir (unidad ajena, id inválido, sin conexión) y deja la página a la vista
function mostrarError(texto) {
  document.getElementById("mensaje-error").textContent = texto;
  document.body.hidden = false;
}

// Pide las estadísticas de una unidad. temporadaId en null deja que el back elija la temporada en curso.
// Devuelve el JSON del back, o null si no se pudo (ya mostró el error en el panel).
async function pedirEstadisticas(lado, unidadId, temporadaId) {
  const panel = document.getElementById(`panel-${lado}`);
  const error = panel.querySelector("[data-error]");
  error.textContent = "";

  const parametros = new URLSearchParams({ id: unidadId });
  if (temporadaId !== null) parametros.set("temporada_id", temporadaId);

  let respuesta;
  let resultado;
  try {
    ({ respuesta, resultado } = await pedirAlBack(`/unidades/estadisticas?${parametros}`));
  } catch (problema) {
    console.error("No se pudo conectar con el back:", problema);
    error.textContent = MENSAJE_SIN_CONEXION;
    return null;
  }
  if (!respuesta.ok) {
    error.textContent = resultado.error;
    return null;
  }
  return resultado;
}

// Carga (o recarga) un panel y vuelve a dibujar los dos: la comparación depende de los dos a la vez
async function cargarPanel(lado, unidadId, temporadaId = null) {
  const datos = await pedirEstadisticas(lado, unidadId, temporadaId);
  if (datos !== null) paneles[lado] = { unidadId, datos };
  dibujar(); // aunque haya fallado: los selectores vuelven a lo que sí se está mostrando, y el error queda a la vista
}

// Las opciones de un <select>, con una elegida. Se usa new Option: el nombre nunca se interpreta como HTML.
function llenarSelect(select, opciones, elegida) {
  select.replaceChildren(
    ...opciones.map(({ valor, texto }) => {
      const opcion = new Option(texto, valor);
      opcion.selected = String(valor) === String(elegida);
      return opcion;
    }),
  );
}

// Dibuja un panel completo: el nombre de la unidad, su selector de temporada y, según el estado, las tarjetas
// o el mensaje de vacío que corresponda. Los dos estados vacíos dicen cosas distintas.
function dibujarPanel(lado) {
  const panel = document.getElementById(`panel-${lado}`);
  const { datos } = paneles[lado];
  panel.hidden = datos === null;
  if (datos === null) return;

  panel.querySelector("[data-nombre]").textContent = datos.unidad.nombre;

  const temporadas = panel.querySelector("[data-temporada]");
  llenarSelect(
    temporadas,
    datos.temporadas.map((temporada) => ({ valor: temporada.id, texto: EstadisticasModelo.textoTemporada(temporada) })),
    datos.temporada === null ? "" : datos.temporada.id,
  );
  panel.querySelector("[data-temporada-campo]").hidden = datos.temporadas.length === 0;

  const estado = EstadisticasModelo.estado(datos);
  const vacio = panel.querySelector("[data-vacio]");
  const numeros = panel.querySelector("[data-numeros]");
  vacio.hidden = estado === EstadisticasModelo.CON_DATOS;
  numeros.hidden = !vacio.hidden;

  if (estado !== EstadisticasModelo.CON_DATOS) {
    const sinTemporadas = estado === EstadisticasModelo.SIN_TEMPORADAS;
    vacio.querySelector("[data-vacio-titulo]").textContent = sinTemporadas
      ? EstadisticasModelo.TEXTO_SIN_TEMPORADAS
      : EstadisticasModelo.TEXTO_SIN_DATOS;
    vacio.querySelector("[data-vacio-detalle]").textContent = sinTemporadas
      ? EstadisticasModelo.DETALLE_SIN_TEMPORADAS
      : EstadisticasModelo.DETALLE_SIN_DATOS;
    const alCalendario = vacio.querySelector("[data-vacio-enlace]");
    alCalendario.href = `temporadas-unidad.html?id=${paneles[lado].unidadId}`;
    alCalendario.hidden = !sinTemporadas;
    return;
  }

  dibujarTarjetas(panel, datos.estadisticas);
  dibujarCancelaciones(panel, datos.estadisticas);
}

function dibujarTarjetas(panel, estadisticas) {
  panel.querySelector("[data-tarjetas]").replaceChildren(
    ...EstadisticasModelo.tarjetas(estadisticas).map((tarjeta) => {
      const item = document.createElement("li");
      item.className = "tarjeta-numero";
      item.dataset.clave = tarjeta.clave;

      const etiqueta = document.createElement("p");
      etiqueta.className = "etiqueta-numero";
      etiqueta.textContent = tarjeta.etiqueta;

      const valor = document.createElement("p");
      valor.className = "valor-numero";
      valor.textContent = tarjeta.valor;

      const detalle = document.createElement("p");
      detalle.className = "ayuda";
      detalle.textContent = tarjeta.detalle;

      item.append(etiqueta, valor, detalle);
      return item;
    }),
  );
}

function dibujarCancelaciones(panel, estadisticas) {
  const total = EstadisticasModelo.totalCancelaciones(estadisticas);
  panel.querySelector("[data-cancelaciones-total]").textContent =
    total === 0 ? "Nadie canceló en esta temporada." : "Según cuánto faltaba para cobrarle el saldo al huésped:";
  panel.querySelector("[data-tramos]").hidden = total === 0;
  panel.querySelector("[data-tramos]").replaceChildren(
    ...EstadisticasModelo.cancelaciones(estadisticas).map((tramo) => {
      const item = document.createElement("li");
      const cantidad = document.createElement("strong");
      cantidad.textContent = String(tramo.cantidad);
      const etiqueta = document.createElement("span");
      etiqueta.textContent = ` ${tramo.etiqueta.toLowerCase()}`;
      item.append(cantidad, etiqueta);
      return item;
    }),
  );
}

// Con las dos unidades a la vista, marca en cada tarjeta cuál de las dos anduvo mejor. Si alguna temporada no tuvo
// una sola reserva no se marca nada: ganarle a una temporada vacía no dice nada (lo decide el modelo).
function marcarMejores() {
  for (const tarjeta of document.querySelectorAll(".tarjeta-numero")) {
    tarjeta.classList.remove("mejor");
    const aclaracion = tarjeta.querySelector(".aclaracion-mejor");
    if (aclaracion) aclaracion.remove();
  }
  if (paneles.a.datos === null || paneles.b.datos === null) return;

  for (const fila of EstadisticasModelo.comparar(paneles.a.datos.estadisticas, paneles.b.datos.estadisticas)) {
    if (fila.mejor === null || fila.mejor === "iguales") continue;
    const tarjeta = document.querySelector(`#panel-${fila.mejor} .tarjeta-numero[data-clave="${fila.clave}"]`);
    if (tarjeta === null) continue;
    tarjeta.classList.add("mejor");
    const aclaracion = document.createElement("span");
    aclaracion.className = "aclaracion-mejor";
    aclaracion.textContent = "Mejor de las dos";
    tarjeta.append(aclaracion);
  }
}

function dibujar() {
  dibujarPanel("a");
  dibujarPanel("b");
  actualizarSelectoresDeUnidad();
  marcarMejores();
  document.getElementById("comparar").hidden = paneles.b.datos !== null || unidades.length < 2;
  document.getElementById("dejar-de-comparar").hidden = paneles.b.datos === null;
  document.getElementById("estadisticas").classList.toggle("comparando", paneles.b.datos !== null);
}

// Las unidades que puede elegir un panel: en el de comparar, todas menos la que ya está mirando el otro
function opcionesDeUnidad(lado) {
  const otra = lado === "a" ? paneles.b.unidadId : paneles.a.unidadId;
  return unidades
    .filter((unidad) => unidad.id !== otra)
    .map((unidad) => ({ valor: unidad.id, texto: `${unidad.nombre} · ${unidad.localidad}` }));
}

// Deja los dos selectores de unidad al día: el de un panel no puede ofrecer la unidad que mira el otro
function actualizarSelectoresDeUnidad() {
  for (const lado of ["a", "b"]) {
    const select = document.getElementById(`panel-${lado}`).querySelector("[data-unidad]");
    select.closest("[data-unidad-campo]").hidden = unidades.length < 2;
    llenarSelect(select, opcionesDeUnidad(lado), paneles[lado].unidadId);
  }
}

// Las unidades del propietario, para los selectores. Si entra el administrador asignado, el back responde 403:
// se sigue sin selector, mirando la unidad que vino en la URL.
async function cargarUnidades() {
  try {
    const { respuesta, resultado } = await pedirAlBack("/unidades/mias");
    if (respuesta.ok) unidades = resultado.unidades;
  } catch (error) {
    console.error("No se pudieron cargar las unidades:", error);
  }
}

// Deja en la URL la unidad y la temporada que se están mirando (las del panel de la izquierda), así la página se
// puede compartir o recargar sin perder lo que se estaba mirando. El panel de comparar no va a la URL.
function actualizarUrl() {
  const { unidadId, datos } = paneles.a;
  const parametros = new URLSearchParams({ id: unidadId });
  if (datos !== null && datos.temporada !== null) parametros.set("temporada_id", datos.temporada.id);
  history.replaceState(null, "", `?${parametros}`);
  document.getElementById("enlace-volver").href = `configurar-unidad.html?id=${unidadId}`;
}

function escucharPanel(lado) {
  const panel = document.getElementById(`panel-${lado}`);
  panel.querySelector("[data-temporada]").addEventListener("change", async (evento) => {
    await cargarPanel(lado, paneles[lado].unidadId, evento.target.value);
    if (lado === "a") actualizarUrl();
  });
  panel.querySelector("[data-unidad]").addEventListener("change", async (evento) => {
    await cargarPanel(lado, Number(evento.target.value), null); // cada unidad arranca en su temporada en curso
    if (lado === "a") actualizarUrl();
  });
}

// Arma la página: controla la sesión, el menú, elige la unidad y carga el primer panel
async function cargarPagina() {
  let usuario;
  try {
    usuario = await obtenerSesion();
  } catch (error) {
    mostrarPantallaSinConexion(error);
    return;
  }
  if (usuario === null) {
    window.location.href = "../sesion/inicio-sesion.html";
    return;
  }
  armarMenu(usuario.rol);

  await cargarUnidades();
  // sin ?id= (se entra desde el menú), se muestra la primera unidad del propietario
  const unidadId = idUnidadDeLaUrl() ?? (unidades.length > 0 ? unidades[0].id : null);
  if (unidadId === null) {
    mostrarError("No encontramos esa unidad.");
    return;
  }
  document.getElementById("enlace-volver").href = `configurar-unidad.html?id=${unidadId}`;

  // con ?temporada_id= se abre esa temporada (un enlace compartido); sin él, el back muestra la que está en curso
  const pedida = Number(new URLSearchParams(window.location.search).get("temporada_id"));
  const datos = await pedirEstadisticas("a", unidadId, Number.isInteger(pedida) && pedida > 0 ? pedida : null);
  if (datos === null) {
    // No hay con qué dibujar el panel, así que #estadisticas sigue oculto: el error del panel se muestra arriba,
    // afuera, o quedaría escondido con todo lo demás y la pantalla saldría en blanco.
    const error = document.querySelector("#panel-a [data-error]");
    mostrarError(error.textContent);
    error.textContent = "";
    return;
  }
  paneles.a = { unidadId, datos };
  document.title = `Estadísticas de ${datos.unidad.nombre}`;

  escucharPanel("a");
  escucharPanel("b");
  document.getElementById("comparar").addEventListener("click", () => {
    const otra = opcionesDeUnidad("b")[0];
    if (otra !== undefined) cargarPanel("b", otra.valor, null);
  });
  document.getElementById("dejar-de-comparar").addEventListener("click", () => {
    paneles.b = { unidadId: null, datos: null };
    dibujar();
    document.getElementById("comparar").focus();
  });

  dibujar();
  actualizarUrl(); // si el back eligió la temporada, que quede a la vista en la URL
  document.getElementById("estadisticas").hidden = false;
  document.body.hidden = false;
}

cargarPagina();
