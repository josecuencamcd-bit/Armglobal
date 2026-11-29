import { after } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { ok, fail, parseBody } from "@/lib/api-helpers";
import { subirFotoJpeg } from "@/lib/fotos";
import { avisarAdmins, avisarSolicitudRecibidaMerch } from "@/lib/email";
import { contactoMerch } from "@/lib/merch-contacto";
import { CAMPUS } from "@/lib/sesiones";
import { z } from "zod";

const SolicitudPublicaSchema = z.object({
  campus: z.enum(CAMPUS, { error: () => "Campus no válido." }),
  producto_id: z.number().int().positive(),
  // Talla/color elegidos — solo para productos con variantes (Vestuario).
  variante_id: z.number().int().positive().optional(),
  cantidad: z.number().int().min(1).max(50).default(1),
  nombre: z.string().trim().min(1, "Falta tu nombre.").max(120),
  // 29-nov, José: antes era un solo campo "teléfono o correo" — ahora se
  // piden los dos por separado (el correo es obligatorio porque ahí llega
  // la confirmación y el aviso de cuándo retirar; el teléfono queda como
  // contacto alternativo para coordinar).
  telefono: z.string().trim().min(1, "Deja un teléfono de contacto.").max(60),
  correo: z.string().trim().email("Ese correo no parece válido.").max(160),
  metodo_pago: z.enum(["Transferencia", "Presencial"], { error: () => "Elige cómo vas a pagar." }),
  // Mismo patrón que /api/merch/solicitudes: llega como data URL jpeg y se
  // sube server-side al bucket privado "fotos" — quien llena el formulario
  // nunca maneja la URL. Solo tiene sentido si pagó por Transferencia.
  comprobante: z.string().optional(),
  nota: z.string().trim().max(300).optional(),
});

/**
 * Solicitud de compra desde la vitrina pública (/vitrina) — a diferencia de
 * /api/merch/producto-solicitudes (que exige sesión), acá cualquiera sin
 * cuenta en la app puede pedir. Usa el cliente admin para insertar (no hay
 * auth.uid() para que la policy de RLS evalúe) y, apenas queda guardada,
 * avisa por correo a quien lidera Merch (área/sirve "Merch") + Admin app de
 * ese campus — son los únicos que de verdad pueden resolverla (28-nov: ya
 * no Finanzas/Ministro, que quedaron sin acceso a Merch).
 */
export async function POST(req: Request) {
  const parsedBody = await parseBody(req, SolicitudPublicaSchema);
  if ("error" in parsedBody) return parsedBody.error;
  const { comprobante, ...resto } = parsedBody.data;

  const admin = createAdminClient();

  const { data: producto, error: errProd } = await admin
    .from("merch_productos")
    .select("id, nombre, descripcion, precio, stock, activo, campus, variantes:merch_producto_variantes(id, tipo, talla, color, stock)")
    .eq("id", resto.producto_id)
    .maybeSingle();
  if (errProd) return fail(errProd.message, 400);
  if (!producto || !producto.activo || producto.campus !== resto.campus) return fail("Ese producto ya no está disponible.", 404);

  // Si el producto tiene variantes (Vestuario), el stock disponible es el
  // de la talla/color elegida, no el total del producto.
  if (producto.variantes && producto.variantes.length > 0) {
    if (!resto.variante_id) return fail("Elige una talla y color.", 400);
    const v = producto.variantes.find((x) => x.id === resto.variante_id);
    if (!v) return fail("Esa talla/color ya no está disponible.", 404);
    if (resto.cantidad > v.stock) return fail(`Solo quedan ${v.stock} unidades de esa talla/color.`, 409);
  } else if (resto.cantidad > producto.stock) {
    return fail(`Solo quedan ${producto.stock} unidades.`, 409);
  }

  let comprobante_url: string | null = null;
  try {
    if (comprobante) {
      comprobante_url = await subirFotoJpeg(comprobante, "merch-vitrina", `Solicitud - ${resto.campus} - ${Date.now()}.jpg`);
    }
  } catch (e) {
    return fail(e instanceof Error ? e.message : "No se pudo subir el comprobante.", 400);
  }

  const { data, error } = await admin
    .from("merch_producto_solicitudes")
    .insert({
      campus: resto.campus,
      producto_id: resto.producto_id,
      variante_id: resto.variante_id ?? null,
      cantidad: resto.cantidad,
      solicitante: resto.nombre,
      correo_solicitante: resto.correo,
      telefono_solicitante: resto.telefono,
      metodo_pago: resto.metodo_pago,
      comprobante_url,
      nota: resto.nota,
    })
    .select()
    .single();
  if (error) return fail(error.message, 400);

  after(async () => {
    try {
      const { data: destinatarios } = await admin
        .from("perfiles")
        .select("correo, roles, areas, sirve")
        .eq("campus", resto.campus);
      const correos = (destinatarios ?? [])
        .filter((p) => p.areas?.includes("Merch") || p.sirve?.includes("Merch") || p.roles?.includes("Admin app"))
        .map((p) => p.correo)
        .filter((c): c is string => !!c);
      await avisarAdmins({
        destinatarios: correos,
        asunto: `Nueva solicitud de compra: ${producto.nombre}`,
        titulo: "Alguien pidió comprar desde la vitrina de Merch",
        datos: [
          ["Producto", `${producto.nombre} × ${resto.cantidad}`],
          ["Quién pide", resto.nombre],
          ["Teléfono", resto.telefono],
          ["Correo", resto.correo],
          ["Pago", resto.metodo_pago],
          ["Campus", resto.campus],
          ...(resto.nota ? [["Nota", resto.nota] as [string, string]] : []),
        ],
        nota: "Valida el comprobante y resuélvela desde Mi equipo → Merch (Aprobar pago reserva el stock y avisa al comprador; Entregar cierra la venta).",
      });
    } catch {
      // no bloqueamos la solicitud por un fallo de envío
    }
  });

  // Copia de confirmación a quien compró — antes solo se avisaba a Merch y
  // el comprador se quedaba sin nada hasta que alguien resolvía su pedido.
  after(async () => {
    try {
      const contacto = await contactoMerch(admin, resto.campus);
      await avisarSolicitudRecibidaMerch({
        correo: resto.correo,
        nombre: resto.nombre,
        producto: producto.nombre,
        descripcion: producto.descripcion,
        cantidad: resto.cantidad,
        monto: producto.precio * resto.cantidad,
        metodoPago: resto.metodo_pago,
        nota: resto.nota,
        contactoNombre: contacto?.nombre,
        contactoTelefono: contacto?.telefono,
      });
    } catch {
      // no bloqueamos la solicitud por un fallo de envío
    }
  });

  return ok(data, 201);
}
