// Las estadísticas de una unidad en un período (vistas/unidades/estadisticas-unidad.html?id=5&desde=…&hasta=…), RF-12.
// Pide GET /unidades/estadisticas y dibuja la ocupación, la tarifa promedio, la estadía promedio, los huéspedes
// recurrentes y las cancelaciones por tramo. Las cuentas vienen hechas del back; cómo se leen, de EstadisticasModelo.
//
// El período se elige por fechas, o con un atajo (este mes, las temporadas de la unidad…). Es uno solo para toda
// la página: así una unidad sin temporadas también se puede ver y comparar.
//
// Lo que pidió Marisa: "Comparar con otra unidad" abre un segundo panel igual al primero. Los dos paneles son la
// misma ruta pedida dos veces, con el mismo período, y la tarjeta que anduvo mejor queda marcada.
//
// La ven el propietario y el administrador asignado. El selector de unidades es del propietario (son las suyas);
// el administrador entra desde su cartera, con la unidad ya en la URL.

const paneles = {
  a: { unidadId: null, datos: null },
  b: { unidadId: null, datos: null }, // el de comparar: vacío hasta que elija una unidad
};
let unidades = []; // las del propietario, para los selectores; vacío si entra el administrador
let periodo = null; // {desde, hasta}: las fechas que se están mirando en los dos paneles

// Muestra un error que impide seguir (unidad ajena, id inválido, sin conexión) y deja la página a la vista
function mostrarError(texto) {
  document.getElementById("mensaje-error").textContent = texto;
  document.body.hidden = false;
}

// Pide las estadísticas de una unidad. `consulta` es {desde, hasta}, {temporada_id} (un enlace viejo) o {} para que
// el back elija el período. Devuelve el JSON del back, o null si no se pudo (ya mostró el error en el panel).
async function pedirEstadisticas(lado, unidadId, consulta) {
  const panel = document.getElementById(`panel-${lado}`);
  const error = panel.querySelector("[data-error]");
  error.textContent = "";

  const parametros = new URLSearchParams({ id: unidadId, ...consulta });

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

// Carga (o recarga) un panel con el período de la página y vuelve a dibujar los dos: la comparación depende de los
// dos a la vez
async function cargarPanel(lado, unidadId) {
  const datos = await pedirEstadisticas(lado, unidadId, periodo);
  if (datos !== null) paneles[lado] = { unidadId, datos };
  dibujar(); // aunque haya fallado: los selectores vuelven a lo que sí se está mostrando, y el error queda a la vista
}

// Cambia el período de la página: lo valida, recarga los paneles que estén abiertos y lo deja en la URL
async function cambiarPeriodo(desde, hasta) {
  const error = document.getElementById("error-periodo");
  error.textContent = EstadisticasModelo.errorDelPeriodo(desde, hasta) ?? "";
  if (error.textContent !== "") return;

  periodo = { desde, hasta };
  const abiertos = ["a", "b"].filter((lado) => paneles[lado].unidadId !== null);
  await Promise.all(abiertos.map((lado) => pedirEstadisticas(lado, paneles[lado].unidadId, periodo)
    .then((datos) => { if (datos !== null) paneles[lado] = { unidadId: paneles[lado].unidadId, datos }; })));
  dibujar();
  actualizarUrl();
}

// "AAAA-MM-DD" de hoy, en la hora de Argentina (la misma que usa el back)
function hoy() {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Argentina/Buenos_Aires" }).format(new Date());
}

// El formulario del período al día: las fechas que se miran, los atajos (con las temporadas de la unidad de la
// izquierda), el texto del período y el aviso de las noches que todavía no pasaron
function dibujarPeriodo() {
  const { datos } = paneles.a;
  document.getElementById("periodo-desde").value = periodo.desde;
  document.getElementById("periodo-hasta").value = periodo.hasta;

  const atajos = EstadisticasModelo.atajos(hoy(), datos?.temporadas ?? []);
  const elegido = atajos.find((atajo) => atajo.desde === periodo.desde && atajo.hasta === periodo.hasta);
  llenarSelect(
    document.getElementById("periodo-atajo"),
    [{ valor: "", texto: elegido ? "Otro período…" : "Elegí un período…" }, ...atajos.map(({ valor, texto }) => ({ valor, texto }))],
    elegido?.valor ?? "",
  );

  document.getElementById("texto-periodo").textContent = EstadisticasModelo.textoPeriodo(periodo, datos?.temporada ?? null);
  document.getElementById("aviso-por-venir").hidden = periodo.hasta < hoy();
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

// Dibuja un panel completo: el nombre de la unidad y, según el estado, las tarjetas o el mensaje de que en esas
// fechas no hubo movimiento.
function dibujarPanel(lado) {
  const panel = document.getElementById(`panel-${lado}`);
  const { datos } = paneles[lado];
  panel.hidden = datos === null;
  if (datos === null) return;

  panel.querySelector("[data-nombre]").textContent = datos.unidad.nombre;

  const estado = EstadisticasModelo.estado(datos);
  const vacio = panel.querySelector("[data-vacio]");
  const numeros = panel.querySelector("[data-numeros]");
  vacio.hidden = estado === EstadisticasModelo.CON_DATOS;
  numeros.hidden = !vacio.hidden;

  if (estado !== EstadisticasModelo.CON_DATOS) {
    vacio.querySelector("[data-vacio-titulo]").textContent = EstadisticasModelo.textoSinDatos(datos);
    vacio.querySelector("[data-vacio-detalle]").textContent = EstadisticasModelo.DETALLE_SIN_DATOS;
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
    total === 0 ? "Nadie canceló en estas fechas." : "Según cuánto faltaba para cobrarle el saldo al huésped:";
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

// Con las dos unidades a la vista, marca en cada tarjeta cuál de las dos anduvo mejor. Si alguna no tuvo una sola
// reserva en el período no se marca nada: ganarle a una unidad sin movimiento no dice nada (lo decide el modelo).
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

// Dibuja toda la página con lo que se está mirando: el período, los dos paneles y los botones de comparar
function dibujar() {
  dibujarPeriodo();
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

// Deja en la URL la unidad de la izquierda y el período, así la página se puede compartir o recargar sin perder lo
// que se estaba mirando. El panel de comparar no va a la URL.
function actualizarUrl() {
  const { unidadId } = paneles.a;
  const parametros = new URLSearchParams({ id: unidadId, desde: periodo.desde, hasta: periodo.hasta });
  history.replaceState(null, "", `?${parametros}`);
  document.getElementById("enlace-volver").href = `configurar-unidad.html?id=${unidadId}`;
}

// Elegir otra unidad en un panel la carga con el mismo período
function escucharPanel(lado) {
  const panel = document.getElementById(`panel-${lado}`);
  panel.querySelector("[data-unidad]").addEventListener("change", async (evento) => {
    await cargarPanel(lado, Number(evento.target.value));
    if (lado === "a") actualizarUrl();
  });
}

// El formulario del período: "Ver estadísticas" con las fechas escritas, o un atajo que las completa y las aplica
function escucharPeriodo() {
  document.getElementById("form-periodo").addEventListener("submit", (evento) => {
    evento.preventDefault();
    cambiarPeriodo(document.getElementById("periodo-desde").value, document.getElementById("periodo-hasta").value);
  });
  document.getElementById("periodo-atajo").addEventListener("change", (evento) => {
    const atajo = EstadisticasModelo.atajos(hoy(), paneles.a.datos?.temporadas ?? [])
      .find(({ valor }) => valor === evento.target.value);
    if (atajo !== undefined) cambiarPeriodo(atajo.desde, atajo.hasta);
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

  // con ?desde=&hasta= se abren esas fechas; con ?temporada_id= (un enlace de antes), esa temporada; sin nada, el
  // back elige: la temporada en curso o, si la unidad no tiene, las últimas 30 noches
  const url = new URLSearchParams(window.location.search);
  const pedida = Number(url.get("temporada_id"));
  let consulta = {};
  if (url.get("desde") && url.get("hasta")) consulta = { desde: url.get("desde"), hasta: url.get("hasta") };
  else if (Number.isInteger(pedida) && pedida > 0) consulta = { temporada_id: pedida };
  const datos = await pedirEstadisticas("a", unidadId, consulta);
  if (datos === null) {
    // No hay con qué dibujar el panel, así que #estadisticas sigue oculto: el error del panel se muestra arriba,
    // afuera, o quedaría escondido con todo lo demás y la pantalla saldría en blanco.
    const error = document.querySelector("#panel-a [data-error]");
    mostrarError(error.textContent);
    error.textContent = "";
    return;
  }
  paneles.a = { unidadId, datos };
  periodo = { desde: datos.periodo.desde, hasta: datos.periodo.hasta };
  document.title = `Estadísticas de ${datos.unidad.nombre}`;

  escucharPanel("a");
  escucharPanel("b");
  escucharPeriodo();
  document.getElementById("comparar").addEventListener("click", () => {
    const otra = opcionesDeUnidad("b")[0];
    if (otra !== undefined) cargarPanel("b", otra.valor);
  });
  document.getElementById("dejar-de-comparar").addEventListener("click", () => {
    paneles.b = { unidadId: null, datos: null };
    dibujar();
    document.getElementById("comparar").focus();
  });

  dibujar();
  actualizarUrl(); // si el back eligió el período, que quede a la vista en la URL
  document.getElementById("estadisticas").hidden = false;
  document.body.hidden = false;
}

cargarPagina();
