import { createClient } from "@/lib/supabase/server";
import { ok, fail, fromSupabaseError } from "@/lib/api-helpers";

/**
 * 15-dic, José (voz): los campos manuales del pie de la ficha (Predicador,
 * Siembra, Stand AR Merch, Stand APLC) no deben ser texto libre a cada rato
 * — quiere un desplegable que "se vaya guardando sola" a medida que él
 * escribe nombres nuevos. No hace falta tabla nueva para eso: cada guardado
 * de ficha_cabecera ya queda como fila histórica, así que acá simplemente
 * leemos los valores distintos que ya se usaron antes en esa columna y los
 * devolvemos como sugerencias — la lista crece sola con el uso real, sin
 * mantenimiento aparte.
 */
const COLUMNAS_VALIDAS = [
  "predicador",
  "lider_voluntariado",
  "productor_general",
  "encargados_tecnicos",
  "productor_responsable",
  "siembra",
  "stand_merch",
  "stand_aplc",
  "case_siembra_vol1",
  "case_siembra_vol2",
  "punto_siembra_vol1",
  "punto_siembra_vol2",
  "aplc_vol1_nombre",
  "aplc_vol2_nombre",
  "aplc_vol3_nombre",
  "aplc_vol4_nombre",
] as const;
type Columna = (typeof COLUMNAS_VALIDAS)[number];

export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const campo = searchParams.get("campo") as Columna | null;
  if (!campo || !COLUMNAS_VALIDAS.includes(campo)) return fail("Campo no válido.", 400);

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("ficha_cabecera")
    .select(campo)
    .not(campo, "is", null)
    .neq(campo, "")
    .order("actualizado", { ascending: false })
    .limit(200);
  if (error) return fromSupabaseError(error);

  const vistos = new Set<string>();
  const sugerencias: string[] = [];
  for (const fila of (data ?? []) as Record<string, string | null>[]) {
    const valor = fila[campo]?.trim();
    if (valor && !vistos.has(valor.toLowerCase())) {
      vistos.add(valor.toLowerCase());
      sugerencias.push(valor);
    }
  }
  return ok(sugerencias.slice(0, 30));
}
