import { createAdminClient } from "@/lib/supabase/admin";
import { avisarResultadoPedidoMerch } from "@/lib/email";

export const dynamic = "force-dynamic";

/**
 * Vence automáticamente las reservas de Merch (merch_producto_solicitudes
 * en estado "Reservada") que pasaron su `vence_en` (7 días desde que se
 * reservaron, se haya pedido por el link de la vitrina, desde el catálogo
 * de la app, o como reserva manual — ver /api/merch/producto-solicitudes/
 * [id] y /api/merch/productos/[id]/reservar) sin que nadie las retirara.
 * José, 29-nov: "tienes 7 días para retirar tu producto... si en 7 días tu
 * reserva no quedará anulada" — antes el stock quedaba bloqueado para
 * siempre si la persona nunca volvía a buscarlo.
 *
 * Pensado como Vercel Cron Job (ver vercel.json), corre una vez al día.
 * Devuelve el stock con la misma RPC que usa el resto de Merch, pero con
 * la variante de 5 argumentos (sin el chequeo de permiso de
 * auth_es_admin_app()/auth_areas()/auth_sirve(), que depende de auth.uid()
 * y no existe en un cron sin sesión) — el cliente admin ya bypassa RLS por
 * sí solo, así que no hace falta ese chequeo acá.
 *
 * Un pedido del carrito puede traer varios productos que comparten
 * pedido_id y todos vencen juntos (se reservaron a la vez, con el mismo
 * vence_en) — se agrupan para mandar UN solo correo combinado por pedido,
 * igual que ya hace /api/merch/producto-solicitudes/pedido/[id] al
 * aprobar/rechazar a mano, en vez de un correo por cada producto (2-dic,
 * José: resolver lo de menor prioridad que había quedado pendiente). Una
 * reserva manual sin pedido_id (null) queda como su propio grupo de un
 * solo producto.
 */
export async function GET(req: Request) {
  if (process.env.CRON_SECRET) {
    const auth = req.headers.get("authorization");
    if (auth !== `Bearer ${process.env.CRON_SECRET}`) {
      return new Response("Unauthorized", { status: 401 });
    }
  }

  const supabase = createAdminClient();
  const resultado = { vencidas: 0, pedidos: 0, errores: 0 };

  const { data: vencidas, error } = await supabase
    .from("merch_producto_solicitudes")
    .select(
      "id, pedido_id, producto_id, variante_id, cantidad, solicitante, correo_solicitante, producto:merch_productos(nombre, precio), variante:merch_producto_variantes(tipo, talla, color)"
    )
    .eq("estado", "Reservada")
    .lt("vence_en", new Date().toISOString());
  if (error) return Response.json({ ok: false, error: error.message }, { status: 500 });

  type Vencida = NonNullable<typeof vencidas>[number];
  const grupos = new Map<string, Vencida[]>();
  for (const s of vencidas ?? []) {
    const clave = s.pedido_id ?? `solo-${s.id}`;
    const grupo = grupos.get(clave);
    if (grupo) grupo.push(s);
    else grupos.set(clave, [s]);
  }

  for (const [, items] of grupos) {
    try {
      for (const s of items) {
        const { error: errMov } = await supabase.rpc("merch_producto_registrar_movimiento", {
          p_producto_id: s.producto_id,
          p_cantidad: s.cantidad,
          p_tipo_mov: "Entrada",
          p_nota: `Solicitud #${s.id} vencida (7 días sin retirar) — vuelve a stock`,
          p_por: "Sistema (vencimiento automático)",
          p_variante_id_sin_permiso: s.variante_id,
        });
        if (errMov) throw errMov;
      }

      const { error: errUpd } = await supabase
        .from("merch_producto_solicitudes")
        .update({
          estado: "Rechazada",
          nota: "Reserva vencida automáticamente a los 7 días sin retirar.",
          resuelto_por: "Sistema (vencimiento automático)",
          resuelto_en: new Date().toISOString(),
        })
        .in(
          "id",
          items.map((s) => s.id)
        );
      if (errUpd) throw errUpd;

      const primera = items[0];
      if (primera.correo_solicitante) {
        try {
          const total = items.reduce((acc, s) => {
            const producto = s.producto as unknown as { precio: number } | null;
            return acc + (producto?.precio ?? 0) * s.cantidad;
          }, 0);
          await avisarResultadoPedidoMerch({
            correo: primera.correo_solicitante,
            nombre: primera.solicitante,
            items: items.map((s) => {
              const producto = s.producto as unknown as { nombre: string } | null;
              const v = s.variante as unknown as { tipo: string; talla: string; color: string | null } | null;
              return {
                producto: producto?.nombre ?? "Producto",
                cantidad: s.cantidad,
                varianteLabel: v ? `${v.tipo} · ${v.talla}${v.color ? ` · ${v.color}` : ""}` : null,
              };
            }),
            total,
            estado: "Rechazada",
            vencida: true,
          });
        } catch {
          // un fallo de correo no debe bloquear el vencimiento de las demás
        }
      }

      resultado.vencidas += items.length;
      resultado.pedidos++;
    } catch {
      resultado.errores += items.length;
    }
  }

  return Response.json({ ok: true, ...resultado });
}
