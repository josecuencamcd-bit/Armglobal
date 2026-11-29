import { createClient } from "@/lib/supabase/server";
import { ok, fail, fromSupabaseError, parseBody } from "@/lib/api-helpers";
import { identidadActuante } from "@/lib/identidad";
import { z } from "zod";

/**
 * Reserva manual: José o Jennifer atienden a alguien en persona (sin pasar
 * por el link de la vitrina) que quiere "llevarlo pero paga/retira después"
 * (José, 29-nov: "en la tarjeta del producto... debe tener el aceptar...
 * o anular reserva" — la tarjeta de venta directa solo tenía "Registrar
 * venta", sin ese paso intermedio). Crea una solicitud ya en estado
 * "Reservada" (descuenta el stock YA, igual que una reserva que viene de
 * la vitrina) y de ahí en adelante se resuelve con los mismos botones
 * "Cancelar reserva"/"Entregar" del panel de solicitudes — no hay correo
 * del comprador porque no tiene cuenta, así que no se le avisa por correo.
 */
const ReservarSchema = z.object({
  cantidad: z.number().int().min(1).max(1_000_000),
  solicitante: z.string().trim().min(1, "Falta el nombre de quien reserva.").max(120),
  metodo_pago: z.enum(["Transferencia", "Presencial"], { error: () => "Elige cómo va a pagar." }),
  nota: z.string().trim().max(300).optional(),
});

export async function POST(req: Request, context: { params: Promise<{ id: string }> }) {
  const params = await context.params;
  const productoId = Number(params.id);
  const parsedBody = await parseBody(req, ReservarSchema);
  if ("error" in parsedBody) return parsedBody.error;

  const supabase = await createClient();
  const identidad = await identidadActuante(supabase);
  if (!identidad) return fail("No autenticado.", 401);

  const { data: producto, error: errProd } = await supabase
    .from("merch_productos")
    .select("campus")
    .eq("id", productoId)
    .maybeSingle();
  if (errProd) return fromSupabaseError(errProd);
  if (!producto) return fail("El producto no existe.", 404);

  // Descuenta el stock ya (igual que al reservar desde una solicitud de la
  // vitrina) — valida el permiso de Merch y el stock disponible en una sola
  // transacción; si no hay stock, esto falla antes de crear nada.
  const { error: errMov } = await supabase.rpc("merch_producto_registrar_movimiento", {
    p_producto_id: productoId,
    p_cantidad: parsedBody.data.cantidad,
    p_tipo_mov: "Venta",
    p_nota: `Reserva manual${parsedBody.data.nota ? ` — ${parsedBody.data.nota}` : ""}`,
    p_por: identidad.perfil.correo,
    p_metodo_pago: null,
  });
  if (errMov) return fromSupabaseError(errMov);

  const { data, error } = await supabase
    .from("merch_producto_solicitudes")
    .insert({
      campus: producto.campus,
      producto_id: productoId,
      cantidad: parsedBody.data.cantidad,
      metodo_pago: parsedBody.data.metodo_pago,
      nota: parsedBody.data.nota || null,
      solicitante: parsedBody.data.solicitante,
      correo_solicitante: null,
      estado: "Reservada",
      resuelto_por: identidad.perfil.correo,
      resuelto_en: new Date().toISOString(),
    })
    .select()
    .single();
  if (error) return fromSupabaseError(error);
  return ok(data, 201);
}
