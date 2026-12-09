// Mapas públicos de HayLugar (US2.12 y US3.4), con Leaflet y OpenStreetMap. Las teselas se solicitan al abrir el mapa.

// Crea el mapa en el <div id="mapa"> de la página, centrado en la Argentina
function crearMapa() {
  const mapa = L.map("mapa", { scrollWheelZoom: false }).setView([-38.4, -63.6], 4);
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

// Filtra solo unidades ubicadas. Una distancia desconocida queda después de las informadas.
function unidadesEnMapa(unidades, barrio, orden) {
  const visibles = unidades.filter(u => u.ubicacion && (!barrio || u.ubicacion.barrio === barrio));
  if (orden) visibles.sort((a, b) =>
    (a.ubicacion[orden] ?? Infinity) - (b.ubicacion[orden] ?? Infinity));
  return visibles;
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

// El mapa del listado se crea una sola vez y se reusa en cada búsqueda: Leaflet no deja crear dos en el mismo lugar
let mapaResultados = null;

// Arma el mapa del listado (US3.4): los alojamientos con ubicación, el filtro por barrio, el orden por distancia a la
// playa o al centro, y la búsqueda por cercanía ("Buscar en esta zona" y "Cerca de mí"). alCambiarZona(zona | null)
// vuelve a buscar con esa zona, o sin zona. Con una zona elegida, el panel se muestra aunque no haya resultados.
function prepararMapaResultados(unidades, parametros, alCambiarZona) {
  const panel = document.getElementById("vista-mapa");
  const barrios = document.getElementById("mapa-barrio");
  const orden = document.getElementById("mapa-orden");
  const lista = document.getElementById("mapa-unidades");
  const estado = document.getElementById("estado-zona");
  const zona = zonaDeLaBusqueda(parametros);
  panel.hidden = !zona && !unidades.some(u => u.ubicacion);
  if (panel.hidden) return;
  if (zona) panel.open = true;
  document.getElementById("quitar-zona").hidden = !zona;
  estado.textContent = zona
    ? `Alojamientos a menos de ${textoDistancia(zona.radio_km * 1000).slice(2)} del punto marcado en el mapa.`
    : "Mové o acercá el mapa y tocá «Buscar en esta zona», o buscá cerca de donde estás.";
  const nombres = unidades.map(u => u.ubicacion?.barrio).filter(Boolean);
  barrios.replaceChildren(new Option("Todos los barrios", ""));
  for (const nombre of [...new Set(nombres)].sort()) barrios.add(new Option(nombre, nombre));

  document.getElementById("buscar-zona").onclick = () => {
    const mapa = mapaResultados.mapa;
    const centro = mapa.getCenter();
    alCambiarZona({ latitud: centro.lat, longitud: centro.wrap().lng, radio_km: radioVisibleKm(centro, mapa.getBounds().getNorthEast()) });
  };
  document.getElementById("cerca-de-mi").onclick = () => {
    if (!navigator.geolocation) {
      estado.textContent = "Este navegador no puede darnos tu ubicación. Mové el mapa y tocá «Buscar en esta zona».";
      return;
    }
    estado.textContent = "Buscando tu ubicación…";
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => alCambiarZona({ latitud: coords.latitude, longitud: coords.longitude, radio_km: 5 }),
      () => { estado.textContent = "No pudimos usar tu ubicación (¿le diste permiso al navegador?). Mové el mapa y tocá «Buscar en esta zona»."; },
      { timeout: 10000 },
    );
  };
  document.getElementById("quitar-zona").onclick = () => alCambiarZona(null);

  // Dibuja los marcadores, la zona y la lista de las unidades que pasan el filtro (cuando el panel está abierto)
  function dibujar() {
    if (!panel.open) return;
    if (!mapaResultados) {
      const mapa = crearMapa();
      mapaResultados = { mapa, puntos: L.featureGroup().addTo(mapa), zona: L.layerGroup().addTo(mapa) };
    }
    const { mapa, puntos } = mapaResultados;
    mapa.invalidateSize();
    puntos.clearLayers();
    mapaResultados.zona.clearLayers();
    lista.replaceChildren();
    for (const unidad of unidadesEnMapa(unidades, barrios.value, orden.value)) {
      const ubicacion = unidad.ubicacion;
      const enlace = document.createElement("a");
      enlace.href = rutaDetalle(unidad, parametros);
      enlace.textContent = unidad.nombre + " · " + formatearPrecio(unidad.precio_total);
      const item = document.createElement("li");
      item.append(enlace);
      if (orden.value) {
        const metros = ubicacion[orden.value];
        item.append(metros == null ? " · Distancia sin informar" : " · " + metros + " m");
      } else if (unidad.distancia_metros != null) {
        item.append(" · " + textoDistancia(unidad.distancia_metros));
      }
      lista.append(item);
      const precio = document.createElement("span");
      precio.textContent = formatearPrecio(unidad.precio_total);
      L.marker([ubicacion.latitud, ubicacion.longitud], { alt: enlace.textContent })
        .addTo(puntos).bindTooltip(precio, { permanent: true, direction: "top" })
        .bindPopup(enlace.cloneNode(true));
    }
    if (zona) {
      // la zona buscada: el círculo y su centro; el mapa se acomoda a la zona, haya o no resultados
      const circulo = L.circle([zona.latitud, zona.longitud], { radius: zona.radio_km * 1000, weight: 2, fillOpacity: 0.08 })
        .addTo(mapaResultados.zona);
      L.circleMarker([zona.latitud, zona.longitud], { radius: 5 }).addTo(mapaResultados.zona);
      mapa.fitBounds(circulo.getBounds(), { padding: [24, 24] });
    } else if (puntos.getLayers().length) {
      mapa.fitBounds(puntos.getBounds(), { padding: [36, 48], maxZoom: 15 });
    }
  }
  panel.ontoggle = barrios.onchange = orden.onchange = dibujar;
  dibujar();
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

if (typeof module !== "undefined") module.exports = { unidadesEnMapa, textoCercania, textoDistancia };
