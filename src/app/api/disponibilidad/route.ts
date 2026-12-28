import { z } from "zod";
import { createAdminClient } from "@/lib/supabase/admin";
import { fail, fromSupabaseError, ok, parseBody } from "@/lib/api-helpers";
import {
  AREAS_DISPONIBILIDAD,
  CAMPUS_DISPONIBILIDAD,
  MENSAJE_ENCUESTA_CERRADA,
  SIN_DISPONIBILIDAD,
  encuentrosSemana,
  encuestaAbierta,
  semanaDe,
} from "@/lib/disponibilidad";
import { enviarConfirmacionDisponibilidad } from "@/lib/email";

const DisponibilidadSchema = z.object({
  campus: z.enum(CAMPUS_DISPONIBILIDAD, { error: () => "Campus no válido." }),
  area: z.enum(AREAS_DISPONIBILIDAD, { error: () => "Equipo no válido." }),
  integranteId: z.number().int().positive(),
  nombre: z.string().trim().min(1).max(120),
  encuentros: z.array(z.string()).max(10),
});

/**
 * POST público (sin sesión): registra/actualiza la disponibilidad de la
 * semana. Mismo patrón que /api/solicitudes-acceso — usa el cliente admin
 * porque quien responde no tiene cuenta en la app.
 *
 * `encuentros` trae las claves reales de ENCUENTROS (ej. "Jueves PM") o,
 * si la persona marcó que no tiene disponibilidad, un único elemento
 * SIN_DISPONIBILIDAD — nunca combinado con encuentros reales (ver
 * encuentrosSemana/SIN_DISPONIBILIDAD en src/lib/disponibilidad.ts).
 *
 * Upsert por (integrante_id, area, semana): si la persona ya respondió por
 * ese equipo esta semana y vuelve a enviar (cambio de último momento), se
 * reemplaza esa respuesta puntual — pero si sirve en dos equipos (Camino 2)
 * y responde por cada uno, queda una fila por equipo, sin que una pise a
 * la otra.
 */
export async function POST(req: Request) {
  if (!encuestaAbierta()) return fail(MENSAJE_ENCUESTA_CERRADA, 403);

  const parsed = await parseBody(req, DisponibilidadSchema);
  if ("error" in parsed) return parsed.error;
  const { campus, area, integranteId, encuentros } = parsed.data;

  const clavesValidas = new Set(encuentrosSemana(campus).map((e) => e.clave));
  const limpio = encuentros.includes(SIN_DISPONIBILIDAD)
    ? [SIN_DISPONIBILIDAD]
    : encuentros.filter((e) => clavesValidas.has(e));
  if (limpio.length === 0) return fail("Marca al menos una opción.");

  const admin = createAdminClient();

  // Confirma que el integrante es real y que ese equipo es el suyo —
  // principal (integrantes.area) o adicional (integrante_equipos_extra) —
  // nunca confiamos en lo que venga del navegador para estos tres campos.
  const { data: integrante, error: errInt } = await admin
    .from("integrantes")
    .select("id, nombre, correo")
    .eq("id", integranteId)
    .eq("campus", campus)
    .neq("estado", "Baja")
    .maybeSingle();
  if (errInt) return fromSupabaseError(errInt);
  if (!integrante) return fail("No encontramos a esa persona.");

  const { data: integranteArea } = await admin
    .from("integrantes")
    .select("id")
    .eq("id", integranteId)
    .eq("area", area)
    .maybeSingle();
  let perteneceAlEquipo = Boolean(integranteArea);
  if (!perteneceAlEquipo) {
    const { data: extra } = await admin
      .from("integrante_equipos_extra")
      .select("id")
      .eq("integrante_id", integranteId)
      .eq("area", area)
      .maybeSingle();
    perteneceAlEquipo = Boolean(extra);
  }
  if (!perteneceAlEquipo) return fail("No encontramos a esa persona en ese equipo.");

  const semana = semanaDe(campus);
  const { error } = await admin.from("disponibilidad").upsert(
    {
      campus,
      area,
      integrante_id: integrante.id,
      nombre: integrante.nombre,
      semana,
      encuentros: limpio,
    },
    { onConflict: "integrante_id,area,semana" }
  );
  if (error) return fromSupabaseError(error);

  // Correo de confirmación (pedido de voz de José, 28-dic) — no bloquea la
  // respuesta si falla (ej. sin correo registrado, o Gmail caído): quien
  // respondió ya vio "¡Gracias!" en pantalla de todos modos.
  if (integrante.correo) {
    const fechasElegidas = encuentrosSemana(campus)
      .filter((e) => limpio.includes(e.clave))
      .map((e) => e.etiqueta);
    enviarConfirmacionDisponibilidad({
      correo: integrante.correo,
      nombre: integrante.nombre,
      fechas: fechasElegidas,
    }).catch((e) => console.error("[disponibilidad] error enviando correo de confirmación:", e));
  }

  return ok({ guardado: true, nombre: integrante.nombre }, 201);
}
