import { createClient } from "@/lib/supabase/server";
import { ok, fail, fromSupabaseError, parseBody } from "@/lib/api-helpers";
import { TALLAS, TIPOS_PRENDA } from "@/lib/sesiones";
import { z } from "zod";

/**
 * Corregir una talla/color ya cargada (José, 29-nov: "tengo que editar" —
 * se equivocó al cargar las poleras). Edita el stock/tipo/talla/color
 * directo, sin pasar por el ledger de movimientos (eso es para ventas/
 * entradas reales, no para corregir un error de carga). RLS de
 * merch_producto_variantes ya exige área Merch o Admin app del campus del
 * producto dueño.
 */
const EdicionVarianteSchema = z.object({
  tipo: z.enum(TIPOS_PRENDA, { error: () => "Elige si es polera, polerón o gorra." }).optional(),
  talla: z.enum(TALLAS, { error: () => "Talla no válida." }).optional(),
  color: z.string().trim().max(40).optional(),
  stock: z.number().int().min(0).max(1_000_000).optional(),
});

export async function PATCH(req: Request, context: { params: Promise<{ id: string; varianteId: string }> }) {
  const params = await context.params;
  const productoId = Number(params.id);
  const varianteId = Number(params.varianteId);
  const parsedBody = await parseBody(req, EdicionVarianteSchema);
  if ("error" in parsedBody) return parsedBody.error;

  const supabase = await createClient();
  const { data, error, count } = await supabase
    .from("merch_producto_variantes")
    .update({ ...parsedBody.data, actualizado_en: new Date().toISOString() }, { count: "exact" })
    .eq("id", varianteId)
    .eq("producto_id", productoId)
    .select()
    .maybeSingle();
  if (error) {
    if (error.code === "23505") return fail("Esa talla y color ya existen para este producto.", 409);
    return fromSupabaseError(error);
  }
  if (count === 0) return fail("No tienes permiso, o esa talla/color no existe.", 403);

  if (parsedBody.data.stock !== undefined) {
    const { error: errSum } = await supabase.rpc("merch_producto_recalcular_stock", { p_producto_id: productoId });
    if (errSum) return fromSupabaseError(errSum);
  }

  return ok(data);
}

export async function DELETE(_req: Request, context: { params: Promise<{ id: string; varianteId: string }> }) {
  const params = await context.params;
  const productoId = Number(params.id);
  const varianteId = Number(params.varianteId);

  const supabase = await createClient();
  const { error, count } = await supabase
    .from("merch_producto_variantes")
    .delete({ count: "exact" })
    .eq("id", varianteId)
    .eq("producto_id", productoId);
  if (error) return fromSupabaseError(error);
  if (count === 0) return fail("No tienes permiso, o esa talla/color no existe.", 403);

  const { error: errSum } = await supabase.rpc("merch_producto_recalcular_stock", { p_producto_id: productoId });
  if (errSum) return fromSupabaseError(errSum);

  return ok({ id: varianteId });
}
