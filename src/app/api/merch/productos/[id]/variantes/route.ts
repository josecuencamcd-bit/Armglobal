import { createClient } from "@/lib/supabase/server";
import { ok, fail, fromSupabaseError, parseBody } from "@/lib/api-helpers";
import { TALLAS, TIPOS_PRENDA } from "@/lib/sesiones";
import { z } from "zod";

/**
 * Agrega una talla/color nueva a un producto ya creado (José, 29-nov: "los
 * colores disponibles en ese modelo y las tallas disponibles" — se van
 * sumando con el tiempo, no todas de una). RLS de merch_producto_variantes
 * (vía join al producto) ya exige área Merch o Admin app para escribir;
 * acá solo se valida que el producto exista y se recalcula el stock total.
 */
const NuevaVarianteSchema = z.object({
  tipo: z.enum(TIPOS_PRENDA, { error: () => "Elige si es polera, polerón o gorra." }),
  talla: z.enum(TALLAS, { error: () => "Talla no válida." }),
  color: z.string().trim().max(40).default(""),
  stock: z.number().int().min(0).max(1_000_000).default(0),
});

export async function POST(req: Request, context: { params: Promise<{ id: string }> }) {
  const params = await context.params;
  const productoId = Number(params.id);
  const parsedBody = await parseBody(req, NuevaVarianteSchema);
  if ("error" in parsedBody) return parsedBody.error;

  const supabase = await createClient();

  const { data: variante, error } = await supabase
    .from("merch_producto_variantes")
    .insert({ producto_id: productoId, ...parsedBody.data })
    .select()
    .single();
  if (error) {
    if (error.code === "23505") return fail("Esa talla y color ya existen para este producto.", 409);
    return fromSupabaseError(error);
  }

  const { error: errSum } = await supabase.rpc("merch_producto_recalcular_stock", { p_producto_id: productoId });
  if (errSum) return fromSupabaseError(errSum);

  return ok(variante, 201);
}
