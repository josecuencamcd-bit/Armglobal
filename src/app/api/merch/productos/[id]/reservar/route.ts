import { after } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { ok, fail, fromSupabaseError, parseBody } from "@/lib/api-helpers";
import { identidadActuante } from "@/lib/identidad";
import { avisarResultadoSolicitudMerch } from "@/lib/email";
import { z } from "zod";

/**
 * Reserva manual: José o Jennifer atienden a alguien en persona (sin pasar
 * por el link de la vitrina) que quiere "llevarlo pero paga/retira después"
 * (José, 29-nov: "en la tarjeta del producto... debe tener el aceptar...
 * o anular reserva" — la tarjeta de venta directa solo tenía "Registrar
 * venta", sin ese paso intermedio). Crea una solicitud ya en estado
 * "Reservada" (descuenta el stock YA, igual que una reserva que viene de
 * la vitrina) y de ahí en adelante se resuelve con los mismos botones
 * "Anular reserva"/"Entregar" del panel de solicitudes. Teléfono/correo son
 * opcionales acá (quien atiende puede no tenerlos) — si se deja el correo,
 * igual le llega el aviso de reserva (con el vencimiento a 7 días) y de
 * resultado, igual que a quien pidió por el link de la vitrina.
 */
const ReservarSchema = z.object({
  cantidad: z.number().int().min(1).max(1_000_000),
  solicitante: z.string().trim().min(1, "Falta el nombre de quien reserva.").max(120),
  metodo_pago: z.enum(["Transferencia", "Presencial"], { error: () => "Elige cómo va a pagar." }),
  telefono: z.string().trim().max(60).optional(),
  correo: z.string().trim().email("Ese correo no parece válido.").max(160).optional().or(z.literal("")),
  nota: z.string().trim().max(300).optional(),
  // Talla/color reservada — solo para productos con variantes (Vestuario).
  variante_id: z.number().int().positive().optional(),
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
    .select("campus, nombre, descripcion, precio")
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
    p_variante_id: parsedBody.data.variante_id ?? null,
  });
  if (errMov) return fromSupabaseError(errMov);

  // Mismo vencimiento automático a 7 días que una reserva venida de la
  // vitrina (ver /api/merch/producto-solicitudes/[id]) — el cron de
  // /api/cron/merch-vencer-reservas la anula sola pasada esa fecha.
  const venceEn = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();
  const correo = parsedBody.data.correo || null;

  const { data, error } = await supabase
    .from("merch_producto_solicitudes")
    .insert({
      campus: producto.campus,
      producto_id: productoId,
      variante_id: parsedBody.data.variante_id ?? null,
      cantidad: parsedBody.data.cantidad,
      metodo_pago: parsedBody.data.metodo_pago,
      nota: parsedBody.data.nota || null,
      solicitante: parsedBody.data.solicitante,
      correo_solicitante: correo,
      telefono_solicitante: parsedBody.data.telefono || null,
      vence_en: venceEn,
      estado: "Reservada",
      resuelto_por: identidad.perfil.correo,
      resuelto_en: new Date().toISOString(),
    })
    .select()
    .single();
  if (error) return fromSupabaseError(error);

  if (correo) {
    after(async () => {
      try {
        await avisarResultadoSolicitudMerch({
          correo,
          nombre: parsedBody.data.solicitante,
          producto: producto.nombre,
          descripcion: producto.descripcion,
          cantidad: parsedBody.data.cantidad,
          monto: producto.precio * parsedBody.data.cantidad,
          estado: "Reservada",
          nota: parsedBody.data.nota,
          venceEn,
          contactoNombre: identidad.perfil.nombre,
          contactoTelefono: identidad.perfil.telefono,
        });
      } catch {
        // no bloqueamos la respuesta por un fallo de envío
      }
    });
  }

  return ok(data, 201);
}
