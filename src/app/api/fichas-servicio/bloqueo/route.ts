import { createClient } from "@/lib/supabase/server";
import { ok, fail, fromSupabaseError, parseBody } from "@/lib/api-helpers";
import { identidadActuante } from "@/lib/identidad";
import { esAppAdmin, esPastorC } from "@/lib/visibilidad-modulos";
import { z } from "zod";

/**
 * 15-dic, José (voz): botón para que el Administrador de la app (o Pastor de
 * campus) bloquee puntualmente, por equipo, que el líder de esa área arme
 * su propia ficha de servicio — ej. Sala de Bebés, que José arma él mismo
 * con gente de Voluntariado mientras no tenga liderazgo propio. Por defecto
 * nadie está bloqueado (fila ausente = bloqueada:false).
 */
export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const campus = searchParams.get("campus");
  const area = searchParams.get("area");
  if (!campus || !area) return fail("Falta campus o área.", 400);

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("fichas_bloqueo_area")
    .select("bloqueada")
    .eq("campus", campus)
    .eq("area", area as never)
    .maybeSingle();
  if (error) return fromSupabaseError(error);
  return ok({ bloqueada: data?.bloqueada ?? false });
}

const GuardarSchema = z.object({
  campus: z.string().min(1),
  area: z.string().min(1),
  bloqueada: z.boolean(),
});

export async function POST(req: Request) {
  const parsed = await parseBody(req, GuardarSchema);
  if ("error" in parsed) return parsed.error;

  const supabase = await createClient();
  const identidad = await identidadActuante(supabase);
  if (!identidad) return fail("No autenticado.", 401);
  if (!esPastorC(identidad.perfil) && !esAppAdmin(identidad.perfil)) {
    return fail("Solo el Administrador de la app o un Pastor de campus puede bloquear la ficha de un equipo.", 403);
  }

  const { campus, area, bloqueada } = parsed.data;
  const { error } = await supabase.from("fichas_bloqueo_area").upsert(
    {
      campus,
      area: area as never,
      bloqueada,
      actualizado: new Date().toISOString(),
      por: identidad.perfil.correo,
    },
    { onConflict: "campus,area" }
  );
  if (error) return fromSupabaseError(error);
  return ok({ bloqueada });
}
