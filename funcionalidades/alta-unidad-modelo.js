// Las reglas del alta de una unidad (vistas/unidades/alta-unidad.html) que no tocan la página, para probarlas con Node
// (tests/alta-unidad-modelo.test.cjs): qué fotos elegidas se aceptan, el período del precio inicial y el resumen
// de lo que salió y lo que no al crear la unidad.
const AltaUnidadModelo = (() => {
  const MAXIMO_FOTOS = 10;                         // el mismo límite que el back (y que datos-unidad.js)
  const TIPOS_DE_FOTO = ['image/jpeg', 'image/png', 'image/webp'];
  const TAMANIO_MAXIMO_FOTO = 5 * 1024 * 1024;     // 5 MB, como el back
  const MESES_PARA_PUBLICAR = 6;                   // parámetro meses_precios_para_publicar del back (por defecto)

  // Suma las fotos recién elegidas a las que ya estaban, sin pasar el máximo y sin las que no se aceptan.
  // Devuelve { fotos, errores }: la lista nueva y un mensaje por cada archivo que quedó afuera.
  function sumarFotos(actuales, nuevas) {
    const fotos = [...actuales];
    const errores = [];
    for (const archivo of nuevas) {
      if (!TIPOS_DE_FOTO.includes(archivo.type)) {
        errores.push(`"${archivo.name}" no es una foto JPG, PNG o WEBP.`);
      } else if (archivo.size > TAMANIO_MAXIMO_FOTO) {
        errores.push(`"${archivo.name}" pesa más de 5 MB.`);
      } else if (fotos.length >= MAXIMO_FOTOS) {
        errores.push(`"${archivo.name}" no entra: el máximo es de ${MAXIMO_FOTOS} fotos.`);
      } else {
        fotos.push(archivo);
      }
    }
    return { fotos, errores };
  }

  // Suma días a una fecha "AAAA-MM-DD" (al mediodía UTC, así no hay corrimientos de zona horaria)
  function sumarDias(fecha, dias) {
    const dia = new Date(`${fecha}T12:00:00Z`);
    dia.setUTCDate(dia.getUTCDate() + dias);
    return dia.toISOString().slice(0, 10);
  }

  // Suma meses a una fecha "AAAA-MM-DD", como el modify("+N months") del back
  function sumarMeses(fecha, meses) {
    const dia = new Date(`${fecha}T12:00:00Z`);
    dia.setUTCMonth(dia.getUTCMonth() + meses);
    return dia.toISOString().slice(0, 10);
  }

  // El período del precio inicial, a partir de hoy ("AAAA-MM-DD" de Argentina):
  //  - desde hoy (el back no deja cargar precios del pasado);
  //  - hasta, por defecto, un año (365 noches; el back acepta hasta 366 por vez);
  //  - para publicar: las noches desde mañana hasta dentro de 6 meses tienen que tener precio (ReglasPublicacion).
  function periodoDePrecio(hoy) {
    return {
      desde: hoy,
      hasta: sumarDias(hoy, 364),
      maximo: sumarDias(hoy, 365),
      minimoParaPublicar: sumarMeses(hoy, MESES_PARA_PUBLICAR),
    };
  }

  // El resumen de lo que pasó al crear la unidad, para mostrarlo y decidir a dónde ir.
  // pasos: { fotos: {elegidas, errores}, precio: {cargado, error}, publicacion: {pedida, ok, faltantes, error} }.
  // Devuelve { todoBien, avisos: [texto, ...] }: todoBien = no hubo ningún error (si no se pidió publicar, igual vale).
  function resumenDelAlta(pasos) {
    const avisos = [];
    const { fotos, precio, publicacion } = pasos;
    if (fotos.errores.length) {
      avisos.push(`Algunas fotos no se subieron: ${fotos.errores.join(' ')} Podés subirlas desde "Datos y fotos".`);
    }
    if (precio.error) {
      avisos.push(`No se guardó el precio: ${precio.error}. Podés cargarlo desde el calendario.`);
    }
    if (publicacion.pedida && !publicacion.ok) {
      avisos.push(publicacion.faltantes?.length
        ? `Quedó sin publicar. Te falta: ${publicacion.faltantes.join('; ')}.`
        : `Quedó sin publicar: ${publicacion.error ?? 'no se pudo publicar'}.`);
    }
    return { todoBien: avisos.length === 0, avisos };
  }

  return { MAXIMO_FOTOS, sumarFotos, periodoDePrecio, sumarDias, resumenDelAlta };
})();

// Para poder probarlo con Node (en el navegador no existe module)
if (typeof module !== 'undefined') module.exports = AltaUnidadModelo;
