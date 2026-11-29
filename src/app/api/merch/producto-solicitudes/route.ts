import { after } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { ok, fail, fromSupabaseError, parseBody } from "@/lib/api-helpers";
import { CAMPUS } from "@/lib/sesiones";
import { identidadActuante } from "@/lib/identidad";
import { subirFotoJpeg } from "@/lib/fotos";
import { avisarNuevaSolicitudMerch, avisarSolicitudRecibidaMerch } from "@/lib/email";
import { contactoMerch } from "@/lib/merch-contacto";
import { z } from "zod";

/**
 * Solicitud de compra desde la vitrina del catálogo: cualquier persona del
 * campus puede pedir (RLS merch_producto_solicitudes_insert solo exige
 * mismo campus) — no rebaja stock sola, eso pasa al marcarla "Entregada"
 * (ver [id]/route.ts). solicitante/correo_solicitante siempre se fijan acá
 * desde la identidad real, nunca desde lo que mande el cliente.
 */
export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const campus = CAMPUS.find((c) => c === searchParams.get("campus"));
  // Admite uno o varios estados separados por coma (p.ej. "Pendiente,Reservada"
  // para el panel de Mi equipo → Merch, que ahora muestra ambos).
  const estados = searchParams.get("estado")?.split(",").map((e) => e.trim()).filter(Boolean);
  const propias = searchParams.get("propias") === "1";

  const supabase = await createClient();
  let query = supabase.from("merch_producto_solicitudes").select("*").order("creado_en", { ascending: false });
  if (campus) query = query.eq("campus", campus);
  if (estados?.length) query = query.in("estado", estados);
  if (propias) {
    const identidad = await identidadActuante(supabase);
    if (!identidad) return fail("No autenticado.", 401);
    query = query.eq("correo_solicitante", identidad.perfil.correo);
  }

  const { data, error } = await query;
  if (error) return fromSupabaseError(error);
  return ok(data ?? []);
}

const SolicitudSchema = z.object({
  campus: z.enum(CAMPUS, { error: () => "Campus no válido." }),
  producto_id: z.number().int().positive(),
  cantidad: z.number().int().min(1).max(50).default(1),
  metodo_pago: z.enum(["Transferencia", "Presencial"], { error: () => "Elige cómo vas a pagar." }),
  comprobante: z.string().optional(),
  nota: z.string().trim().max(300).optional(),
});

export async function POST(req: Request) {
  const parsedBody = await parseBody(req, SolicitudSchema);
  if ("error" in parsedBody) return parsedBody.error;

  const supabase = await createClient();
  const identidad = await identidadActuante(supabase);
  if (!identidad) return fail("No autenticado.", 401);

  const { comprobante, ...resto } = parsedBody.data;
  let comprobante_url: string | null = null;
  try {
    if (comprobante) {
      comprobante_url = await subirFotoJpeg(comprobante, "merch-vitrina", `Solicitud - ${resto.campus} - ${Date.now()}.jpg`);
    }
  } catch (e) {
    return fail(e instanceof Error ? e.message : "No se pudo subir el comprobante.", 400);
  }

  const { data, error } = await supabase
    .from("merch_producto_solicitudes")
    .insert({
      ...resto,
      comprobante_url,
      solicitante: identidad.perfil.nombre,
      correo_solicitante: identidad.perfil.correo,
    })
    .select()
    .single();
  if (error) return fromSupabaseError(error);

  // Avisa a quien gestiona Merch en ese campus (lo mismo que ya hace
  // /api/vitrina/solicitudes para la vitrina pública, acá para cuando se
  // pide la compra estando logueado en la app).
  after(async () => {
    try {
      const admin = createAdminClient();
      const [{ data: producto }, { data: destinatarios }] = await Promise.all([
        admin.from("merch_productos").select("nombre, descripcion, precio").eq("id", resto.producto_id).maybeSingle(),
        admin.from("perfiles").select("correo, roles, areas, sirve").eq("campus", resto.campus),
      ]);
      const correos = (destinatarios ?? [])
        .filter((p) => p.areas?.includes("Merch") || p.sirve?.includes("Merch") || p.roles?.includes("Admin app"))
        .map((p) => p.correo)
        .filter((c): c is string => !!c);
      await avisarNuevaSolicitudMerch({
        destinatarios: correos,
        producto: producto?.nombre ?? "Producto",
        cantidad: resto.cantidad,
        solicitante: identidad.perfil.nombre,
        contacto: identidad.perfil.correo,
        metodoPago: resto.metodo_pago,
        campus: resto.campus,
        nota: resto.nota,
      });
      // Copia de confirmación a quien compró — mismo correo que ya recibe
      // quien pide por el link de la vitrina pública (29-nov, José: "cuando
      // la persona reserva a través del link o a través de la app").
      if (producto) {
        const contacto = await contactoMerch(admin, resto.campus);
        await avisarSolicitudRecibidaMerch({
          correo: identidad.perfil.correo,
          nombre: identidad.perfil.nombre,
          producto: producto.nombre,
          descripcion: producto.descripcion,
          cantidad: resto.cantidad,
          monto: producto.precio * resto.cantidad,
          metodoPago: resto.metodo_pago,
          nota: resto.nota,
          contactoNombre: contacto?.nombre,
          contactoTelefono: contacto?.telefono,
        });
      }
    } catch {
      // no bloqueamos la solicitud por un fallo de envío
    }
  });

  return ok(data, 201);
}
