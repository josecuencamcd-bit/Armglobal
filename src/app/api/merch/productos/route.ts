import { createClient } from "@/lib/supabase/server";
import { ok, fail, fromSupabaseError, parseBody } from "@/lib/api-helpers";
import { procesarFotosProducto } from "@/lib/fotos";
import { CAMPUS, CATEGORIAS_MERCH, TALLAS, TIPOS_PRENDA } from "@/lib/sesiones";
import { z } from "zod";

/**
 * Catálogo general de Merch (vitrina): cualquier persona del campus puede
 * listarlo (RLS merch_productos_select) — solo área "Merch" o Finanzas
 * puede crear/editar (RLS merch_productos_write). Incluye las variantes
 * (talla/color/stock) de cada producto — José, 29-nov: "una sola tarjeta
 * para cargar productos" — Vestuario las usa, el resto queda con el
 * arreglo vacío y sigue funcionando con el stock plano de siempre.
 */
export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const campus = CAMPUS.find((c) => c === searchParams.get("campus"));
  if (!campus) return fail("Falta el campus.", 400);
  const soloActivos = searchParams.get("activos") === "1";

  const supabase = await createClient();
  let query = supabase
    .from("merch_productos")
    .select("*, variantes:merch_producto_variantes(id, tipo, talla, color, stock)")
    .eq("campus", campus)
    .order("nombre");
  if (soloActivos) query = query.eq("activo", true);

  const { data, error } = await query;
  if (error) return fromSupabaseError(error);
  return ok(data ?? []);
}

const FOTO_REGEX = /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/;

const VarianteSchema = z.object({
  tipo: z.enum(TIPOS_PRENDA, { error: () => "Elige si es polera, polerón o gorra." }),
  talla: z.enum(TALLAS, { error: () => "Talla no válida." }),
  color: z.string().trim().max(40).default(""),
  stock: z.number().int().min(0).max(1_000_000).default(0),
});

const ProductoSchema = z.object({
  campus: z.enum(CAMPUS, { error: () => "Campus no válido." }),
  nombre: z.string().trim().min(1, "Falta el nombre.").max(80),
  descripcion: z.string().trim().max(200).optional(),
  precio: z.number().int().min(0).max(100_000_000),
  stock: z.number().int().min(0).max(1_000_000).default(0),
  categoria: z.enum(CATEGORIAS_MERCH, { error: () => "Categoría no válida." }).default("Otros"),
  // Varias fotos por producto (hasta 6); cada una con el mismo formato/tope
  // que integrantes.foto_url y perfiles.foto_url. foto_url (legado, una sola
  // foto) se mantiene sincronizado con fotos[0] para lo que todavía lo lea.
  fotos: z.array(z.string().regex(FOTO_REGEX).max(45_000)).max(6).optional(),
  // Solo para categoría "Vestuario" (José, 29-nov: "un precio por prenda,
  // stock, los colores... y las tallas disponibles") — cada combinación
  // talla+color con su propio stock; cuando viene con filas, manda sobre
  // "stock" (el total del producto se recalcula como la suma).
  variantes: z.array(VarianteSchema).max(60).optional(),
});

export async function POST(req: Request) {
  const parsedBody = await parseBody(req, ProductoSchema);
  if ("error" in parsedBody) return parsedBody.error;

  const { fotos, variantes, stock, ...resto } = parsedBody.data;
  const stockInicial = variantes && variantes.length > 0
    ? variantes.reduce((suma, v) => suma + v.stock, 0)
    : stock;

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("merch_productos")
    .insert({ ...resto, stock: stockInicial, fotos: [], foto_url: null })
    .select()
    .single();
  if (error) return fromSupabaseError(error);

  // Las fotos se suben después del insert porque la carpeta en el bucket
  // público se organiza por id de producto (necesita que ya exista data.id).
  if (fotos && fotos.length > 0) {
    const fotosSubidas = await procesarFotosProducto(fotos, `producto-${data.id}`);
    const { error: errFotos } = await supabase
      .from("merch_productos")
      .update({ fotos: fotosSubidas, foto_url: fotosSubidas[0] ?? null })
      .eq("id", data.id);
    if (errFotos) return fromSupabaseError(errFotos);
    data.fotos = fotosSubidas;
    data.foto_url = fotosSubidas[0] ?? null;
  }

  if (variantes && variantes.length > 0) {
    const { error: errVar } = await supabase
      .from("merch_producto_variantes")
      .insert(variantes.map((v) => ({ producto_id: data.id, tipo: v.tipo, talla: v.talla, color: v.color, stock: v.stock })));
    if (errVar) return fromSupabaseError(errVar);
  }

  return ok(data, 201);
}
