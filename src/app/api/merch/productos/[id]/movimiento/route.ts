import { createClient } from "@/lib/supabase/server";
import { ok, fail, fromSupabaseError, parseBody } from "@/lib/api-helpers";
import { identidadActuante } from "@/lib/identidad";
import { z } from "zod";

/** "Entrada" (cargar stock) o "Venta" (rebaja stock sola, congela el
 * precio/monto y guarda el método de pago recibido, para el informe de
 * ingresos). Mismo patrón que /api/merch/articulos/movimiento pero para el
 * catálogo general — todo el trabajo (lock + update stock + insertar en el
 * ledger) lo hace merch_producto_registrar_movimiento() en una sola
 * transacción; la función valida ella misma el permiso (líder de Merch,
 * Admin app, o cualquiera que SIRVA en Merch — un Pastor puede VER el
 * catálogo/informe pero esta función le rechaza registrar movimientos;
 * Finanzas y Ministro quedaron afuera el 28-nov). */
const MovimientoSchema = z.discriminatedUnion("tipo_mov", [
  z.object({
    tipo_mov: z.literal("Entrada"),
    cantidad: z.number().int().min(1).max(1_000_000),
    nota: z.string().trim().max(300).optional(),
    // Qué talla/color se repone — solo aplica a productos con variantes
    // (Vestuario); el resto no manda esto.
    variante_id: z.number().int().positive().optional(),
  }),
  z.object({
    tipo_mov: z.literal("Venta"),
    cantidad: z.number().int().min(1).max(1_000_000),
    metodo_pago: z.enum(["Efectivo", "Transferencia", "Tarjeta"], { error: () => "Elige cómo pagó." }),
    nota: z.string().trim().max(300).optional(),
    variante_id: z.number().int().positive().optional(),
  }),
]);

export async function POST(req: Request, context: { params: Promise<{ id: string }> }) {
  const params = await context.params;
  const parsedBody = await parseBody(req, MovimientoSchema);
  if ("error" in parsedBody) return parsedBody.error;

  const supabase = await createClient();
  const identidad = await identidadActuante(supabase);
  if (!identidad) return fail("No autenticado.", 401);

  const { data, error } = await supabase.rpc("merch_producto_registrar_movimiento", {
    p_producto_id: Number(params.id),
    p_cantidad: parsedBody.data.cantidad,
    p_tipo_mov: parsedBody.data.tipo_mov,
    p_nota: parsedBody.data.nota ?? "",
    p_por: identidad.perfil.correo,
    p_metodo_pago: parsedBody.data.tipo_mov === "Venta" ? parsedBody.data.metodo_pago : null,
    p_variante_id: parsedBody.data.variante_id ?? null,
  });
  if (error) return fromSupabaseError(error);
  return ok(data, 201);
}
