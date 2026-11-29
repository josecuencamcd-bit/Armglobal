import { createClient } from "@/lib/supabase/server";
import { ok, fail, fromSupabaseError } from "@/lib/api-helpers";
import { identidadActuante } from "@/lib/identidad";

/**
 * Anula una venta ya registrada del catálogo general de Merch, buscada por
 * id desde el informe de ingresos (desde/hasta) — cubre tanto una venta
 * directa ("Registrar venta" en el catálogo) como una venta que vino de
 * una solicitud resuelta "Entregada": ambas quedan como la misma fila
 * tipo_mov='Venta' en merch_producto_movimientos. José (29-nov): a
 * diferencia del "Anular venta" de las solicitudes (solo Entregadas
 * recientes), esto no tiene límite de tiempo — se busca por fecha y se
 * anula. Devuelve el stock y marca la fila como anulada (deja de contar
 * en el informe); el permiso y el candado de "ya estaba anulada" los
 * valida merch_producto_anular_venta() en una sola transacción.
 */
export async function POST(_req: Request, context: { params: Promise<{ id: string }> }) {
  const params = await context.params;
  const id = Number(params.id);
  if (!Number.isInteger(id) || id <= 0) return fail("Id inválido.", 400);

  const supabase = await createClient();
  const identidad = await identidadActuante(supabase);
  if (!identidad) return fail("No autenticado.", 401);

  const { data, error } = await supabase.rpc("merch_producto_anular_venta", {
    p_movimiento_id: id,
    p_por: identidad.perfil.correo,
  });
  if (error) return fromSupabaseError(error);
  return ok(data);
}
