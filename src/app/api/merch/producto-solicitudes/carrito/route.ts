import { after } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { ok, fail, parseBody } from "@/lib/api-helpers";
import { identidadActuante } from "@/lib/identidad";
import { subirFotoJpeg } from "@/lib/fotos";
import { avisarNuevoPedidoMerch, avisarPedidoRecibidoMerch } from "@/lib/email";
import { contactoMerch } from "@/lib/merch-contacto";
import { CAMPUS } from "@/lib/sesiones";
import { z } from "zod";

/**
 * Mismo carrito que /api/vitrina/solicitudes/carrito pero para alguien
 * logueado en la app (José, 29-nov: "y desde la app que permita hacer lo
 * mismo, de hecho que así sea el flujo"). No pide nombre/correo — ya se
 * sacan de la sesión, igual que /api/merch/producto-solicitudes de un solo
 * producto.
 */
const ItemCarritoSchema = z.object({
  producto_id: z.number().int().positive(),
  variante_id: z.number().int().positive().optional(),
  cantidad: z.number().int().min(1).max(50).default(1),
});

const CarritoSchema = z.object({
  campus: z.enum(CAMPUS, { error: () => "Campus no válido." }),
  items: z.array(ItemCarritoSchema).min(1, "El carrito está vacío.").max(30),
  metodo_pago: z.enum(["Transferencia", "Presencial"], { error: () => "Elige cómo vas a pagar." }),
  comprobante: z.string().optional(),
  nota: z.string().trim().max(300).optional(),
});

export async function POST(req: Request) {
  const parsedBody = await parseBody(req, CarritoSchema);
  if ("error" in parsedBody) return parsedBody.error;
  const { comprobante, items, ...resto } = parsedBody.data;

  const supabase = await createClient();
  const identidad = await identidadActuante(supabase);
  if (!identidad) return fail("No autenticado.", 401);

  const productoIds = [...new Set(items.map((it) => it.producto_id))];
  const { data: productos, error: errProd } = await supabase
    .from("merch_productos")
    .select("id, nombre, descripcion, precio, stock, activo, campus, variantes:merch_producto_variantes(id, tipo, talla, color, stock)")
    .in("id", productoIds);
  if (errProd) return fail(errProd.message, 400);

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
  const { data, error } = await supabase
    .from("merch_producto_solicitudes")
    .insert(
      itemsValidados.map(({ item }) => ({
        campus: resto.campus,
        producto_id: item.producto_id,
        variante_id: item.variante_id ?? null,
        cantidad: item.cantidad,
        metodo_pago: resto.metodo_pago,
        comprobante_url,
        nota: resto.nota,
        pedido_id,
        solicitante: identidad.perfil.nombre,
        correo_solicitante: identidad.perfil.correo,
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
      const admin = createAdminClient();
      const { data: destinatarios } = await admin
        .from("perfiles")
        .select("correo, roles, areas, sirve")
        .eq("campus", resto.campus);
      const correos = (destinatarios ?? [])
        .filter((p) => p.areas?.includes("Merch") || p.sirve?.includes("Merch") || p.roles?.includes("Admin app"))
        .map((p) => p.correo)
        .filter((c): c is string => !!c);
      await avisarNuevoPedidoMerch({
        destinatarios: correos,
        items: itemsCorreo,
        total,
        solicitante: identidad.perfil.nombre,
        contacto: identidad.perfil.correo,
        metodoPago: resto.metodo_pago,
        campus: resto.campus,
        nota: resto.nota,
      });
      const contacto = await contactoMerch(admin, resto.campus);
      await avisarPedidoRecibidoMerch({
        correo: identidad.perfil.correo,
        nombre: identidad.perfil.nombre,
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
