import { createClient } from "@/lib/supabase/server";
import { ok, fail, fromSupabaseError } from "@/lib/api-helpers";
import { CAMPUS } from "@/lib/sesiones";

/**
 * Producto destacado para la tarjeta de Inicio (1-dic, José: "mayor
 * fluidez"). Antes, Inicio pedía /api/merch/productos con TODOS los
 * productos activos del campus y TODAS sus fotos (cada una hasta 45KB en
 * base64, hasta 6 por producto) solo para sortear una al azar en el
 * cliente y descartar el resto. El sorteo ahora lo hace la base
 * (merch_producto_destacado) y esta ruta solo reenvía esa una fila — el
 * payload pasa de "todo el catálogo con fotos" a un producto con una foto.
 */
export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const campus = CAMPUS.find((c) => c === searchParams.get("campus"));
  if (!campus) return fail("Falta el campus.", 400);

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("merch_producto_destacado", { p_campus: campus });
  if (error) return fromSupabaseError(error);
  if (data?.[0]) return ok(data[0]);

  // 14-dic, José: "el catálogo de merch tiene que mostrar algo" — si el
  // campus del usuario todavía no tiene productos propios, la tarjeta no
  // se queda con el ícono genérico: mostramos un producto real de
  // cualquier otro campus (marcado con el suyo, para no confundir sobre
  // dónde retirarlo) en vez de nada.
  const { data: otro, error: errOtro } = await supabase
    .from("merch_productos")
    .select("id, nombre, precio, foto_url, fotos, campus")
    .eq("activo", true)
    .order("creado_en", { ascending: false })
    .limit(20);
  if (errOtro) return fromSupabaseError(errOtro);
  const conFoto = (otro ?? []).filter((p) => p.foto_url || (Array.isArray(p.fotos) && p.fotos.length > 0));
  if (conFoto.length === 0) return ok(null);
  const elegido = conFoto[Math.floor(Math.random() * conFoto.length)];
  return ok({
    id: elegido.id,
    nombre: elegido.nombre,
    precio: elegido.precio,
    foto: (Array.isArray(elegido.fotos) && elegido.fotos[0]) || elegido.foto_url,
    campus: elegido.campus,
  });
}
