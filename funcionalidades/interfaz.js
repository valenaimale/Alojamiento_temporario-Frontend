// Mejoras compartidas, sin dependencias ni cambios a los contratos de cada formulario.
// Lo de la página corre solo en el navegador; mensajeDeValidacion también se usa desde los tests de Node.
// Va dentro de una función para que sus funciones internas (mostrarError, etc.) no pisen las de cada página.
if (typeof document !== "undefined") (() => {
  const main = document.querySelector("main");
  if (main) {
    main.id ||= "contenido-principal";
    const salto = document.createElement("a");
    salto.className = "salto-contenido";
    salto.href = "#" + main.id;
    salto.textContent = "Saltar al contenido";
    document.body.prepend(salto);
  }
  const nombrePagina = () => {
    if (!document.title.includes("HayLugar")) document.title += " · HayLugar";
  };
  nombrePagina();
  new MutationObserver(nombrePagina).observe(document.querySelector("title"), {
    childList: true,
  });
  document.querySelectorAll("input[type=password]").forEach((input, index) => {
    const nombre = input.closest("label")?.textContent.trim() || "Contraseña";
    input.setAttribute("aria-label", nombre);
    input.id ||= "clave-" + index;
    const cont = document.createElement("span");
    cont.className = "password-control";
    input.before(cont);
    cont.append(input);
    const btn = document.createElement("button");
    btn.type = "button";
    btn.textContent = "Mostrar";
    btn.setAttribute("aria-label", "Mostrar " + nombre.toLowerCase());
    btn.setAttribute("aria-pressed", "false");
    btn.setAttribute("aria-controls", input.id);
    btn.addEventListener("click", () => {
      const visible = input.type === "password";
      input.type = visible ? "text" : "password";
      btn.textContent = visible ? "Ocultar" : "Mostrar";
      btn.setAttribute(
        "aria-label",
        (visible ? "Ocultar " : "Mostrar ") + nombre.toLowerCase(),
      );
      btn.setAttribute("aria-pressed", String(visible));
    });
    cont.append(btn);
  });
  // Los errores de los formularios se muestran con el estilo de HayLugar y no con el globito del navegador
  // ("Rellene este campo"). Se escucha en el documento, así también cubre los campos que se agregan después.
  const errores = new WeakMap();
  let yaSeEnfoco = false;
  document.addEventListener(
    "invalid",
    (evento) => {
      const campo = evento.target;
      if (!(campo instanceof Element) || campo.type === "hidden") return;
      evento.preventDefault(); // sin esto el navegador muestra además su propio cartel
      mostrarError(campo, mensajeDeValidacion(campo, ayudaDelCampo(campo)));
      // El navegador no lleva el cursor al campo si se cancela su cartel: se lleva al primero con error.
      if (!yaSeEnfoco) {
        yaSeEnfoco = true;
        campo.focus({ preventScroll: false });
        setTimeout(() => (yaSeEnfoco = false));
      }
    },
    true,
  );
  // Cuando el campo se corrige, el error desaparece
  const alCorregir = (evento) => {
    const campo = evento.target;
    if (!(campo instanceof Element)) return;
    const clave = claveDelCampo(campo);
    if (errores.has(clave) && campo.validity?.valid) ocultarError(clave);
  };
  document.addEventListener("input", alCorregir, true);
  document.addEventListener("change", alCorregir, true);

  // Las opciones de un mismo grupo (radio) comparten un solo mensaje: se guarda con la primera del grupo
  function claveDelCampo(campo) {
    if (campo.type !== "radio" || !campo.name) return campo;
    const grupo = campo.form?.elements?.namedItem(campo.name);
    return grupo && grupo[0] ? grupo[0] : campo;
  }

  // El texto de ayuda que el formulario ya muestra debajo del campo (por ejemplo, cómo es una billetera):
  // sirve para explicar el formato cuando el campo no trae un title propio
  function ayudaDelCampo(campo) {
    const ids = (campo.getAttribute("aria-describedby") || "").split(" ").filter((id) => id && !id.startsWith("validacion-"));
    for (const id of ids) {
      const texto = document.getElementById(id)?.textContent.trim();
      if (texto) return texto;
    }
    return "";
  }

  // Pone el mensaje debajo del campo (después de su label si tiene) y lo asocia para los lectores de pantalla
  function mostrarError(original, mensaje) {
    const campo = claveDelCampo(original);
    // Un campo inválido debe quedar visible incluso dentro de una sección opcional cerrada.
    for (let padre = campo.parentElement; padre; padre = padre.parentElement) {
      if (padre.tagName === "DETAILS") padre.open = true;
    }
    let error = errores.get(campo);
    if (!error) {
      error = document.createElement("span");
      error.className = "campo-error";
      error.id = "validacion-" + Math.random().toString(36).slice(2, 10);
      errores.set(campo, error);
    }
    error.textContent = mensaje;
    error.hidden = false;
    campo.setAttribute("aria-invalid", "true");
    const ids = new Set((campo.getAttribute("aria-describedby") || "").split(" ").filter(Boolean));
    ids.add(error.id);
    campo.setAttribute("aria-describedby", [...ids].join(" "));
    if (!error.isConnected) {
      const label = campo.closest("label");
      const grupo = campo.type === "radio" ? campo.closest("fieldset") : null;
      if (grupo) grupo.append(error); // al final de las opciones, una sola vez
      else if (label) label.after(error); // afuera del label, para no cambiar el nombre del campo
      else (campo.closest(".password-control") || campo).after(error);
    }
  }

  // Esconde el mensaje del campo ya corregido
  function ocultarError(campo) {
    errores.get(campo).hidden = true;
    campo.removeAttribute("aria-invalid");
  }
})();

// El mensaje en castellano para lo que le falta al campo. Si el código de la página ya puso uno propio
// (setCustomValidity), se respeta ese. Está fuera del bloque de la página para probarlo con Node.
// $ayuda es el texto de ayuda del campo, para explicar un formato.
function mensajeDeValidacion(campo, ayuda = "") {
  const v = campo.validity || {};
  const tipo = (campo.type || "").toLowerCase();
  if (v.customError) return campo.validationMessage;
  if (v.valueMissing) {
    if (tipo === "checkbox") return "Marcá esta casilla para seguir";
    if (tipo === "radio" || campo.tagName === "SELECT") return "Elegí una opción";
    if (tipo === "file") return "Elegí un archivo";
    return "Completá este campo";
  }
  if (v.typeMismatch) {
    if (tipo === "email") return "Escribí un mail válido, por ejemplo nombre@mail.com";
    if (tipo === "url") return "Escribí una dirección web completa, que empiece con https://";
    return "Revisá el formato";
  }
  if (v.badInput) return tipo === "number" ? "Escribí solo números" : "Revisá lo que escribiste";
  if (v.patternMismatch) return campo.title || (ayuda ? `Revisá el formato. ${primeraOracion(ayuda)}` : "Revisá el formato");
  if (v.tooShort) return `Tiene que tener al menos ${campo.minLength} caracteres (ahora tiene ${campo.value.length})`;
  if (v.tooLong) return `Puede tener hasta ${campo.maxLength} caracteres`;
  if (v.rangeUnderflow) return tipo === "date" ? `La fecha tiene que ser desde el ${fechaDeValidacion(campo.min)}` : `Tiene que ser ${campo.min} o más`;
  if (v.rangeOverflow) return tipo === "date" ? `La fecha tiene que ser hasta el ${fechaDeValidacion(campo.max)}` : `Tiene que ser ${campo.max} o menos`;
  if (v.stepMismatch) return tipo === "number" && (campo.step === "" || campo.step === "1") ? "Tiene que ser un número entero" : "Revisá el valor";
  return "Revisá este campo";
}

// "Empieza con 0x y tiene 40 caracteres más. En MetaMask…" → "Empieza con 0x y tiene 40 caracteres más."
function primeraOracion(texto) {
  const fin = texto.indexOf(". ");
  return fin === -1 ? texto : texto.slice(0, fin + 1);
}

// "2026-12-05" → "05/12/2026"
function fechaDeValidacion(iso) {
  const [a, m, d] = String(iso).split("-");
  return d && m && a ? `${d}/${m}/${a}` : String(iso);
}

// Para poder probar los mensajes con Node (en el navegador no existe module)
if (typeof module !== "undefined") module.exports = { mensajeDeValidacion };
