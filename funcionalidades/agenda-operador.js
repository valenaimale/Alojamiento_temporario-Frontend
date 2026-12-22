// RF-10: agenda y registro de hechos. La usan el operador, el propietario y el administrador (los que reciben).
// No contiene importes ni documentos de huéspedes: el libro se carga en su propia página, antes de registrar el ingreso.
const ROLES_AGENDA = ['operador', 'propietario', 'administrador'];
const $agenda = id => document.getElementById(id);
const fechaMovimiento = new Intl.DateTimeFormat('es-AR', {timeZone:'America/Argentina/Buenos_Aires', dateStyle:'short', timeStyle:'short'});
let usuarioAgenda, almacenAgenda, enviandoAgenda = false, movimientoAbierto;
let reservasAgenda = [], periodoAgenda = 'semana', paginaAgenda = 1;
const MOVIMIENTOS_POR_PAGINA = 8;
const dialogoMovimiento = $agenda('dialogo-movimiento');
function avisoAgenda(texto, error = false) {
  $agenda(error ? 'mensaje-error' : 'mensaje-ok').textContent = texto;
}
function elementoAgenda(tag, texto, clase = '') {
  const el = document.createElement(tag); el.textContent = texto; el.className = clase; return el;
}
// El estado del libro de huéspedes de la reserva y el enlace para cargarlo (obligatorio antes del ingreso).
// Se puede cargar desde el día de ingreso hasta que se registra el egreso.
function libroDeLaTarjeta(r) {
  const bloque = elementoAgenda('div', '', 'libro-agenda');
  bloque.append(elementoAgenda('p', `Libro de huéspedes: ${r.huespedes_cargados} de ${r.personas} cargados`, 'ayuda'));
  const enlace = elementoAgenda('a', r.huespedes_cargados ? 'Ver o corregir huéspedes' : 'Cargar huéspedes', 'boton boton-secundario');
  enlace.href = `../reservas/libro-huespedes.html?reserva_id=${r.id}&desde=agenda`;
  bloque.append(enlace); return bloque;
}
function tarjetaDeMovimiento({tipo, reserva: r}) {
  const item = document.createElement('li'), tarjeta = elementoAgenda('article', '', 'tarjeta movimiento');
  tarjeta.setAttribute('data-testid', 'movimiento-agenda'); tarjeta.setAttribute('data-tipo', tipo);   // para los E2E (e2e/paginas/PaginaAgenda.js)
  const realizado = r.estadia?.[`${tipo}_en`];
  const ingresoVencido = tipo === 'ingreso' && EstadiasModelo.plazoIngresoVencido(r);
  const principal = elementoAgenda('div', '', 'movimiento-principal');
  const estado = elementoAgenda('div', '', 'movimiento-estado');
  const detalle = elementoAgenda('details', '', 'movimiento-detalle');
  principal.append(elementoAgenda('p', `${tipo === 'ingreso' ? 'Ingreso' : 'Egreso'}${realizado ? ' registrado' : ''}`, `badge badge-${tipo}`), elementoAgenda('h3', r.huesped), elementoAgenda('p', r.unidad.nombre, 'unidad'));
  estado.append(elementoAgenda('p', `${r.personas} huéspedes · ${formatearFecha(r.ingreso)} al ${formatearFecha(r.egreso)}`, 'estadia'));
  detalle.append(elementoAgenda('summary', 'Dirección y detalles'), elementoAgenda('p', `${r.unidad.direccion}, ${r.unidad.localidad}`));
  // los horarios de la unidad: a qué hora se espera al que entra y hasta cuándo se queda el que sale
  const horariosUnidad = HorariosModelo.resumen(r.unidad);
  if (horariosUnidad) detalle.append(elementoAgenda('p', horariosUnidad, 'ayuda'));
  if (r.egreso_original && r.egreso > r.egreso_original) estado.append(elementoAgenda('p', `Salida extendida al ${formatearFecha(r.egreso)}. Salida original: ${formatearFecha(r.egreso_original)}.`, 'ayuda'));
  if (tipo === 'ingreso' && !realizado && r.estado === 'confirmada') {
    const plazo = EstadiasModelo.textoLimiteIngreso(r);
    if (plazo) estado.append(elementoAgenda('p', plazo, 'ayuda'));
  }
  if (r.puede_cargar_huespedes && (tipo === 'ingreso' ? !realizado : !realizado && r.estadia)) estado.append(libroDeLaTarjeta(r));
  if (realizado) {
    if (tipo === 'egreso') detalle.append(elementoAgenda('p', `Ingreso: ${fechaMovimiento.format(new Date(r.estadia.ingreso_en))}`, 'ayuda'));
    estado.append(elementoAgenda('p', fechaMovimiento.format(new Date(realizado)), 'movimiento-hora'));
    for (const campo of ['estado', 'notas']) if (r.estadia[`${campo}_${tipo}`]) detalle.append(elementoAgenda('p', r.estadia[`${campo}_${tipo}`], 'movimiento-notas'));
  } else if (r.estado === 'no_show') estado.append(elementoAgenda('p', 'No se presentó. No se puede registrar el ingreso.', 'ayuda'));
  else if (r.estado === 'pendiente') estado.append(elementoAgenda('p', 'Pendiente de confirmación. Todavía no se puede registrar.', 'ayuda'));
  else if (ingresoVencido) estado.append(elementoAgenda('p', 'Venció el plazo para registrar el ingreso.', 'ayuda'));
  else if (tipo === 'ingreso' && r.puede_cargar_huespedes && r.saldo_pagado && !r.huespedes_cargados) estado.append(elementoAgenda('p', 'Cargá los huéspedes en el libro para poder registrar el ingreso.', 'ayuda'));
  else if (r[`puede_registrar_${tipo}`]) {
    const boton = elementoAgenda('button', `Registrar ${tipo}`, 'boton boton-primario'); boton.type = 'button';
    boton.addEventListener('click', () => abrirMovimiento(r, tipo)); estado.append(boton);
  } else estado.append(elementoAgenda('p', tipo === 'ingreso' ? (r.saldo_pagado === false ? 'El huésped debe pagar el saldo antes de registrar el ingreso.' : `Disponible desde el ${formatearFecha(r.ingreso)}.`) : 'Primero debe registrarse el ingreso.', 'ayuda'));
  principal.append(detalle);
  tarjeta.append(principal, estado);
  item.append(tarjeta); return item;
}
function mostrarAgenda() {
  const hoy = EstadiasModelo.dia();
  const finSemana = new Date(`${hoy}T12:00:00-03:00`);
  finSemana.setUTCDate(finSemana.getUTCDate() + 6);
  const ultimoDia = EstadiasModelo.dia(finSemana);
  const normalizar = texto => String(texto || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase('es-AR');
  const consulta = normalizar($agenda('buscar-agenda').value).trim();
  const tipo = $agenda('tipo-agenda').value;
  const estado = $agenda('estado-agenda').value;
  const todos = EstadiasModelo.movimientos(reservasAgenda);
  const filtrados = todos.filter(m => {
    const registrado = Boolean(m.reserva.estadia?.[`${m.tipo}_en`]);
    return (periodoAgenda === 'todo' || (m.fecha >= hoy && m.fecha <= (periodoAgenda === 'hoy' ? hoy : ultimoDia)))
      && (tipo === 'todos' || tipo === m.tipo)
      && (estado === 'todos' || (estado === 'registrados' ? registrado : !registrado))
      && (!consulta || normalizar(`${m.reserva.huesped} ${m.reserva.unidad.nombre}`).includes(consulta));
  });
  const paginas = Math.max(1, Math.ceil(filtrados.length / MOVIMIENTOS_POR_PAGINA));
  paginaAgenda = Math.min(paginaAgenda, paginas);
  const inicio = (paginaAgenda - 1) * MOVIMIENTOS_POR_PAGINA;
  const dias = new Map();
  for (const m of filtrados.slice(inicio, inicio + MOVIMIENTOS_POR_PAGINA)) {
    if (!dias.has(m.fecha)) dias.set(m.fecha, []); dias.get(m.fecha).push(m);
  }
  $agenda('dias').replaceChildren();
  for (const [fecha, movimientos] of dias) {
    const item = document.createElement('li');
    const titulo = new Intl.DateTimeFormat('es-AR', {timeZone:'America/Argentina/Buenos_Aires', weekday:'long', day:'numeric', month:'long'}).format(new Date(`${fecha}T12:00:00-03:00`));
    const lista = elementoAgenda('ul', '', 'movimientos'); lista.append(...movimientos.map(tarjetaDeMovimiento));
    item.append(elementoAgenda('h2', `${fecha === EstadiasModelo.dia() ? 'Hoy · ' : ''}${titulo}`), lista); $agenda('dias').append(item);
  }
  $agenda('agenda-vacia').hidden = filtrados.length > 0;
  $agenda('texto-agenda-vacia').textContent = todos.length ? 'No hay movimientos con estos filtros.' : 'No tenés ingresos ni egresos próximos.';
  $agenda('limpiar-agenda').hidden = !todos.length;
  $agenda('resumen-agenda').textContent = filtrados.length ? `${filtrados.length} ${filtrados.length === 1 ? 'movimiento' : 'movimientos'} · Mostrando ${inicio + 1} a ${Math.min(inicio + MOVIMIENTOS_POR_PAGINA, filtrados.length)}` : '0 movimientos';
  $agenda('paginacion-agenda').hidden = paginas < 2;
  $agenda('pagina-agenda').textContent = `Página ${paginaAgenda} de ${paginas}`;
  $agenda('agenda-anterior').disabled = paginaAgenda <= 1;
  $agenda('agenda-siguiente').disabled = paginaAgenda >= paginas;
  for (const periodo of ['hoy', 'semana', 'todo']) $agenda(`agenda-${periodo}`).setAttribute('aria-pressed', String(periodoAgenda === periodo));
}
async function cargarAgenda() {
  const {respuesta, resultado} = await pedirAlBack('/operador/agenda');
  if (!respuesta.ok) throw new Error(resultado.error || 'No pudimos cargar la agenda.');
  reservasAgenda = resultado.reservas;
  mostrarAgenda();
  $agenda('controles-agenda').hidden = false;
  $agenda('cargando').hidden = true; $agenda('reintentar-agenda').hidden = true;
}
for (const periodo of ['hoy', 'semana', 'todo']) $agenda(`agenda-${periodo}`).addEventListener('click', () => {
  periodoAgenda = periodo; paginaAgenda = 1; mostrarAgenda();
});
for (const id of ['buscar-agenda', 'tipo-agenda', 'estado-agenda']) $agenda(id).addEventListener(id === 'buscar-agenda' ? 'input' : 'change', () => {
  paginaAgenda = 1; mostrarAgenda();
});
for (const [id, cambio] of [['agenda-anterior', -1], ['agenda-siguiente', 1]]) $agenda(id).addEventListener('click', () => {
  paginaAgenda = Math.max(1, paginaAgenda + cambio); mostrarAgenda(); $agenda('resumen-agenda').focus();
});
$agenda('limpiar-agenda').addEventListener('click', () => {
  periodoAgenda = 'todo'; paginaAgenda = 1;
  $agenda('buscar-agenda').value = ''; $agenda('tipo-agenda').value = 'todos'; $agenda('estado-agenda').value = 'todos';
  mostrarAgenda(); $agenda('resumen-agenda').focus();
});
function pendientesAgenda() {
  const lista = almacenAgenda.leer().pendientes;
  $agenda('pendientes-envio').hidden = !lista.length;
  $agenda('lista-pendientes').replaceChildren();
  for (const e of lista) {
    const item = elementoAgenda('li', `${e.tipo === 'ingreso' ? 'Ingreso' : 'Egreso'} · ${e.alojamiento} · ${fechaMovimiento.format(new Date(e.ocurrido_en))}`);
    if (e.error) item.append(elementoAgenda('p', e.error, 'ayuda'));
    $agenda('lista-pendientes').append(item);
  }
}
function guardarBorrador() {
  if (!movimientoAbierto || !almacenAgenda) return;
  try {
    almacenAgenda.borrador(`${movimientoAbierto.reserva_id}.${movimientoAbierto.tipo}`, {estado_unidad:$agenda('estado-movimiento').value, notas:$agenda('notas-movimiento').value});
  } catch { $agenda('error-movimiento').textContent = 'No pudimos guardar el borrador en este dispositivo. Mantené esta ventana abierta.'; }
}
function abrirMovimiento(r, tipo) {
  if (tipo === 'ingreso' && (r.estado === 'no_show' || EstadiasModelo.plazoIngresoVencido(r))) {
    avisoAgenda('Venció el plazo para registrar el ingreso. Actualizá la agenda.', true);
    return;
  }
  try {
    const datos = almacenAgenda.leer();
    if (datos.pendientes.some(e => e.reserva_id === r.id && e.tipo === tipo)) { avisoAgenda('Este movimiento ya está guardado y pendiente de envío. Usá Reintentar envío.', true); return; }
    const borrador = datos.borradores[`${r.id}.${tipo}`] || {};
    movimientoAbierto = {reserva_id:r.id, tipo, alojamiento:r.unidad.nombre, limite_ingreso:r.limite_ingreso};
    $agenda('titulo-movimiento').textContent = `Registrar ${tipo}`;
    $agenda('contexto-movimiento').textContent = `${r.huesped} · ${r.unidad.nombre}`;
    $agenda('estado-movimiento').value = borrador.estado_unidad || ''; $agenda('notas-movimiento').value = borrador.notas || '';
    $agenda('confirmar-movimiento').textContent = `Registrar ${tipo}`; $agenda('error-movimiento').textContent = '';
    dialogoMovimiento.showModal();
  } catch { avisoAgenda('No pudimos abrir el almacenamiento local. Habilitá el almacenamiento del sitio y reintentá.', true); }
}
async function enviarPendientes(manual = false) {
  if (enviandoAgenda || !almacenAgenda) return;
  enviandoAgenda = true; $agenda('reintentar-envio').disabled = true;
  $agenda('mensaje-error').textContent = '';
  try {
    // Una pestaña vieja no puede enviar movimientos con la sesión de otra persona.
    const actual = await obtenerSesion();
    if (!actual || actual.id !== usuarioAgenda.id || actual.rol !== usuarioAgenda.rol) throw new Error('Volvé a iniciar sesión con la misma cuenta para enviar tus movimientos.');
    for (const e of almacenAgenda.leer().pendientes) {
      if (e.error && !manual) continue;
      const {alojamiento, error, limite_ingreso, ...datos} = e;
      const respuesta = await fetch(URL_BACK + '/operador/estadias/registrar', {method:'POST', credentials:'include', headers:{'Content-Type':'application/json'}, body:JSON.stringify(datos)});
      const resultado = await respuesta.json();
      if (respuesta.ok) { almacenAgenda.quitar(e.evento_id); avisoAgenda(`${resultado.ok}.`); }
      else if (respuesta.status >= 500 || respuesta.status === 401) throw new Error(resultado.error || 'No pudimos enviar el movimiento. Reintentá en unos minutos.');
      else { almacenAgenda.error(e.evento_id, resultado.error || 'Revisá este movimiento con el responsable de la unidad.'); avisoAgenda('Hay un movimiento que requiere revisión. Sus datos siguen guardados.', true); }
    }
    await cargarAgenda();
  } catch (error) {
    const mensaje = error instanceof TypeError ? 'No hay conexión con el servidor.' : error.message;
    avisoAgenda(`${mensaje || 'Sin conexión.'} Los movimientos pendientes siguen guardados en este dispositivo.`, true);
  }
  finally { enviandoAgenda = false; $agenda('reintentar-envio').disabled = false; pendientesAgenda(); }
}
$agenda('form-movimiento').addEventListener('input', guardarBorrador);
$agenda('cancelar-movimiento').addEventListener('click', () => dialogoMovimiento.close());
dialogoMovimiento.addEventListener('close', () => { movimientoAbierto = null; });
$agenda('form-movimiento').addEventListener('submit', async event => {
  event.preventDefault();
  if (!movimientoAbierto) return;
  if (movimientoAbierto.tipo === 'ingreso' && EstadiasModelo.plazoIngresoVencido(movimientoAbierto)) {
    $agenda('error-movimiento').textContent = 'Venció el plazo para registrar el ingreso. Tus notas siguen en el formulario.';
    return;
  }
  try {
    const evento = {...movimientoAbierto, evento_id:crypto.randomUUID(), ocurrido_en:new Date().toISOString().replace(/\.\d{3}Z$/, 'Z'), estado_unidad:$agenda('estado-movimiento').value.trim(), notas:$agenda('notas-movimiento').value.trim()};
    almacenAgenda.agregar(evento); dialogoMovimiento.close(); pendientesAgenda();
    avisoAgenda('Movimiento guardado en este dispositivo. Enviando…'); await enviarPendientes();
  } catch { $agenda('error-movimiento').textContent = 'No pudimos guardar el movimiento. Revisá el almacenamiento del sitio y reintentá; tus notas siguen acá.'; }
});
$agenda('reintentar-envio').addEventListener('click', () => enviarPendientes(true));
$agenda('reintentar-agenda').addEventListener('click', cargarPaginaAgenda);
window.addEventListener('online', () => enviarPendientes());
window.addEventListener('storage', () => { if (almacenAgenda) pendientesAgenda(); });
async function cargarPaginaAgenda() {
  $agenda('mensaje-error').textContent = '';
  $agenda('cargando').hidden = false;
  $agenda('reintentar-agenda').hidden = true;
  try {
    usuarioAgenda = await obtenerSesion();
    if (!usuarioAgenda || !ROLES_AGENDA.includes(usuarioAgenda.rol)) return;
    almacenAgenda = EstadiasModelo.almacen(localStorage, usuarioAgenda.id);
    pendientesAgenda(); await cargarAgenda();
    if (almacenAgenda.leer().pendientes.some(e => !e.error)) await enviarPendientes();
  } catch (error) { avisoAgenda(error.message || MENSAJE_SIN_CONEXION, true); $agenda('reintentar-agenda').hidden = false; }
  finally { $agenda('cargando').hidden = true; }
}
cargarPaginaAgenda();
