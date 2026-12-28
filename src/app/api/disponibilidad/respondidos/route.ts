import { createAdminClient } from "@/lib/supabase/admin";
import { fail, fromSupabaseError, ok } from "@/lib/api-helpers";
import { CAMPUS_DISPONIBILIDAD, semanaDe } from "@/lib/disponibilidad";

/**
 * GET público (sin sesión): nombres de quienes ya respondieron la encuesta
 * de disponibilidad esta semana, para ese campus — de cualquier equipo y
 * sin importar qué encuentro(s) marcaron (los tres encuentros juntos).
 * Pedido de voz de José Miguel: que al abrirse la encuesta (después de
 * elegir equipo y nombre) se vea de una vez quiénes ya contestaron.
 *
 * Mismo patrón que /api/disponibilidad (POST): cliente admin porque quien
 * responde la encuesta pública no tiene sesión.
 */
export async function GET(req: Request) {
  const campus = new URL(req.url).searchParams.get("campus");
  if (!campus || !CAMPUS_DISPONIBILIDAD.includes(campus as (typeof CAMPUS_DISPONIBILIDAD)[number])) {
    return fail("Campus no válido.");
  }
  const campusTyped = campus as (typeof CAMPUS_DISPONIBILIDAD)[number];
  const semana = semanaDe(campusTyped);

  const admin = createAdminClient();
  const { data, error } = await admin
    .from("disponibilidad")
    .select("integrante_id, nombre")
    .eq("campus", campusTyped)
    .eq("semana", semana);
  if (error) return fromSupabaseError(error);

  const vistos = new Set<number>();
  const nombres: string[] = [];
  for (const fila of data ?? []) {
    if (vistos.has(fila.integrante_id)) continue;
    vistos.add(fila.integrante_id);
    nombres.push(fila.nombre);
  }
  nombres.sort((a, b) => a.localeCompare(b, "es"));

  return ok({ semana, nombres, total: nombres.length });
}
