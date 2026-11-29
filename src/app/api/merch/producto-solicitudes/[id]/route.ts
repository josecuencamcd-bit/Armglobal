import { after } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { ok, fail, fromSupabaseError, parseBody } from "@/lib/api-helpers";
import { identidadActuante } from "@/lib/identidad";
import { avisarResultadoSolicitudMerch } from "@/lib/email";
import { z } from "zod";

/**
 * Resuelve una solicitud de compra. Gate real está en RLS
 * (merch_producto_solicitudes_update: área/sirve "Merch" o Admin app).
 * Estados posibles:
 *  - Reservada (desde Pendiente): José validó el comprobante y la reserva —
 *    el stock se descuenta YA (28-nov: "si está reservado, queda bloqueado
 *    del stock", para que no se la lleve otra persona) y la nota (p.ej.
 *    "retira el 5/12 entre 10 y 12") se le manda al comprador por correo.
 *  - Entregada (desde Pendiente o Reservada): cierra la venta. Si venía de
 *    "Reservada" el stock ya se había descontado ahí, así que no se vuelve
 *    a tocar; si venía directo de "Pendiente" (entrega inmediata, sin paso
 *    de reserva) se descuenta acá, igual que antes.
 *  - Rechazada (desde Pendiente o Reservada): si venía de "Reservada" hay
 *    que devolver el stock que se había bloqueado; si venía de "Pendiente"
 *    no hay nada que devolver.
 *  - Anulada (desde Entregada): deshace una venta ya cerrada por error
 *    (28-nov, José: "rechazar o anular venta" — una vez Entregada no había
 *    forma de corregirla) — devuelve el stock que se había descontado,
 *    sea al Reservar o al Entregar directo.
 * Todo movimiento de stock pasa ANTES de tocar la solicitud — si no hay
 * stock suficiente, la solicitud se queda como estaba en vez de mentir
 * sobre un inventario que no existe.
 */
const ResolverSchema = z.object({
  estado: z.enum(["Reservada", "Entregada", "Rechazada", "Anulada"], { error: () => "Estado no válido." }),
  nota: z.string().trim().max(300).optional(),
});

export async function PATCH(req: Request, context: { params: Promise<{ id: string }> }) {
  const params = await context.params;
  const parsedBody = await parseBody(req, ResolverSchema);
  if ("error" in parsedBody) return parsedBody.error;

  const supabase = await createClient();
  const identidad = await identidadActuante(supabase);
  if (!identidad) return fail("No autenticado.", 401);

  const { data: solicitud, error: errGet } = await supabase
    .from("merch_producto_solicitudes")
    .select(
      "producto_id, variante_id, cantidad, estado, solicitante, correo_solicitante, metodo_pago, producto:merch_productos(nombre, descripcion, precio)"
    )
    .eq("id", Number(params.id))
    .maybeSingle();
  if (errGet) return fromSupabaseError(errGet);
  if (!solicitud) return fail("No tienes permiso, o la solicitud no existe.", 403);

  const nuevoEstado = parsedBody.data.estado;
  const estadoActual = solicitud.estado;

  const TRANSICIONES_VALIDAS: Record<string, string[]> = {
    Pendiente: ["Reservada", "Entregada", "Rechazada"],
    Reservada: ["Entregada", "Rechazada"],
    Entregada: ["Anulada"],
  };
  if (!(TRANSICIONES_VALIDAS[estadoActual] ?? []).includes(nuevoEstado)) {
    return fail(`Esta solicitud está "${estadoActual}" y no se puede pasar a "${nuevoEstado}".`, 409);
  }

  const reservaStockAhora = nuevoEstado === "Reservada" && estadoActual === "Pendiente";
  const entregaDirecta = nuevoEstado === "Entregada" && estadoActual === "Pendiente";
  const devuelveStock =
    (nuevoEstado === "Rechazada" && estadoActual === "Reservada") ||
    (nuevoEstado === "Anulada" && estadoActual === "Entregada");

  if (reservaStockAhora || entregaDirecta) {
    const { error: errMov } = await supabase.rpc("merch_producto_registrar_movimiento", {
      p_producto_id: solicitud.producto_id,
      p_cantidad: solicitud.cantidad,
      p_tipo_mov: "Venta",
      p_nota: `Solicitud #${params.id}${nuevoEstado === "Reservada" ? " (reservado)" : ""}`,
      p_por: identidad.perfil.correo,
      p_metodo_pago: null,
      p_variante_id: solicitud.variante_id,
    });
    if (errMov) return fromSupabaseError(errMov);
  } else if (devuelveStock) {
    const { error: errMov } = await supabase.rpc("merch_producto_registrar_movimiento", {
      p_producto_id: solicitud.producto_id,
      p_cantidad: solicitud.cantidad,
      p_tipo_mov: "Entrada",
      p_nota: `Solicitud #${params.id} rechazada tras reserva — vuelve a stock`,
      p_por: identidad.perfil.correo,
      p_metodo_pago: null,
      p_variante_id: solicitud.variante_id,
    });
    if (errMov) return fromSupabaseError(errMov);
  }

  // Al Reservar se fija el vencimiento automático a 7 días (29-nov, José:
  // "tienes 7 días para retirar tu producto... si en 7 días tu reserva no
  // quedará anulada") — el cron de /api/cron/merch-vencer-reservas la anula
  // sola pasada esa fecha, sin importar el método de pago.
  const venceEn = reservaStockAhora ? new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString() : undefined;

  const { data, error, count } = await supabase
    .from("merch_producto_solicitudes")
    .update(
      {
        ...parsedBody.data,
        ...(venceEn ? { vence_en: venceEn } : {}),
        resuelto_por: identidad.perfil.correo,
        resuelto_en: new Date().toISOString(),
      },
      { count: "exact" }
    )
    .eq("id", Number(params.id))
    .select()
    .maybeSingle();
  if (error) return fromSupabaseError(error);
  if (count === 0) return fail("No tienes permiso, o la solicitud no existe.", 403);

  if (solicitud.correo_solicitante) {
    after(async () => {
      try {
        const producto = solicitud.producto as { nombre: string; descripcion: string | null; precio: number } | null;
        await avisarResultadoSolicitudMerch({
          correo: solicitud.correo_solicitante!,
          nombre: solicitud.solicitante,
          producto: producto?.nombre ?? "tu producto",
          descripcion: producto?.descripcion,
          cantidad: solicitud.cantidad,
          monto: producto ? producto.precio * solicitud.cantidad : null,
          estado: nuevoEstado,
          nota: parsedBody.data.nota,
          venceEn,
          // Quien resolvió (Jennifer, José, etc.) ya tiene su WhatsApp en su
          // perfil — se lo pasamos al correo para que el comprador pueda
          // escribirle directo con cualquier duda, sin que ella tenga que
          // tipearlo a mano en la nota cada vez.
          contactoNombre: identidad.perfil.nombre,
          contactoTelefono: identidad.perfil.telefono,
        });
      } catch {
        // no bloqueamos la respuesta por un fallo de envío
      }
    });
  }

  return ok(data);
}
