// Mapas públicos de HayLugar (US2.12 y US3.4), con Leaflet y OpenStreetMap. Las teselas se solicitan al abrir el mapa.

// Crea el mapa en el <div id="mapa"> de la página, centrado en la Argentina. Sin zoom con la rueda del mouse,
// salvo que se pida (opciones de Leaflet): en una página que se scrollea, la rueda tiene que bajar la página.
function crearMapa(opciones = {}) {
  const mapa = L.map("mapa", { scrollWheelZoom: false, ...opciones }).setView([-38.4, -63.6], 4);
  L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
    maxZoom: 19,
    attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
  }).addTo(mapa);
  return mapa;
}

// El propietario elige el punto público con el mapa o con el teclado.
function prepararMapaPropietario(form, datos = {}) {
  const { latitud, longitud } = form.elements;
  const panel = document.getElementById("ubicacion-publica");
  for (const campo of ["latitud", "longitud", "barrio", "metros_playa", "metros_centro"]) {
    form.elements[campo].value = datos[campo] ?? "";
  }
  let mapa, marcador;
  // Vuelve a poner el marcador donde dicen la latitud y la longitud (y las hace obligatorias de a pares)
  function actualizar() {
    latitud.required = longitud.value !== "";
    longitud.required = latitud.value !== "";
    if (!mapa) return;
    if (marcador) marcador.remove();
    if (!latitud.value || !longitud.value || !latitud.validity.valid || !longitud.validity.valid) return;
    const punto = [Number(latitud.value), Number(longitud.value)];
    marcador = L.marker(punto).addTo(mapa);
    mapa.setView(punto, Math.max(14, mapa.getZoom()));
  }
  panel.addEventListener("toggle", () => {
    if (!panel.open) return;
    if (!mapa) {
      mapa = crearMapa();
      mapa.on("click", ({ latlng }) => {
        latitud.value = latlng.lat.toFixed(6);
        longitud.value = latlng.wrap().lng.toFixed(6);
        actualizar();
      });
    }
    mapa.invalidateSize();
    actualizar();
  });
  latitud.addEventListener("change", actualizar);
  longitud.addEventListener("change", actualizar);
  document.getElementById("quitar-ubicacion").addEventListener("click", () => {
    latitud.value = longitud.value = "";
    actualizar();
  });
}

// "a 750 m" o "a 1,2 km": la distancia de una unidad al punto de la búsqueda por cercanía
function textoDistancia(metros) {
  if (metros < 1000) return `a ${Math.round(metros)} m`;
  return `a ${(metros / 1000).toLocaleString("es-AR", { maximumFractionDigits: 1 })} km`;
}

// El radio, en km, del círculo más grande que entra en lo que se ve del mapa (entre 0,1 y 50, el rango del back)
function radioVisibleKm(centro, esquinaNorEste) {
  const alto = L.latLng(esquinaNorEste.lat, centro.lng).distanceTo(centro);
  const ancho = L.latLng(centro.lat, esquinaNorEste.lng).distanceTo(centro);
  return Math.min(50, Math.max(0.1, Math.round(Math.min(alto, ancho) / 100) / 10));
}

// La zona de la búsqueda por cercanía que vino en la URL ({latitud, longitud, radio_km}), o null si no hay
function zonaDeLaBusqueda(parametros) {
  if (!parametros.get("cerca_lat") || !parametros.get("cerca_lng")) return null;
  return {
    latitud: Number(parametros.get("cerca_lat")),
    longitud: Number(parametros.get("cerca_lng")),
    radio_km: Number(parametros.get("radio_km") || 5),
  };
}

// Si el listado lleva mapa: cuando se buscó en una localidad o cerca de un punto. Sin ubicación no hay mapa
// (como en Airbnb): se ofrece "Cerca de mí" y el mapa aparece recién si el huésped lo usa.
function listadoConMapa(parametros) {
  return Boolean(parametros.get("localidad_id")) || zonaDeLaBusqueda(parametros) !== null;
}

// Pide la ubicación al navegador y, si la da, llama a alUbicar({latitud, longitud, radio_km: 5}).
// Si no puede (sin permiso, sin GPS), escribe en estado qué pasó.
function buscarCercaDeMi(estado, alUbicar) {
  if (!navigator.geolocation) {
    estado.textContent = "Este navegador no puede darnos tu ubicación.";
    return;
  }
  estado.textContent = "Buscando tu ubicación…";
  navigator.geolocation.getCurrentPosition(
    ({ coords }) => alUbicar({ latitud: coords.latitude, longitud: coords.longitude, radio_km: 5 }),
    () => { estado.textContent = "No pudimos usar tu ubicación. Revisá que el navegador tenga permiso y volvé a intentar."; },
    { timeout: 10000 },
  );
}

// El mapa del listado se crea una sola vez y se reusa en cada búsqueda (Leaflet no deja crear dos en el mismo lugar).
// movidoPorCodigo distingue cuando lo mueve la página (al acomodarlo a los resultados) de cuando lo mueve el huésped.
let mapaResultados = null;

// Un control de Leaflet con un botón (arriba a la derecha): pantalla completa y salir de ella
function controlPantallaCompleta(panel) {
  const Control = L.Control.extend({
    // Arma el botón; Leaflet lo ubica en la esquina y evita que el clic mueva el mapa
    onAdd() {
      const boton = L.DomUtil.create("button", "control-pantalla-completa");
      boton.type = "button";
      const actualizar = () => {
        const completa = panel.classList.contains("pantalla-completa");
        boton.textContent = completa ? "✕" : "⛶";
        boton.setAttribute("aria-label", completa ? "Salir de pantalla completa" : "Ver el mapa en pantalla completa");
        boton.title = boton.getAttribute("aria-label");
      };
      L.DomEvent.disableClickPropagation(boton);
      boton.addEventListener("click", () => {
        panel.classList.toggle("pantalla-completa");
        document.body.classList.toggle("mapa-a-pantalla-completa", panel.classList.contains("pantalla-completa"));
        actualizar();
        moverMapa(mapa => mapa.invalidateSize()); // cambió el tamaño: Leaflet lo vuelve a medir
      });
      document.addEventListener("keydown", evento => {
        if (evento.key === "Escape" && panel.classList.contains("pantalla-completa")) boton.click();
      });
      actualizar();
      return boton;
    },
  });
  return new Control({ position: "topright" });
}

// Crea el mapa del listado la primera vez: zoom con la rueda del mouse, pantalla completa, y el botón
// "Buscar en esta zona" que aparece cuando el huésped mueve o acerca el mapa
function crearMapaResultados(panel) {
  const mapa = crearMapa({ scrollWheelZoom: true });
  mapaResultados = { mapa, puntos: L.featureGroup().addTo(mapa), zona: L.layerGroup().addTo(mapa), pines: new Map(), movidoPorCodigo: false };
  controlPantallaCompleta(panel).addTo(mapa);
  mapa.on("moveend", () => {
    if (!mapaResultados.movidoPorCodigo) document.getElementById("buscar-zona").hidden = false;
  });
}

// Mueve el mapa desde el código (sin animación, así moveend llega enseguida) sin que cuente como un movimiento del huésped
function moverMapa(mover) {
  mapaResultados.movidoPorCodigo = true;
  mover(mapaResultados.mapa);
  mapaResultados.movidoPorCodigo = false;
}

// Un pin con el precio, como en Airbnb. El texto se arma con textContent: el nombre nunca se interpreta como HTML.
function pinDePrecio(unidad) {
  const etiqueta = document.createElement("span");
  etiqueta.textContent = formatearPrecio(unidad.precio_total).replace(/,00$/, ""); // "$ 240.000": sin centavos, que en el pin sobran
  etiqueta.setAttribute("aria-label", `${unidad.nombre}: ${etiqueta.textContent}`);
  etiqueta.setAttribute("data-testid", "pin-precio");
  return L.divIcon({ className: "pin-precio", html: etiqueta, iconSize: [0, 0] });
}

// La tarjetita que se abre al tocar un pin: foto, nombre (enlace al detalle) y precio
function tarjetaDelPin(unidad, parametros) {
  const tarjeta = document.createElement("div");
  tarjeta.className = "tarjeta-pin";
  if (unidad.foto_principal) {
    const foto = document.createElement("img");
    foto.src = fotoConAncho(unidad.foto_principal, 320);
    foto.alt = `Foto de ${unidad.nombre}`;
    tarjeta.append(foto);
  }
  const enlace = document.createElement("a");
  enlace.href = rutaDetalle(unidad, parametros);
  enlace.textContent = unidad.nombre;
  const precio = document.createElement("p");
  precio.textContent = `${formatearPrecio(unidad.precio_total)} · ${unidad.noches} ${unidad.noches === 1 ? "noche" : "noches"}`;
  tarjeta.append(enlace, precio);
  return tarjeta;
}

// Resalta (o deja de resaltar) el pin de una unidad: se usa al pasar el mouse por su tarjeta en la lista
function resaltarEnMapa(unidadId, resaltar) {
  const pin = mapaResultados?.pines.get(unidadId);
  if (!pin) return;
  pin.getElement()?.classList.toggle("activo", resaltar);
  if (resaltar) pin.setZIndexOffset(1000); else pin.setZIndexOffset(0);
}

// Arma el mapa del listado (US3.4): fijo a la derecha, con un pin de precio por alojamiento ubicado. Arranca en los
// resultados, o en el centro de la localidad, o en la zona buscada (con su círculo). Si el huésped lo mueve, aparece
// "Buscar en esta zona". alCambiarZona(zona | null) vuelve a buscar con esa zona, o sin zona.
// Sin localidad ni zona no hay mapa: se ofrece "Cerca de mí".
function prepararMapaResultados(unidades, parametros, centro, alCambiarZona) {
  const panel = document.getElementById("vista-mapa");
  const aviso = document.getElementById("aviso-cerca");
  const estado = document.getElementById("estado-zona");
  const zona = zonaDeLaBusqueda(parametros);
  const conMapa = listadoConMapa(parametros);
  panel.hidden = !conMapa;
  aviso.hidden = conMapa;
  document.getElementById("zona-resultados").classList.toggle("con-mapa", conMapa);
  document.getElementById("cerca-de-mi").onclick = () => buscarCercaDeMi(document.getElementById("estado-ubicacion"), alCambiarZona);
  estado.textContent = zona
    ? `Alojamientos a menos de ${textoDistancia(zona.radio_km * 1000).slice(2)} del punto marcado en el mapa.`
    : "";
  if (!conMapa) return;

  if (!mapaResultados) crearMapaResultados(panel);
  const { mapa, puntos } = mapaResultados;
  moverMapa(mapa => mapa.invalidateSize()); // el panel pudo haber estado oculto: Leaflet tiene que volver a medirlo
  document.getElementById("buscar-zona").hidden = true;
  document.getElementById("quitar-zona").hidden = !zona;
  document.getElementById("buscar-zona").onclick = () => {
    const centroVisible = mapa.getCenter();
    alCambiarZona({ latitud: centroVisible.lat, longitud: centroVisible.wrap().lng, radio_km: radioVisibleKm(centroVisible, mapa.getBounds().getNorthEast()) });
  };
  document.getElementById("cerca-de-mi-mapa").onclick = () => buscarCercaDeMi(estado, alCambiarZona);
  document.getElementById("quitar-zona").onclick = () => alCambiarZona(null);

  puntos.clearLayers();
  mapaResultados.zona.clearLayers();
  mapaResultados.pines.clear();
  for (const unidad of unidades.filter(u => u.ubicacion)) {
    const pin = L.marker([unidad.ubicacion.latitud, unidad.ubicacion.longitud], { icon: pinDePrecio(unidad) })
      .addTo(puntos)
      .bindPopup(tarjetaDelPin(unidad, parametros), { closeButton: false, minWidth: 200 });
    mapaResultados.pines.set(unidad.id, pin);
  }

  moverMapa(mapa => {
    if (zona) {
      // la zona buscada: el círculo y su centro; el mapa se acomoda a la zona, haya o no resultados
      const circulo = L.circle([zona.latitud, zona.longitud], { radius: zona.radio_km * 1000, weight: 2, fillOpacity: 0.06 })
        .addTo(mapaResultados.zona);
      L.circleMarker([zona.latitud, zona.longitud], { radius: 5 }).addTo(mapaResultados.zona);
      mapa.fitBounds(circulo.getBounds(), { padding: [24, 24], animate: false });
    } else if (puntos.getLayers().length) {
      mapa.fitBounds(puntos.getBounds(), { padding: [48, 48], maxZoom: 15, animate: false });
    } else if (centro) {
      mapa.setView([Number(centro.latitud), Number(centro.longitud)], 13, { animate: false });
    }
  });
}

// El barrio y las distancias que cargó el propietario, en una línea: "Barrio Bosque · a 400 m de la playa · a 1.200 m del centro"
function textoCercania(ubicacion) {
  const partes = [];
  if (ubicacion.barrio) partes.push(`Barrio ${ubicacion.barrio}`);
  if (ubicacion.metros_playa != null) partes.push(`a ${Number(ubicacion.metros_playa).toLocaleString("es-AR")} m de la playa`);
  if (ubicacion.metros_centro != null) partes.push(`a ${Number(ubicacion.metros_centro).toLocaleString("es-AR")} m del centro`);
  return partes.join(" · ");
}

// El mapa del detalle (US3.2): el punto público que eligió el propietario, con su barrio y distancias.
// Sin ubicación, la sección queda oculta. Se llama con la página ya visible, para que Leaflet sepa el tamaño del mapa.
function prepararMapaDetalle(ubicacion, nombre) {
  const seccion = document.getElementById("seccion-ubicacion");
  seccion.hidden = !ubicacion;
  if (!ubicacion) return;
  const cercania = document.getElementById("cercania");
  cercania.textContent = textoCercania(ubicacion);
  cercania.hidden = cercania.textContent === "";
  const punto = [Number(ubicacion.latitud), Number(ubicacion.longitud)];
  const mapa = crearMapa();
  mapa.setView(punto, 15);
  L.marker(punto, { alt: `Ubicación aproximada de ${nombre}` }).addTo(mapa);
}

if (typeof module !== "undefined") module.exports = { textoCercania, textoDistancia, listadoConMapa };
