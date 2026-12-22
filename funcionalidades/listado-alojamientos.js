// Los alojamientos disponibles para una búsqueda (vistas/alojamientos/listado.html), US3.2.
// Lee la búsqueda de la URL, llama a GET /buscar y muestra una tarjeta por alojamiento con el precio final.
// Es pública: con sesión arma el menú del usuario; sin sesión muestra "Iniciar sesión" y "Registrarme".

const resumen = document.getElementById("resumen-busqueda");

// El enlace al detalle de una unidad con la misma búsqueda (la usan la tarjeta y el mapa)
function rutaDetalle(unidad, parametros) {
  const busqueda = new URLSearchParams({
    id: unidad.id,
    ingreso: parametros.get("ingreso"),
    egreso: parametros.get("egreso"),
    personas: parametros.get("personas"),
    localidad_id: parametros.get("localidad_id") ?? "", // para volver a esta misma búsqueda
  });
  return `detalle.html?${busqueda}`;
}

// El enlace a la página de una reserva grupal con la misma búsqueda (la usan la tarjeta y los pines del mapa)
function rutaGrupal(grupal, parametros) {
  const busqueda = new URLSearchParams({
    id: grupal.id,
    ingreso: parametros.get("ingreso"),
    egreso: parametros.get("egreso"),
    personas: parametros.get("personas"),
    localidad_id: parametros.get("localidad_id") ?? "",
  });
  return `grupal.html?${busqueda}`;
}

// Una tarjeta de resultado: la foto, el nombre (enlace al detalle, con la misma búsqueda), dónde queda,
// para cuántas personas y el precio final de toda la estadía
function crearTarjeta(unidad, parametros) {
  const item = document.createElement("li");
  const tarjeta = document.createElement("article");
  tarjeta.className = "tarjeta";
  tarjeta.setAttribute("data-testid", "tarjeta-alojamiento"); // para los E2E (e2e/paginas/PaginaListado.js)

  if (unidad.foto_principal !== null) {
    const foto = document.createElement("img");
    foto.src = fotoConAncho(unidad.foto_principal, 600);
    foto.alt = `Foto de ${unidad.nombre}`;
    foto.loading = "lazy"; // las fotos de más abajo se cargan recién cuando se acercan a la pantalla
    tarjeta.appendChild(foto);
  }

  const titulo = document.createElement("h2");
  const enlace = document.createElement("a");
  enlace.href = rutaDetalle(unidad, parametros);
  enlace.textContent = unidad.nombre;
  titulo.appendChild(enlace);

  const lugar = document.createElement("p");
  lugar.textContent = `${unidad.localidad}, ${unidad.provincia} · Hasta ${unidad.capacidad} ${unidad.capacidad === 1 ? "persona" : "personas"}`;
  // con búsqueda por cercanía, a cuánto queda del punto elegido (mapa.js)
  if (unidad.distancia_metros != null) lugar.append(` · ${textoDistancia(unidad.distancia_metros)}`);

  const precio = document.createElement("p");
  precio.className = "precio";
  const total = document.createElement("strong");
  total.textContent = formatearPrecio(unidad.precio_total);
  // Descuento por estadía larga (US2.10): el precio de las noches tachado antes del total con el descuento
  if (DescuentosModelo.tieneDescuento(unidad)) {
    const anterior = document.createElement("s");
    anterior.textContent = formatearPrecio(unidad.importe_sin_descuento);
    precio.append(anterior, " ");
  }
  precio.append(
    total,
    ` por ${unidad.noches} ${unidad.noches === 1 ? "noche" : "noches"}, precio final`,
  );

  tarjeta.append(titulo, lugar, precio);
  // al pasar el mouse por la tarjeta, se resalta su precio en el mapa (mapa.js)
  tarjeta.addEventListener("mouseenter", () => resaltarEnMapa(unidad.id, true));
  tarjeta.addEventListener("mouseleave", () => resaltarEnMapa(unidad.id, false));
  if (DescuentosModelo.tieneDescuento(unidad)) {
    const etiqueta = document.createElement("p");
    etiqueta.className = "ayuda";
    etiqueta.textContent = `${DescuentosModelo.textoPorcentaje(unidad.porcentaje_descuento)} de descuento por estadía larga`;
    tarjeta.append(etiqueta);
  }
  item.appendChild(tarjeta);
  return item;
}

// Una tarjeta de una reserva grupal (US4.4): varias unidades que se reservan juntas, armada por el back con las que
// están libres en estas fechas. Lleva al detalle de la grupal, donde se eligen las unidades.
function crearTarjetaGrupal(grupal, parametros) {
  const item = document.createElement("li");
  const tarjeta = document.createElement("article");
  tarjeta.className = "tarjeta tarjeta-grupal";
  tarjeta.setAttribute("data-testid", "tarjeta-grupal"); // para los E2E (e2e/paginas/PaginaListado.js)

  const foto = grupal.unidades.find((unidad) => unidad.foto_principal)?.foto_principal;
  if (foto) {
    const imagen = document.createElement("img");
    imagen.src = fotoConAncho(foto, 600);
    imagen.alt = `Foto de ${grupal.titulo}`;
    imagen.loading = "lazy";
    tarjeta.appendChild(imagen);
  }

  const etiqueta = document.createElement("p");
  etiqueta.className = "etiqueta-grupal";
  etiqueta.textContent = `Reserva grupal · ${grupal.unidades.length} unidades`;

  const titulo = document.createElement("h2");
  const enlace = document.createElement("a");
  enlace.href = rutaGrupal(grupal, parametros);
  enlace.textContent = grupal.titulo;
  titulo.appendChild(enlace);

  const lugar = document.createElement("p");
  lugar.textContent = `${grupal.localidad}, ${grupal.provincia} · Hasta ${grupal.capacidad} personas en total`;
  const unidades = document.createElement("p");
  unidades.className = "ayuda";
  unidades.textContent = grupal.unidades.map((unidad) => `${unidad.nombre} (${unidad.capacidad})`).join(" · ");

  const precio = document.createElement("p");
  precio.className = "precio";
  const total = document.createElement("strong");
  total.textContent = formatearPrecio(grupal.precio_total);
  precio.append(total, ` por ${grupal.noches} ${grupal.noches === 1 ? "noche" : "noches"}, todas las unidades`);

  tarjeta.append(etiqueta, titulo, lugar, unidades, precio);
  // al pasar el mouse por la tarjeta, se resaltan en el mapa los pines de todas sus unidades (mapa.js)
  const resaltarUnidades = resaltar => grupal.unidades.forEach(unidad => resaltarEnMapa(clavePinGrupal(grupal.id, unidad.id), resaltar));
  tarjeta.addEventListener("mouseenter", () => resaltarUnidades(true));
  tarjeta.addEventListener("mouseleave", () => resaltarUnidades(false));
  item.appendChild(tarjeta);
  return item;
}

// Cambia la zona de la búsqueda por cercanía en la URL y vuelve a buscar. Queda en la URL para que la búsqueda se
// pueda recargar o compartir tal cual. desdeElMapa: el huésped movió el mapa (el mapa se queda donde está);
// cercaDeMi: la zona es la ubicación del huésped (se muestran las distancias y el círculo).
function cambiarZona(zona, { desdeElMapa = false, cercaDeMi = false } = {}) {
  const parametros = new URLSearchParams(window.location.search);
  parametros.set("cerca_lat", zona.latitud.toFixed(6));
  parametros.set("cerca_lng", zona.longitud.toFixed(6));
  parametros.set("radio_km", String(zona.radio_km));
  if (cercaDeMi) parametros.set("cerca_de_mi", "1");
  else parametros.delete("cerca_de_mi");
  history.replaceState(null, "", `?${parametros}`);
  buscar({ desdeElMapa });
}

// El número de la última búsqueda pedida: si el huésped mueve el mapa varias veces seguidas, solo se dibuja la
// respuesta de la última (una anterior que llega tarde se descarta)
let ultimaBusqueda = 0;

// Busca con lo que vino en la URL y dibuja los resultados (o por qué no hay).
// desdeElMapa: la pidió el mapa al moverse; el mapa y la lista quedan a la vista mientras llega la respuesta.
async function buscar({ desdeElMapa = false } = {}) {
  const numero = ++ultimaBusqueda;
  const parametros = new URLSearchParams(window.location.search);
  const lista = document.getElementById("resultados");
  const vacio = document.getElementById("estado-resultados");
  const retry = document.getElementById("reintentar-busqueda");
  const titulo = document.getElementById("titulo-resultados");
  const mostrarVacio = (encabezado, texto, reintentar = false) => {
    vacio.hidden = false;
    document.getElementById("titulo-vacio").textContent = encabezado;
    document.getElementById("texto-vacio").textContent = texto;
    retry.hidden = !reintentar;
    resumen.textContent = "";
  };
  if (desdeElMapa) {
    mapaBuscando(true); // mapa.js
  } else {
    document.getElementById("vista-mapa").hidden = true;
    document.getElementById("aviso-cerca").hidden = true;
    document.getElementById("controles-resultados").hidden = true;
    lista.replaceChildren();
  }
  vacio.hidden = true;
  if (!parametros.get("ingreso") || !parametros.get("egreso")) {
    mostrarVacio(
      "Elegí cuándo querés viajar",
      "Completá las fechas y la cantidad de huéspedes para ver disponibilidad.",
    );
    return;
  }
  const zona = zonaDeLaBusqueda(parametros); // mapa.js: la búsqueda por cercanía, si se eligió una zona
  const busqueda = new URLSearchParams({
    // con una zona manda el mapa, no el destino (como en Airbnb); una búsqueda nueva desde el buscador vuelve al destino
    localidad_id: zona ? "" : (parametros.get("localidad_id") ?? ""),
    ingreso: parametros.get("ingreso"),
    egreso: parametros.get("egreso"),
    personas: parametros.get("personas") ?? "",
  });
  if (zona) {
    busqueda.set("cerca_lat", zona.latitud);
    busqueda.set("cerca_lng", zona.longitud);
    busqueda.set("radio_km", zona.radio_km);
  }
  resumen.textContent = "Buscando alojamientos…";
  lista.setAttribute("aria-busy", "true");
  retry.disabled = true;
  try {
    const { respuesta, resultado } = await pedirAlBack(`/buscar?${busqueda}`);
    if (numero !== ultimaBusqueda) return; // ya se pidió otra (el huésped siguió moviendo el mapa)
    if (!respuesta.ok) {
      if (respuesta.status >= 500)
        throw new Error(resultado.error || MENSAJE_SIN_CONEXION);
      titulo.textContent = "Revisá tu búsqueda";
      document.getElementById("busqueda-editar").open = true;
      mostrarVacio("Falta ajustar un dato", resultado.error);
      return;
    }
    // al buscar moviendo el mapa, solo lo que se ve (el back busca en el círculo que cubre la vista); y las distancias,
    // solo con "Cerca de mí": medidas desde el centro del mapa no le dicen nada al huésped
    if (desdeElMapa) resultado.unidades = resultado.unidades.filter(dentroDeLaVista);
    if (!zona?.cercaDeMi) resultado.unidades.forEach(unidad => delete unidad.distancia_metros);
    const grupales = resultado.grupales ?? []; // las reservas grupales que corresponden a esta búsqueda (US4.4)
    const cantidad = resultado.unidades.length + grupales.length;
    titulo.textContent =
      cantidad === 0
        ? "Busquemos otras fechas"
        : `${cantidad} ${cantidad === 1 ? "alojamiento disponible" : "alojamientos disponibles"}`;
    // el mapa (con destino o zona) o la oferta de "Cerca de mí" (sin destino); con mapa, se ve aunque no haya resultados
    prepararMapaResultados(resultado.unidades, parametros, resultado.centro, cambiarZona, desdeElMapa, grupales);
    if (!cantidad) {
      lista.replaceChildren();
      document.getElementById("controles-resultados").hidden = true;
      mostrarVacio(
        zona ? "No hay lugar en esta parte del mapa" : "No encontramos lugar para esa búsqueda",
        zona
          ? "Mové o alejá el mapa para ver más alojamientos."
          : "Probá otras fechas, menos huéspedes o un destino distinto.",
      );
      return;
    }
    const opciones = [
      ...grupales.map(dato => ({dato, crear: crearTarjetaGrupal})),
      ...resultado.unidades.map(dato => ({dato, crear: crearTarjeta})),
    ];
    const orden = document.getElementById("orden-resultados");
    // "Más cerca" solo tiene sentido con "Cerca de mí": aparece y queda elegido; si no, se esconde
    const masCerca = orden.querySelector('option[value="distancia"]');
    masCerca.hidden = !zona?.cercaDeMi;
    if (zona?.cercaDeMi) orden.value = "distancia";
    else if (orden.value === "distancia") orden.value = "precio-asc";
    const mostrar = () => {
      const ordenadas = [...opciones].sort((a, b) => {
        if (orden.value === "distancia") return (a.dato.distancia_metros ?? Infinity) - (b.dato.distancia_metros ?? Infinity);
        if (orden.value === "capacidad") return Number(b.dato.capacidad) - Number(a.dato.capacidad) || Number(a.dato.precio_total) - Number(b.dato.precio_total);
        return (Number(a.dato.precio_total) - Number(b.dato.precio_total)) * (orden.value === "precio-desc" ? -1 : 1);
      });
      lista.replaceChildren(...ordenadas.map(o => o.crear(o.dato, parametros)));
      resumen.textContent = `Precio final de toda la estadía · ${orden.options[orden.selectedIndex].text}`;
    };
    orden.onchange = mostrar;
    document.getElementById("controles-resultados").hidden = false;
    mostrar();
  } catch (error) {
    console.error("No se pudieron cargar los alojamientos:", error);
    titulo.textContent = "Alojamientos";
    mostrarVacio(
      "No pudimos cargar los resultados",
      "Tu búsqueda está guardada. Revisá la conexión y volvé a intentar.",
      true,
    );
  } finally {
    if (numero === ultimaBusqueda) {
      lista.setAttribute("aria-busy", "false");
      retry.disabled = false;
      mapaBuscando(false);
    }
  }
}

armarEncabezadoPublico(); // unidades-comun.js
document.getElementById("ajustar-busqueda").addEventListener("click", () => {
  document.getElementById("busqueda-editar").open = true;
  document.querySelector("#form-busqueda input[name=ingreso]").focus();
});
document
  .getElementById("reintentar-busqueda")
  .addEventListener("click", buscar);
prepararBusqueda().then(buscar);
