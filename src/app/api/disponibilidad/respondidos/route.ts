import { createAdminClient } from "@/lib/supabase/admin";
import { fail, fromSupabaseError, ok } from "@/lib/api-helpers";
import { AREAS_DISPONIBILIDAD, CAMPUS_DISPONIBILIDAD, encuentrosSemana, semanaDe } from "@/lib/disponibilidad";

/**
 * GET público (sin sesión): quiénes ya respondieron la encuesta de
 * disponibilidad esta semana, para ese campus y ESE equipo — agrupado por
 * encuentro (Jueves/Domingo AM/Domingo PM) con su cantidad y los nombres
 * debajo. Pedido de voz de José Miguel: que al abrirse la encuesta (después
 * de elegir equipo y nombre) se vea de una vez, por cada encuentro, cuántos
 * y quiénes ya están postulados — igual al ejemplo que dio: "Jueves 31/12 7
 * voluntarios" y debajo los nombres.
 *
 * 29-dic, José (voz): probando la encuesta de Técnica vio ahí postulantes
 * de otras áreas — la lista original mezclaba todos los equipos. Se agregó
 * `area` como filtro obligatorio para que cada equipo solo vea a los suyos.
 *
 * Una persona puede aparecer en más de un grupo si marcó varios encuentros
 * (no son excluyentes). No incluye a quienes marcaron "Sin Disponibilidad"
 * — ese grupo no tiene fecha de servicio que mostrar acá.
 *
 * Mismo patrón que /api/disponibilidad (POST): cliente admin porque quien
 * responde la encuesta pública no tiene sesión.
 */
export async function GET(req: Request) {
  const params = new URL(req.url).searchParams;
  const campus = params.get("campus");
  const area = params.get("area");
  if (!campus || !CAMPUS_DISPONIBILIDAD.includes(campus as (typeof CAMPUS_DISPONIBILIDAD)[number])) {
    return fail("Campus no válido.");
  }
  if (!area || !AREAS_DISPONIBILIDAD.includes(area as (typeof AREAS_DISPONIBILIDAD)[number])) {
    return fail("Equipo no válido.");
  }
  const campusTyped = campus as (typeof CAMPUS_DISPONIBILIDAD)[number];
  const areaTyped = area as (typeof AREAS_DISPONIBILIDAD)[number];
  const semana = semanaDe(campusTyped);
  const encuentros = encuentrosSemana(campusTyped);

  const admin = createAdminClient();
  const { data, error } = await admin
    .from("disponibilidad")
    .select("integrante_id, nombre, encuentros")
    .eq("campus", campusTyped)
    .eq("area", areaTyped)
    .eq("semana", semana);
  if (error) return fromSupabaseError(error);

  const filas = data ?? [];
  const porEncuentro = encuentros.map((e) => {
    const vistos = new Set<number>();
    const nombres: string[] = [];
    for (const fila of filas) {
      if (!fila.encuentros.includes(e.clave)) continue;
      if (vistos.has(fila.integrante_id)) continue;
      vistos.add(fila.integrante_id);
      nombres.push(fila.nombre);
    }
    nombres.sort((a, b) => a.localeCompare(b, "es"));
    return { clave: e.clave, fecha: e.fecha, etiqueta: e.etiqueta, nombres };
  });

  return ok({ semana, porEncuentro });
}
