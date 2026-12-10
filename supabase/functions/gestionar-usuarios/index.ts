// Función segura para que un ADMIN agregue usuarios a la app de inventario.
// Acciones: "invitar" (envía correo de invitación), "reenviar" (vuelve a invitar a quien no aceptó)
// y "crear" (crea el usuario con una clave temporal; sirve cuando el correo no puede enviarse).
import { createClient } from "npm:@supabase/supabase-js@2";

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const resp = (b: unknown, s = 200) =>
  new Response(JSON.stringify(b), { status: s, headers: { ...CORS, "Content-Type": "application/json" } });
const ROLES = ["admin", "editor", "lector"];
const SITIO = "https://inventario-grupo5.onrender.com";

function textoError(m: string) {
  if (/already (been )?registered|already exists/i.test(m)) return "Ese correo ya tiene una cuenta. Búscalo en la lista de usuarios.";
  if (/not authorized|authorized address/i.test(m)) return "SIN_CORREO: el servicio de correo gratuito de Supabase solo envía a los miembros de tu cuenta de Supabase. Conecta el correo de la empresa (SMTP) o crea el usuario con clave temporal.";
  if (/rate limit/i.test(m)) return "SIN_CORREO: se alcanzó el límite de correos por hora de Supabase. Espera un rato o crea el usuario con clave temporal.";
  if (/password/i.test(m)) return "La clave temporal no es válida: usa al menos 8 caracteres.";
  return m;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (req.method !== "POST") return resp({ error: "Método no permitido" }, 405);
  try {
    const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const token = (req.headers.get("Authorization") || "").replace(/^Bearer\s+/i, "");
    const { data: { user }, error: eu } = await admin.auth.getUser(token);
    if (eu || !user) return resp({ error: "Tu sesión no es válida. Sal y vuelve a ingresar." }, 401);
    const { data: yo } = await admin.from("perfiles").select("rol, activo, nombre").eq("id", user.id).maybeSingle();
    if (!yo || !yo.activo || yo.rol !== "admin") return resp({ error: "Solo un administrador puede agregar usuarios." }, 403);

    const b = await req.json().catch(() => ({}));
    const accion = String(b.accion || "invitar");
    const correo = String(b.correo || "").trim().toLowerCase();
    const nombre = String(b.nombre || "").trim();
    const rol = String(b.rol || "");
    const clave = String(b.clave || "");
    const redirectTo = String(b.redirectTo || "").startsWith(SITIO) ? String(b.redirectTo) : SITIO;
    const bit = (detalle: string) =>
      admin.from("bitacora").insert({ tipo: "Usuarios", origen: "sistema", detalle, usuario_nombre: yo.nombre });

    if (accion === "reenviar") {
      const id = String(b.id || "");
      const { data: u, error } = await admin.auth.admin.getUserById(id);
      if (error || !u?.user) return resp({ error: "No se encontró el usuario." }, 404);
      if (u.user.email_confirmed_at || u.user.last_sign_in_at) return resp({ error: "Ese usuario ya aceptó la invitación: puede ingresar con su clave o usar \"Olvidé mi contraseña\"." }, 400);
      const { data: p } = await admin.from("perfiles").select("nombre, rol").eq("id", id).maybeSingle();
      await admin.auth.admin.deleteUser(id);
      const { data: inv, error: ei } = await admin.auth.admin.inviteUserByEmail(u.user.email!, { data: { nombre: p?.nombre }, redirectTo });
      if (ei) return resp({ error: textoError(ei.message), perdido: { correo: u.user.email, nombre: p?.nombre, rol: p?.rol } }, 400);
      await admin.from("perfiles").update({ nombre: p?.nombre, rol: p?.rol || "lector", activo: true }).eq("id", inv.user.id);
      await bit(`Invitación reenviada a ${u.user.email}.`);
      return resp({ ok: true });
    }

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(correo)) return resp({ error: "Escribe un correo válido." }, 400);
    if (nombre.length < 2 || nombre.length > 80) return resp({ error: "Escribe el nombre y apellido (2 a 80 letras)." }, 400);
    if (!ROLES.includes(rol)) return resp({ error: "Elige el rol: admin, editor o lector." }, 400);

    let nuevoId = "";
    if (accion === "crear") {
      if (clave.length < 8) return resp({ error: "La clave temporal debe tener al menos 8 caracteres." }, 400);
      const { data, error } = await admin.auth.admin.createUser({
        email: correo, password: clave, email_confirm: true, user_metadata: { nombre, cambiar_clave: true },
      });
      if (error) return resp({ error: textoError(error.message) }, 400);
      nuevoId = data.user.id;
    } else {
      const { data, error } = await admin.auth.admin.inviteUserByEmail(correo, { data: { nombre }, redirectTo });
      if (error) return resp({ error: textoError(error.message) }, 400);
      nuevoId = data.user.id;
    }
    const { error: ep } = await admin.from("perfiles").update({ nombre, rol, activo: true }).eq("id", nuevoId);
    if (ep) return resp({ error: "El usuario se creó pero no se pudo asignar el rol: " + ep.message }, 500);
    await bit(accion === "crear"
      ? `Usuario creado con clave temporal: ${correo} (${nombre}), rol ${rol}. Debe cambiar la clave al ingresar.`
      : `Invitación enviada a ${correo} (${nombre}) con rol ${rol}.`);
    return resp({ ok: true, id: nuevoId });
  } catch (e) {
    return resp({ error: String((e as Error)?.message || e) }, 500);
  }
});
