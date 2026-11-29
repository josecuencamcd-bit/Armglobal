import type { SupabaseClient } from "@supabase/supabase-js";

/**
 * Contacto de WhatsApp de quien lidera Merch en un campus (p.ej. Jennifer) —
 * para incluirlo YA en el correo de confirmación que recibe el comprador al
 * pedir, sin esperar a que alguien resuelva la solicitud (29-nov, José: "el
 * número de WhatsApp de Jennifer está en la aplicación, por lo cual puedes
 * extraer esa información"). Prioridad: Líder responsable de Merch > quien
 * sirve/lidera Merch > Admin app — el mismo criterio que ya se usa para
 * decidir quién recibe el aviso de una solicitud nueva.
 */
export async function contactoMerch(
  admin: SupabaseClient,
  campus: string
): Promise<{ nombre: string; telefono: string | null } | null> {
  const { data } = await admin
    .from("perfiles")
    .select("nombre, telefono, roles, areas, sirve")
    .eq("campus", campus);
  const perfiles = data ?? [];
  const esMerch = (p: (typeof perfiles)[number]) => p.areas?.includes("Merch") || p.sirve?.includes("Merch");
  const elegido =
    perfiles.find((p) => esMerch(p) && p.roles?.includes("Líder responsable")) ??
    perfiles.find(esMerch) ??
    perfiles.find((p) => p.roles?.includes("Admin app"));
  return elegido ? { nombre: elegido.nombre, telefono: elegido.telefono ?? null } : null;
}
