import { after } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { ok, fail, fromSupabaseError, parseBody } from "@/lib/api-helpers";
import { CAMPUS, AREAS, CATEG_GASTO } from "@/lib/sesiones";
import { subirFotoJpeg } from "@/lib/fotos";
import { identidadActuante } from "@/lib/identidad";
import { avisarAdmins } from "@/lib/email";
import { z } from "zod";

/**
 * "Gasto voluntario": igual que /api/fondos/aporte-voluntario pero para
 * GASTOS — José (28-dic, voz): quien sirve en un equipo sin ser "Líder
 * responsable" (p. ej. Magaly en Voluntariado) a veces compra algo para el
 * equipo con el fondo (café, azúcar, etc.) y necesita poder cargar ESE
 * gasto desde su propio perfil, sin tener acceso al panel completo de
 * Fondos (eso sigue siendo solo del líder/pastor/finanzas — ver RLS
 * fondos_equipo_insert). Todo el trabajo (chequeo de permiso + mes cerrado
 * + insert) lo hace fondos_equipo_registrar_gasto_voluntario() en la base
 * — acá solo se sube la foto (si viene) antes de llamarla. Avisa por
 * correo a la líder del equipo, sin aprobación: queda registrado al tiro.
 */
const Schema = z.object({
  campus: z.enum(CAMPUS, { error: () => "Campus no válido." }),
  area: z.enum(AREAS, { error: () => "Área no válida." }),
  monto: z
    .number()
    .refine((n) => Number.isFinite(n) && Math.floor(n) > 0, { message: "Monto no válido." })
    .transform((n) => Math.floor(n)),
  comercio: z.string().trim().min(2, "Escribe el comercio o lugar de la compra.").max(80),
  boleta: z.string().trim().min(1, "Escribe el número de boleta (o S/B si no tiene).").max(30),
  categoria: z.enum(CATEG_GASTO, { error: () => "Elige la categoría del gasto." }),
  descripcion: z.string().trim().min(5, "Cuenta en qué se gastó.").max(200),
  foto: z.string().optional(),
});

export async function POST(req: Request) {
  const parsedBody = await parseBody(req, Schema);
  if ("error" in parsedBody) return parsedBody.error;

  const supabase = await createClient();
  const identidad = await identidadActuante(supabase);
  if (!identidad) return fail("No autenticado.", 401);
  const perfil = identidad.perfil;

  const { campus, area, monto, comercio, boleta, categoria, descripcion, foto } = parsedBody.data;

  let foto_url: string | null = null;
  try {
    if (foto) {
      foto_url = await subirFotoJpeg(foto, "fondos", `Gasto voluntario ${area} - ${campus} - ${Date.now()}.jpg`);
    }
  } catch (e) {
    return fromSupabaseError(e as { message: string; code?: string });
  }

  const { data, error } = await supabase.rpc("fondos_equipo_registrar_gasto_voluntario", {
    p_campus: campus,
    p_area: area,
    p_fecha: new Date().toISOString().slice(0, 10),
    p_monto: monto,
    p_comercio: comercio,
    p_boleta: boleta,
    p_categoria: categoria,
    p_descripcion: descripcion,
    p_foto_url: foto_url as unknown as string,
    p_por: perfil.correo,
  });
  if (error) return fromSupabaseError(error);

  after(async () => {
    try {
      const admin = createAdminClient();
      const { data: lideres } = await admin
        .from("perfiles")
        .select("correo")
        .eq("campus", campus)
        .contains("roles", ["Líder"])
        .contains("areas", [area]);
      const destinatarios = (lideres ?? []).map((l) => l.correo).filter((c): c is string => !!c);
      if (destinatarios.length === 0) return;
      await avisarAdmins({
        destinatarios,
        asunto: `Gasto del fondo de ${area}: ${perfil.nombre}`,
        titulo: "Nuevo gasto de tu equipo",
        datos: [
          ["Quién", perfil.nombre],
          ["Equipo", area],
          ["Monto", `$${monto.toLocaleString("es-CL")}`],
          ["Comercio", comercio],
          ["Boleta", boleta],
          ["Categoría", categoria],
          ["Detalle", descripcion],
        ],
        nota: "Queda registrado en el fondo de tu equipo — revísalo en Fondos.",
      });
    } catch (eCorreo) {
      console.error("[fondos/gasto-voluntario] error enviando aviso:", eCorreo);
    }
  });

  return ok(data, 201);
}
