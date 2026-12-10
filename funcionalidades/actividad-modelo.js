// Cómo se leen los eventos de la pantalla Actividad del backoffice, sin tocar el DOM ni el backend: quién lo hizo,
// cuándo (en hora de Argentina) y el detalle en palabras. Está separado de la página para poder probarlo con Node
// (tests/actividad-modelo.test.cjs).
const ActividadModelo = (() => {
  const ROLES = {
    huesped: "Huésped",
    propietario: "Propietario",
    administrador: "Administrador de hospedajes",
    operador: "Operador de estadía",
    backoffice: "Backoffice",
  };
  // Quién canceló (detalle.por)
  const POR = { huesped: "el huésped", propietario: "el propietario", plataforma: "la plataforma" };
  // Cómo entró o cómo creó la cuenta (detalle.con)
  const CON = { "contraseña": "Con contraseña", google: "Con Google", mail: "Con el enlace del mail" };
  const TIPOS_DE_PAGO = { sena: "De la seña", saldo: "Del saldo" };
  const ESTADOS_LIQUIDACION = { pendiente: "Lista para pagar", retenida_por_deuda: "Retenida por deuda" };

  // Un importe del backend ("140000.00") en pesos: "$ 140.000,00"
  function pesos(monto) {
    return new Intl.NumberFormat("es-AR", { style: "currency", currency: "ARS" }).format(Number(monto));
  }

  // "2026-12-05" → "05/12/2026" (se corta el texto: así no hay corrimientos por zona horaria)
  function dia(fecha) {
    return fecha.split("-").reverse().join("/");
  }

  // Cambia las fechas AAAA-MM-DD de un texto por DD/MM/AAAA ("2026-12-05 al 2026-12-06" → "05/12/2026 al 06/12/2026")
  function conDias(texto) {
    return String(texto).replace(/\b(\d{4})-(\d{2})-(\d{2})\b/g, "$3/$2/$1");
  }

  // El momento del evento (UTC, "2026-12-10T15:04:05Z") en hora de Argentina: "10/12/2026 12:04"
  function momento(iso) {
    const partes = Object.fromEntries(
      new Intl.DateTimeFormat("es-AR", {
        timeZone: "America/Argentina/Buenos_Aires",
        day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit", hour12: false,
      }).formatToParts(new Date(iso)).map((parte) => [parte.type, parte.value])
    );
    return `${partes.day}/${partes.month}/${partes.year} ${partes.hour}:${partes.minute}`;
  }

  // Quién lo hizo: "Ana Pérez (Huésped)", o el sistema (un proceso automático), o alguien sin sesión
  function quien(evento) {
    if (evento.actor) return `${evento.actor.nombre} (${ROLES[evento.actor.rol] ?? evento.actor.rol})`;
    if (evento.actor_rol === "sistema") return "Sistema (automático)";
    return "Sin sesión iniciada";
  }

  // Un hash largo, acortado para leerlo: "0x1234ab…cdef"
  function hashCorto(hash) {
    return hash.length > 14 ? `${hash.slice(0, 8)}…${hash.slice(-4)}` : hash;
  }

  // El detalle del evento en palabras, como una lista de frases cortas. Lo que no se conoce se muestra "clave: valor".
  function detalle(evento) {
    const d = { ...(evento.detalle ?? {}) };
    const frases = [];
    const tomar = (clave) => {
      const valor = d[clave];
      delete d[clave];
      return valor;
    };

    const por = tomar("por");
    if (por) frases.push(`Por ${POR[por] ?? por}`);
    const motivo = tomar("motivo");
    if (motivo) frases.push(`Motivo: ${motivo}`);
    const con = tomar("con");
    if (con) frases.push(CON[con] ?? con);
    const rol = tomar("rol");
    if (rol) frases.push(`Cuenta de ${(ROLES[rol] ?? rol).toLowerCase()}`);

    const ingreso = tomar("ingreso");
    const egreso = tomar("egreso");
    if (ingreso && egreso) frases.push(`Del ${dia(ingreso)} al ${dia(egreso)}`);
    const antes = tomar("antes");
    const ahora = tomar("ahora");
    if (antes && ahora) frases.push(`Antes: ${conDias(antes)} · Ahora: ${conDias(ahora)}`);

    const tipoDePago = tomar("tipo");
    if (tipoDePago && evento.tipo === "reserva.pago_fallido") frases.push(TIPOS_DE_PAGO[tipoDePago] ?? tipoDePago);
    for (const [clave, texto] of [
      ["importe_total", "Total"], ["sena", "Seña"], ["monto_pesos", "Monto"], ["retencion", "Retenido"],
      ["devolucion", "Devuelto"], ["importe_cobrado", "Cobrado"], ["importe_propietario", "Para el propietario"],
    ]) {
      const monto = tomar(clave);
      if (monto !== undefined && monto !== null) frases.push(`${texto} ${pesos(monto)}`);
    }

    const limite = tomar("limite_saldo");
    if (limite) frases.push(`Límite para pagar el saldo: ${dia(limite)}`);
    const estado = tomar("estado");
    if (estado) frases.push(ESTADOS_LIQUIDACION[estado] ?? estado);
    const liquidacion = tomar("liquidacion_id");
    if (liquidacion) frases.push(`Liquidación N° ${liquidacion}`);
    const grupo = tomar("grupo_id");
    if (grupo) frases.push(`Reserva grupal N° ${grupo}`);
    const extension = tomar("extension_id");
    if (extension) frases.push(`Extensión N° ${extension}`);
    if (tomar("reintento")) frases.push("Reintento automático");

    const calendario = tomar("calendario");
    if (calendario !== undefined) {
      const cuentas = [
        [tomar("bloqueadas"), "bloqueada", "bloqueadas"], [tomar("liberadas"), "liberada", "liberadas"],
        [tomar("conflictos"), "en conflicto", "en conflicto"],
      ].filter(([cantidad]) => cantidad > 0)
        .map(([cantidad, una, varias]) => (cantidad === 1 ? `1 noche ${una}` : `${cantidad} noches ${varias}`));
      frases.push(`${calendario}: ${cuentas.join(", ")}`);
    }

    const tx = tomar("tx_hash");
    if (tx) frases.push(`Transacción ${hashCorto(tx)}`);
    tomar("red");          // la red y el id del cambio no le dicen nada al backoffice
    tomar("cambio_id");

    for (const [clave, valor] of Object.entries(d)) {
      if (valor !== null && valor !== undefined) frases.push(`${clave}: ${valor}`);
    }
    return frases;
  }

  // Los filtros de la URL (?tipo=&usuario_id=&reserva_id=&desde=&hasta=), sin los vacíos, para pedírselos al back
  function filtrosDe(busqueda) {
    const parametros = new URLSearchParams(busqueda);
    const filtros = {};
    for (const clave of ["tipo", "usuario_id", "reserva_id", "desde", "hasta"]) {
      const valor = (parametros.get(clave) ?? "").trim();
      if (valor !== "") filtros[clave] = valor;
    }
    return filtros;
  }

  return { momento, quien, detalle, filtrosDe, pesos };
})();

if (typeof module !== "undefined") module.exports = ActividadModelo;
