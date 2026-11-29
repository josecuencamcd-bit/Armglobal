import { after } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { ok, fail, fromSupabaseError, parseBody } from "@/lib/api-helpers";
import { identidadActuante } from "@/lib/identidad";
import { avisarResultadoPedidoMerch } from "@/lib/email";
import { z } from "zod";

/**
 * Resuelve de una sola vez TODAS las solicitudes de un mismo pedido
 * (varios productos cargados juntos desde el carrito, que comparten
 * pedido_id) — mismas reglas y movimientos de stock que
 * /api/merch/producto-solicitudes/[id], pero aplicados a cada producto del
 * pedido y con un solo correo combinado al comprador, en vez de aprobar
 * producto por producto (29-nov, José: "es un solo pago que está haciendo,
 * porque viene agrupado en una sola compra y en la aplicación lo está
 * separando y hay que aprobar uno por uno").
 */
const ResolverSchema = z.object({
  estado: z.enum(["Reservada", "Entregada", "Rechazada", "Anulada"], { error: () => "Estado no válido." }),
  nota: z.string().trim().max(300).optional(),
});

const TRANSICIONES_VALIDAS: Record<string, string[]> = {
  Pendiente: ["Reservada", "Entregada", "Rechazada"],
  Reservada: ["Entregada", "Rechazada"],
  Entregada: ["Anulada"],
};

export async function PATCH(req: Request, context: { params: Promise<{ id: string }> }) {
  const params = await context.params;
  const parsedBody = await parseBody(req, ResolverSchema);
  if ("error" in parsedBody) return parsedBody.error;

  const supabase = await createClient();
  const identidad = await identidadActuante(supabase);
  if (!identidad) return fail("No autenticado.", 401);

  const { data: solicitudes, error: errGet } = await supabase
    .from("merch_producto_solicitudes")
    .select(
      "id, producto_id, variante_id, cantidad, estado, solicitante, correo_solicitante, metodo_pago, producto:merch_productos(nombre, descripcion, precio)"
    )
    .eq("pedido_id", params.id);
  if (errGet) return fromSupabaseError(errGet);
  if (!solicitudes || solicitudes.length === 0) return fail("No tienes permiso, o el pedido no existe.", 403);

  const nuevoEstado = parsedBody.data.estado;

  // Un producto del pedido puede haber sido resuelto antes por separado
  // (flujo individual viejo, o una corrección manual) y quedar en un estado
  // final (Rechazada/Anulada) o ya en el estado pedido. Eso no debe bloquear
  // el resto del pedido: se excluye de la validación, del movimiento de
  // stock y del update — solo se actúa sobre lo que de verdad sigue pendiente.
  const ESTADOS_CERRADOS = new Set(["Rechazada", "Anulada"]);
  const accionables: typeof solicitudes = [];
  for (const s of solicitudes) {
    if (s.estado === nuevoEstado || ESTADOS_CERRADOS.has(s.estado)) continue;
    if (!(TRANSICIONES_VALIDAS[s.estado] ?? []).includes(nuevoEstado)) {
      return fail(`Este pedido tiene un producto en "${s.estado}" que no puede pasar a "${nuevoEstado}".`, 409);
    }
    accionables.push(s);
  }
  if (accionables.length === 0) {
    return fail("Todos los productos de este pedido ya estaban resueltos.", 409);
  }

  const venceEn = nuevoEstado === "Reservada" ? new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString() : undefined;

  for (const s of accionables) {
    const reservaStockAhora = nuevoEstado === "Reservada" && s.estado === "Pendiente";
    const entregaDirecta = nuevoEstado === "Entregada" && s.estado === "Pendiente";
    const devuelveStock =
      (nuevoEstado === "Rechazada" && s.estado === "Reservada") ||
      (nuevoEstado === "Anulada" && s.estado === "Entregada");

    if (reservaStockAhora || entregaDirecta) {
      const { error: errMov } = await supabase.rpc("merch_producto_registrar_movimiento", {
        p_producto_id: s.producto_id,
        p_cantidad: s.cantidad,
        p_tipo_mov: "Venta",
        p_nota: `Pedido ${params.id} · Solicitud #${s.id}${nuevoEstado === "Reservada" ? " (reservado)" : ""}`,
        p_por: identidad.perfil.correo,
        p_metodo_pago: null,
        p_variante_id: s.variante_id,
      });
      if (errMov) return fromSupabaseError(errMov);
    } else if (devuelveStock) {
      const { error: errMov } = await supabase.rpc("merch_producto_registrar_movimiento", {
        p_producto_id: s.producto_id,
        p_cantidad: s.cantidad,
        p_tipo_mov: "Entrada",
        p_nota: `Pedido ${params.id} · Solicitud #${s.id} rechazada tras reserva — vuelve a stock`,
        p_por: identidad.perfil.correo,
        p_metodo_pago: null,
        p_variante_id: s.variante_id,
      });
      if (errMov) return fromSupabaseError(errMov);
    }
  }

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
    .in(
      "id",
      accionables.map((s) => s.id)
    )
    .select();
  if (error) return fromSupabaseError(error);
  if (count === 0) return fail("No tienes permiso, o el pedido no existe.", 403);

  const primera = accionables[0];
  if (primera.correo_solicitante) {
    after(async () => {
      try {
        const total = accionables.reduce((acc, s) => {
          const producto = s.producto as { precio: number } | null;
          return acc + (producto?.precio ?? 0) * s.cantidad;
        }, 0);
        await avisarResultadoPedidoMerch({
          correo: primera.correo_solicitante!,
          nombre: primera.solicitante,
          items: accionables.map((s) => ({
            producto: (s.producto as { nombre: string } | null)?.nombre ?? "Producto",
            cantidad: s.cantidad,
          })),
          total,
          estado: nuevoEstado,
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

  return ok(data);
}
