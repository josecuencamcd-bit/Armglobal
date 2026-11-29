import { after } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { ok, fail, parseBody } from "@/lib/api-helpers";
import { subirFotoJpeg } from "@/lib/fotos";
import { avisarAdmins, avisarPedidoRecibidoMerch } from "@/lib/email";
import { contactoMerch } from "@/lib/merch-contacto";
import { CAMPUS } from "@/lib/sesiones";
import { z } from "zod";

/**
 * Carrito de la vitrina pública: la persona elige varios productos (cada
 * uno con su talla/color y cantidad) y llena sus datos UNA sola vez al
 * final, en vez de repetirlos producto por producto (José, 29-nov: "la
 * persona selecciona y luego en el carrito llega el momento de pago hay
 * llena todos los datos, asi evitamos que cada vez que seleccione un
 * producto tenga que llenar sus datos"). Cada producto sigue quedando como
 * su propia fila en merch_producto_solicitudes (así Mi equipo → Merch los
 * resuelve uno por uno, igual que siempre) pero comparten un mismo
 * pedido_id para que se vea que vinieron del mismo pedido, y se manda un
 * solo correo con el detalle completo en vez de uno por producto.
 */
const ItemCarritoSchema = z.object({
  producto_id: z.number().int().positive(),
  variante_id: z.number().int().positive().optional(),
  cantidad: z.number().int().min(1).max(50).default(1),
});

const CarritoSchema = z.object({
  campus: z.enum(CAMPUS, { error: () => "Campus no válido." }),
  items: z.array(ItemCarritoSchema).min(1, "El carrito está vacío.").max(30),
  nombre: z.string().trim().min(1, "Falta tu nombre.").max(120),
  telefono: z.string().trim().min(1, "Deja un teléfono de contacto.").max(60),
  correo: z.string().trim().email("Ese correo no parece válido.").max(160),
  metodo_pago: z.enum(["Transferencia", "Presencial"], { error: () => "Elige cómo vas a pagar." }),
  comprobante: z.string().optional(),
  nota: z.string().trim().max(300).optional(),
});

export async function POST(req: Request) {
  const parsedBody = await parseBody(req, CarritoSchema);
  if ("error" in parsedBody) return parsedBody.error;
  const { comprobante, items, ...resto } = parsedBody.data;

  const admin = createAdminClient();

  const productoIds = [...new Set(items.map((it) => it.producto_id))];
  const { data: productos, error: errProd } = await admin
    .from("merch_productos")
    .select("id, nombre, descripcion, precio, stock, activo, campus, variantes:merch_producto_variantes(id, tipo, talla, color, stock)")
    .in("id", productoIds);
  if (errProd) return fail(errProd.message, 400);

  // Valida TODO el carrito antes de insertar nada — si un ítem falla, no
  // queda ninguno a medias para que la persona lo corrija y reintente.
  const itemsValidados: { item: typeof items[number]; producto: NonNullable<typeof productos>[number]; varianteLabel: string | null }[] = [];
  for (const item of items) {
    const producto = productos?.find((p) => p.id === item.producto_id);
    if (!producto || !producto.activo || producto.campus !== resto.campus) {
      return fail(`"${producto?.nombre ?? "Un producto"}" ya no está disponible.`, 404);
    }
    let varianteLabel: string | null = null;
    if (producto.variantes && producto.variantes.length > 0) {
      if (!item.variante_id) return fail(`Elige talla y color para "${producto.nombre}".`, 400);
      const v = producto.variantes.find((x) => x.id === item.variante_id);
      if (!v) return fail(`Esa talla/color de "${producto.nombre}" ya no está disponible.`, 404);
      if (item.cantidad > v.stock) return fail(`"${producto.nombre}": solo quedan ${v.stock} unidades de esa talla/color.`, 409);
      varianteLabel = `${v.tipo} · ${v.talla}${v.color ? ` · ${v.color}` : ""}`;
    } else if (item.cantidad > producto.stock) {
      return fail(`"${producto.nombre}": solo quedan ${producto.stock} unidades.`, 409);
    }
    itemsValidados.push({ item, producto, varianteLabel });
  }

  let comprobante_url: string | null = null;
  try {
    if (comprobante) {
      comprobante_url = await subirFotoJpeg(comprobante, "merch-vitrina", `Pedido - ${resto.campus} - ${Date.now()}.jpg`);
    }
  } catch (e) {
    return fail(e instanceof Error ? e.message : "No se pudo subir el comprobante.", 400);
  }

  const pedido_id = crypto.randomUUID();
  const { data, error } = await admin
    .from("merch_producto_solicitudes")
    .insert(
      itemsValidados.map(({ item }) => ({
        campus: resto.campus,
        producto_id: item.producto_id,
        variante_id: item.variante_id ?? null,
        cantidad: item.cantidad,
        solicitante: resto.nombre,
        correo_solicitante: resto.correo,
        telefono_solicitante: resto.telefono,
        metodo_pago: resto.metodo_pago,
        comprobante_url,
        nota: resto.nota,
        pedido_id,
      }))
    )
    .select();
  if (error) return fail(error.message, 400);

  const total = itemsValidados.reduce((acc, { item, producto }) => acc + producto.precio * item.cantidad, 0);
  const itemsCorreo = itemsValidados.map(({ item, producto, varianteLabel }) => ({
    producto: producto.nombre,
    cantidad: item.cantidad,
    varianteLabel,
  }));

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
        asunto: `Nuevo pedido (${itemsCorreo.length} productos): ${resto.nombre}`,
        titulo: "Alguien pidió comprar varios productos desde la vitrina de Merch",
        datos: [
          ...itemsCorreo.map((it): [string, string] => [
            it.varianteLabel ? `${it.producto} (${it.varianteLabel})` : it.producto,
            `× ${it.cantidad}`,
          ]),
          ["Total", total.toLocaleString("es-CL", { style: "currency", currency: "CLP", maximumFractionDigits: 0 })],
          ["Quién pide", resto.nombre],
          ["Teléfono", resto.telefono],
          ["Correo", resto.correo],
          ["Pago", resto.metodo_pago],
          ["Campus", resto.campus],
          ...(resto.nota ? [["Nota", resto.nota] as [string, string]] : []),
        ],
        nota: "Cada producto queda como una solicitud propia — resuélvelas desde Mi equipo → Merch (Aprobar pago reserva el stock y avisa al comprador; Entregar cierra la venta).",
      });
    } catch {
      // no bloqueamos el pedido por un fallo de envío
    }
  });

  after(async () => {
    try {
      const contacto = await contactoMerch(admin, resto.campus);
      await avisarPedidoRecibidoMerch({
        correo: resto.correo,
        nombre: resto.nombre,
        items: itemsCorreo,
        total,
        metodoPago: resto.metodo_pago,
        nota: resto.nota,
        contactoNombre: contacto?.nombre,
        contactoTelefono: contacto?.telefono,
      });
    } catch {
      // no bloqueamos el pedido por un fallo de envío
    }
  });

  return ok(data, 201);
}
