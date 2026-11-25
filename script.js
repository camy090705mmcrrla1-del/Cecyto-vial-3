/* CECyTO Vial - Supabase Auth + perfiles + resultados */
const SUPABASE_URL = "https://mduswhwjiszpvnoitgmi.supabase.co";
const SUPABASE_PUBLISHABLE_KEY = "sb_publishable_0IBbDJJXfZbYtwlbi6i7fQ_U9AXUctW";

const supabaseClient = window.supabase.createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY);

document.addEventListener("DOMContentLoaded", async () => {
    const $ = (id) => document.getElementById(id);
    const STORAGE_LINK = "cecytoVialReglamento";
    let currentUser = null;
    let currentProfile = null;
    let usuarios = [];

    const pantallaLogin = $("pantalla-login");
    const formularioLogin = $("form-login");
    const mensajeLogin = $("login-mensaje");
    const botonCerrar = $("btn-cerrar-sesion");
    const navAdmin = $("nav-admin");
    const panelAdmin = $("panel-admin");

    function mostrarMensaje(elemento, texto, tipo = "success") {
        if (elemento) elemento.innerHTML = `<div class="alert alert-${tipo} py-2 mb-0">${escaparHTML(texto)}</div>`;
    }
    function escaparHTML(valor) {
        return String(valor ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#039;"})[c]);
    }
    function esAdmin() { return currentProfile?.role === "administrador"; }

    async function cargarPerfil(user) {
        const { data, error } = await supabaseClient.from("profiles")
            .select("id, full_name, username, role").eq("id", user.id).single();
        if (error) throw error;
        return data;
    }

    async function mostrarAplicacion(user) {
        currentUser = user;
        try {
            currentProfile = await cargarPerfil(user);
        } catch (error) {
            console.error(error);
            mostrarMensaje(mensajeLogin, "Tu cuenta inició sesión, pero no se pudo cargar tu perfil. Contacta al administrador.", "danger");
            await supabaseClient.auth.signOut();
            return;
        }
        pantallaLogin.hidden = true;
        document.body.classList.remove("no-autenticado");
        botonCerrar.hidden = false;
        navAdmin.hidden = !esAdmin();
        panelAdmin.hidden = !esAdmin();
        if (esAdmin()) {
            await cargarUsuariosAdmin();
            cargarEnlaceAdmin();
        }
        cargarEnlaceReglamento();
    }

    async function cerrarSesion() {
        await supabaseClient.auth.signOut();
        currentUser = null;
        currentProfile = null;
        pantallaLogin.hidden = false;
        document.body.classList.add("no-autenticado");
        navAdmin.hidden = true;
        panelAdmin.hidden = true;
        botonCerrar.hidden = true;
        formularioLogin.reset();
        $("form-registro").reset();
        mensajeLogin.innerHTML = "";
        window.scrollTo({ top: 0, behavior: "instant" });
    }

    // Registro público: Supabase asigna siempre el rol "usuario" mediante el trigger SQL.
    $("form-registro").addEventListener("submit", async (evento) => {
        evento.preventDefault();
        const mensaje = $("registro-mensaje");
        const nombre = $("registro-nombre").value.trim();
        const username = $("registro-usuario").value.trim();
        const email = $("registro-email").value.trim().toLowerCase();
        const password = $("registro-password").value;
        if (username.length < 3 || password.length < 6) {
            mostrarMensaje(mensaje, "El usuario debe tener al menos 3 caracteres y la contraseña 6.", "warning"); return;
        }
        if (username.toLowerCase() === "admin") {
            mostrarMensaje(mensaje, "Ese nombre de usuario está reservado.", "danger"); return;
        }
        const boton = evento.submitter;
        boton.disabled = true;
        const { data, error } = await supabaseClient.auth.signUp({
            email, password,
            options: { data: { full_name: nombre, username } }
        });
        boton.disabled = false;
        if (error) {
            mostrarMensaje(mensaje, error.message.includes("profiles_username_unique") ? "Ese nombre de usuario ya está registrado." : error.message, "danger");
            return;
        }
        if (data.session) {
            mostrarMensaje(mensaje, "Cuenta creada. Ya puedes entrar.", "success");
            $("login-usuario").value = email;
            $("login-password").value = password;
            await mostrarAplicacion(data.user);
        } else {
            mostrarMensaje(mensaje, "Registro creado. Revisa tu correo para confirmar la cuenta y después inicia sesión.", "success");
            $("login-usuario").value = email;
        }
        $("form-registro").reset();
    });

    formularioLogin.addEventListener("submit", async (evento) => {
        evento.preventDefault();
        const email = $("login-usuario").value.trim().toLowerCase();
        const password = $("login-password").value;
        const boton = formularioLogin.querySelector("button[type='submit']");
        boton.disabled = true;
        const { data, error } = await supabaseClient.auth.signInWithPassword({ email, password });
        boton.disabled = false;
        if (error) { mostrarMensaje(mensajeLogin, "Correo o contraseña incorrectos. Si acabas de registrarte, confirma primero tu correo.", "danger"); return; }
        await mostrarAplicacion(data.user);
    });
    botonCerrar.addEventListener("click", cerrarSesion);

    // Gestión administrativa: las operaciones sensibles se realizan en una Edge Function.
    const formUsuario = $("form-usuario");
    const tablaUsuarios = $("tabla-usuarios");
    const mensajeUsuarios = $("mensaje-usuarios");
    const campoId = $("editar-id");

    async function adminAction(action, payload = {}) {
        const { data: { session } } = await supabaseClient.auth.getSession();
        const { data, error } = await supabaseClient.functions.invoke("admin-users", {
            body: { action, ...payload },
            headers: { Authorization: `Bearer ${session?.access_token || ""}` }
        });
        if (error) throw new Error(error.message || "No se pudo completar la operación administrativa.");
        if (data?.error) throw new Error(data.error);
        return data;
    }

    async function cargarUsuariosAdmin() {
        try {
            const data = await adminAction("list");
            usuarios = data.users || [];
            dibujarUsuarios();
        } catch (error) {
            mostrarMensaje(mensajeUsuarios, `${error.message}. Verifica que la función admin-users esté desplegada.`, "danger");
        }
    }

    function dibujarUsuarios() {
        tablaUsuarios.innerHTML = "";
        usuarios.forEach(u => {
            const fila = document.createElement("tr");
            fila.innerHTML = `<td>${escaparHTML(u.full_name)}</td><td>${escaparHTML(u.username)}</td><td>${escaparHTML(u.email || "")}</td><td>${u.role === "administrador" ? "Administrador" : "Usuario"}</td><td class="text-nowrap">${u.role === "administrador" ? "Cuenta protegida" : `<button type="button" class="btn btn-sm btn-outline-primary me-1" data-editar="${escaparHTML(u.id)}">Editar</button><button type="button" class="btn btn-sm btn-outline-danger" data-eliminar="${escaparHTML(u.id)}" ${currentUser?.id === u.id ? "disabled" : ""}>Eliminar</button>`}</td>`;
            tablaUsuarios.appendChild(fila);
        });
    }

    formUsuario.addEventListener("submit", async (evento) => {
        evento.preventDefault();
        if (!esAdmin()) return;
        const id = campoId.value;
        const full_name = $("nuevo-nombre").value.trim();
        const username = $("nuevo-usuario").value.trim();
        const email = $("nuevo-email").value.trim().toLowerCase();
        const password = $("nuevo-password").value;
        const payload = { id, full_name, username, email, password };
        try {
            if (id) await adminAction("update", payload);
            else {
                if (!password || password.length < 6) throw new Error("La contraseña debe tener al menos 6 caracteres.");
                if (!email) throw new Error("El correo electrónico es obligatorio.");
                await adminAction("create", payload);
            }
            mostrarMensaje(mensajeUsuarios, id ? "Usuario actualizado." : "Usuario creado correctamente.");
            formUsuario.reset(); campoId.value = ""; resetAdminForm();
            await cargarUsuariosAdmin();
        } catch (error) { mostrarMensaje(mensajeUsuarios, error.message, "danger"); }
    });

    tablaUsuarios.addEventListener("click", async (evento) => {
        if (!esAdmin()) return;
        const edit = evento.target.closest("[data-editar]");
        const del = evento.target.closest("[data-eliminar]");
        if (edit) {
            const u = usuarios.find(x => x.id === edit.dataset.editar); if (!u) return;
            campoId.value = u.id; $("nuevo-nombre").value = u.full_name || "";
            $("nuevo-usuario").value = u.username || ""; $("nuevo-email").value = u.email || "";
            $("nuevo-email").disabled = true; $("nuevo-password").required = false;
            $("nuevo-password").placeholder = "Déjala vacía para conservarla";
            $("titulo-form-usuario").textContent = "Modificar usuario";
            $("btn-guardar-usuario").textContent = "Guardar cambios";
            $("form-usuario").scrollIntoView({ behavior: "smooth" });
        }
        if (del) {
            const id = del.dataset.eliminar;
            if (id === currentUser.id) { mostrarMensaje(mensajeUsuarios, "No puedes eliminar tu propia cuenta activa.", "warning"); return; }
            const u = usuarios.find(x => x.id === id); if (!u || u.role === "administrador") return;
            if (!confirm(`¿Deseas eliminar la cuenta de ${u.full_name}? Esta acción no se puede deshacer.`)) return;
            try { await adminAction("delete", { id }); mostrarMensaje(mensajeUsuarios, "Cuenta eliminada."); await cargarUsuariosAdmin(); }
            catch (error) { mostrarMensaje(mensajeUsuarios, error.message, "danger"); }
        }
    });

    function resetAdminForm() {
        $("nuevo-email").disabled = false; $("nuevo-password").required = false;
        $("nuevo-password").placeholder = "Obligatoria al crear; opcional al editar";
        $("titulo-form-usuario").textContent = "Agregar usuario";
        $("btn-guardar-usuario").textContent = "Guardar usuario";
    }
    $("btn-cancelar-edicion").addEventListener("click", () => { formUsuario.reset(); campoId.value = ""; resetAdminForm(); mensajeUsuarios.innerHTML = ""; });

    // Enlace del reglamento (preferencia local del navegador).
    function cargarEnlaceReglamento() {
        const url = localStorage.getItem(STORAGE_LINK);
        const enlace = $("enlace-reglamento-online"); const sinEnlace = $("sin-enlace-reglamento");
        if (url) { enlace.href = url; enlace.hidden = false; sinEnlace.hidden = true; }
        else { enlace.hidden = true; sinEnlace.hidden = false; }
    }
    function cargarEnlaceAdmin() { $("url-reglamento").value = localStorage.getItem(STORAGE_LINK) || ""; }
    $("btn-guardar-enlace").addEventListener("click", () => {
        if (!esAdmin()) return;
        const url = $("url-reglamento").value.trim();
        if (!url) { localStorage.removeItem(STORAGE_LINK); mostrarMensaje($("mensaje-enlace"), "Se quitó el enlace configurado.", "info"); cargarEnlaceReglamento(); return; }
        try { const parsed = new URL(url); if (!["http:","https:"].includes(parsed.protocol)) throw new Error(); localStorage.setItem(STORAGE_LINK, parsed.href); mostrarMensaje($("mensaje-enlace"), "Enlace guardado en este navegador."); cargarEnlaceReglamento(); }
        catch (_) { mostrarMensaje($("mensaje-enlace"), "Escribe una URL válida que comience con https:// o http://.", "danger"); }
    });

    // Cuestionario original: cinco preguntas.
    const contenedor = $("preguntas-test"); const botonCalificar = $("btn-calificar");
    const botonReiniciar = $("btn-reiniciar"); const resultado = $("resultado-test");
    const preguntas = [
        { pregunta: "1. ¿Qué debes hacer cuando el semáforo está en rojo?", opciones: ["Acelerar para pasar rápidamente", "Detenerte antes de la línea de alto", "Tocar el claxon y continuar", "Pasar si no hay otros vehículos"], correcta: 1 },
        { pregunta: "2. ¿Para qué sirve el cinturón de seguridad?", opciones: ["Para evitar que el vehículo consuma combustible", "Para conducir a mayor velocidad", "Para reducir el riesgo de lesiones en un accidente", "Para sustituir las bolsas de aire"], correcta: 2 },
        { pregunta: "3. ¿Qué debes hacer si necesitas usar tu teléfono mientras conduces?", opciones: ["Leer los mensajes rápidamente", "Sostenerlo con una mano", "Esperar a detenerte en un lugar seguro", "Usarlo solamente cuando hay poco tráfico"], correcta: 2 },
        { pregunta: "4. ¿Qué debes hacer al acercarte a un cruce peatonal?", opciones: ["Aumentar la velocidad", "Prestar atención y ceder el paso cuando corresponda", "Tocar el claxon para que las personas se aparten", "Rebasar a los vehículos detenidos sin verificar"], correcta: 1 },
        { pregunta: "5. ¿Qué debes hacer antes de cambiar de carril?", opciones: ["Revisar el entorno, verificar los espejos y señalizar", "Cambiar rápidamente sin avisar", "Frenar de golpe", "Confiar únicamente en el claxon"], correcta: 0 }
    ];
    function mostrarPreguntas() {
        contenedor.innerHTML = "";
        preguntas.forEach((p, i) => {
            const card = document.createElement("div"); card.className = "mb-4 p-3 border rounded";
            const h = document.createElement("h5"); h.className = "mb-3"; h.textContent = p.pregunta; card.appendChild(h);
            p.opciones.forEach((op, j) => { const label = document.createElement("label"); label.className = "d-block p-2 rounded mb-2"; label.style.cursor = "pointer"; const radio = document.createElement("input"); radio.type = "radio"; radio.name = `pregunta-${i}`; radio.value = j; radio.className = "form-check-input me-2"; label.append(radio, document.createTextNode(op)); card.appendChild(label); });
            contenedor.appendChild(card);
        }); resultado.innerHTML = ""; botonCalificar.disabled = false;
    }
    async function calificarTest() {
        let aciertos = 0, sinResponder = 0; const respuestas = [];
        preguntas.forEach((p, i) => { const selected = document.querySelector(`input[name="pregunta-${i}"]:checked`); if (!selected) sinResponder++; else { const value = Number(selected.value); respuestas.push({ question: p.pregunta, selected: p.opciones[value], correct: value === p.correcta }); if (value === p.correcta) aciertos++; } });
        if (sinResponder) { resultado.innerHTML = `<div class="alert alert-warning">Te faltan ${sinResponder} pregunta(s) por responder. Contesta todas antes de calificar.</div>`; return; }
        const pct = Math.round(aciertos / preguntas.length * 100);
        const msg = pct === 100 ? "¡Excelente! Respondiste todas correctamente." : pct >= 60 ? "¡Buen trabajo! Puedes seguir aprendiendo sobre seguridad vial." : "Repasa las normas de seguridad vial e inténtalo de nuevo.";
        resultado.innerHTML = `<div class="alert alert-info"><h4>Resultado del test</h4><p>Aciertos: ${aciertos} de ${preguntas.length}</p><p>Calificación: ${pct}%</p><p class="mb-0">${msg}</p></div>`;
        botonCalificar.disabled = true;
        if (currentUser) {
            const { error } = await supabaseClient.from("quiz_results").insert({ user_id: currentUser.id, score: aciertos, total_questions: preguntas.length, answers: respuestas });
            if (error) { console.error(error); resultado.insertAdjacentHTML("beforeend", `<p class="small text-warning">No se pudo guardar el resultado en la nube. Tu calificación se muestra arriba.</p>`); }
            else resultado.insertAdjacentHTML("beforeend", `<p class="small text-success">Resultado guardado en tu cuenta.</p>`);
        }
    }
    botonCalificar.addEventListener("click", calificarTest); botonReiniciar.addEventListener("click", mostrarPreguntas); mostrarPreguntas();

    // Recuperar sesión segura de Supabase.
    document.body.classList.add("no-autenticado"); botonCerrar.hidden = true; navAdmin.hidden = true; panelAdmin.hidden = true;
    const { data: { session } } = await supabaseClient.auth.getSession();
    if (session?.user) await mostrarAplicacion(session.user); else pantallaLogin.hidden = false;
    supabaseClient.auth.onAuthStateChange(async (event, sessionNow) => {
        if (event === "SIGNED_IN" && sessionNow?.user && !currentUser) await mostrarAplicacion(sessionNow.user);
        if (event === "SIGNED_OUT") { currentUser = null; currentProfile = null; }
    });

    // Modal informativo de faltas viales.
    window.verFalta = function(indice) {
        const faltas = [
            ["Exceso de velocidad", "Aumenta la posibilidad de perder el control y reduce el tiempo de reacción.", "Respeta los límites y adapta la velocidad al camino.", "Consulta las disposiciones vigentes sobre límites de velocidad."],
            ["Distracción por celular", "Apartar la atención del camino puede provocar una colisión.", "Evita manipular el teléfono mientras conduces.", "Consulta las disposiciones vigentes sobre conducción y distracciones."],
            ["No usar cinturón", "Incrementa el riesgo de lesiones para los ocupantes.", "Utiliza correctamente el cinturón en todos los asientos.", "Consulta las disposiciones vigentes sobre dispositivos de seguridad."],
            ["No respetar señales", "Ignorar señales puede ocasionar conflictos y accidentes.", "Obedece semáforos, señales e indicaciones viales.", "Consulta las disposiciones vigentes sobre señalización."],
            ["Estacionamiento indebido", "Puede obstruir cruces, banquetas y circulación.", "Estaciona únicamente en lugares permitidos.", "Consulta las disposiciones vigentes sobre estacionamiento."],
            ["Rebasar por el acotamiento", "Puede poner en riesgo a otros vehículos y a personas detenidas en el acotamiento.", "Mantente en el carril correspondiente y rebasa solo donde esté permitido.", "Consulta las disposiciones vigentes sobre circulación y rebase."]
        ];
        const f = faltas[indice]; if (!f) return;
        $("modalTitulo").textContent = f[0]; $("modalRiesgo").textContent = f[1]; $("modalPrevencion").textContent = f[2]; $("modalReglamento").textContent = f[3];
        bootstrap.Modal.getOrCreateInstance($("modalFalta")).show();
    };
});
