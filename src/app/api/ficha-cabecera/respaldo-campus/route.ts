import { createClient } from "@/lib/supabase/server";
import { ok, fail, fromSupabaseError, parseBody } from "@/lib/api-helpers";
import { identidadActuante } from "@/lib/identidad";
import { esAppAdmin, esPastorC } from "@/lib/visibilidad-modulos";
import { z } from "zod";

/**
 * 15-dic, José (voz): "los pastores son fijos, los administradores van
 * variando semanalmente, son por turno". Esto NO reemplaza la asignación
 * automática (administracion_semanal por turno, pastores por rol) — es un
 * respaldo fijo por campus que la ficha usa SOLO cuando esa semana la
 * fuente automática viene vacía, para que el encabezado nunca salga en
 * blanco. Pastores casi no cambia; Administradores lo va actualizando él
 * mismo a mano cuando cambia el turno, si quiere que siga sirviendo de
 * respaldo. Solo Pastor de campus/principal o Admin app lo edita.
 */
export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const campus = searchParams.get("campus");
  if (!campus) return fail("Falta el campus.", 400);

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("ficha_respaldo_campus")
    .select("pastores, administradores")
    .eq("campus", campus as never)
    .maybeSingle();
  if (error) return fromSupabaseError(error);
  return ok({ pastores: data?.pastores ?? [], administradores: data?.administradores ?? [] });
}

const GuardarSchema = z.object({
  campus: z.string().min(1),
  pastores: z.array(z.string().trim().min(1).max(120)).max(10),
  administradores: z.array(z.string().trim().min(1).max(120)).max(10),
});

export async function POST(req: Request) {
  const parsed = await parseBody(req, GuardarSchema);
  if ("error" in parsed) return parsed.error;

  const supabase = await createClient();
  const identidad = await identidadActuante(supabase);
  if (!identidad) return fail("No autenticado.", 401);
  if (!esPastorC(identidad.perfil) && !esAppAdmin(identidad.perfil)) {
    return fail("Solo el Administrador de la app o un Pastor de campus puede editar este respaldo.", 403);
  }

  const { campus, pastores, administradores } = parsed.data;
  const { error } = await supabase.from("ficha_respaldo_campus").upsert(
    {
      campus: campus as never,
      pastores,
      administradores,
      actualizado: new Date().toISOString(),
      por: identidad.perfil.correo,
    },
    { onConflict: "campus" }
  );
  if (error) return fromSupabaseError(error);
  return ok({ pastores, administradores });
}
