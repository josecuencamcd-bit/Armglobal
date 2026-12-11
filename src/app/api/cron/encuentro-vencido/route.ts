import { createAdminClient } from "@/lib/supabase/admin";
import { encuentrosPendientes, destinatariosChecklist, debeAvisarUnaVez, pausaEncuentrosActiva } from "@/lib/vigilantes";
import { avisarAdmins } from "@/lib/email";

export const dynamic = "force-dynamic";

/**
 * Cron aparte del principal (/api/cron/vigilante) solo para el aviso único
 * de "encuentro sin finalizar", 30 min después de la hora límite de
 * reporte de cada encuentro recurrente (ver vercel.json: un cron por cada
 * Domingo AM/Domingo PM/Jueves PM, a su hora+30min en UTC).
 *
 * José, 11-dic: "solo un recordatorio 30 min después que termina el
 * encuentro, no al otro día". El cron principal en el plan Hobby de
 * Vercel solo corre 1 vez al día (10:00 AM Chile) — muy tarde para esto —
 * así que este endpoint corre por separado, con su propio horario fijo
 * por encuentro. Dentro de las reglas de Hobby (cada cron individual no
 * dispara más de una vez al día) porque cada uno solo cae un día de la
 * semana puntual; eso sí, Hobby no asegura el minuto exacto, solo que cae
 * dentro de esa hora.
 */
export async function GET(req: Request) {
  if (process.env.CRON_SECRET) {
    const auth = req.headers.get("authorization");
    if (auth !== `Bearer ${process.env.CRON_SECRET}`) {
      return new Response("Unauthorized", { status: 401 });
    }
  }

  const supabase = createAdminClient();
  let avisados = 0;

  if (!(await pausaEncuentrosActiva(supabase))) {
    const pendientes = await encuentrosPendientes(supabase, 30);
    for (const e of pendientes) {
      const key = [e.campus, e.encuentro, e.fecha].join("|");
      if (!(await debeAvisarUnaVez(supabase, "encuentros-email", key))) continue;

      const destinatarios = await destinatariosChecklist(supabase, e.campus, e.fecha);
      const cuando = e.hoy ? "hoy" : `del ${e.fecha.split("-").reverse().join("/")}`;
      try {
        await avisarAdmins({
          destinatarios,
          asunto: `Encuentro sin finalizar: ${e.encuentro} · Campus ${e.campus}`,
          titulo: "Hay un encuentro pendiente de finalizar",
          datos: [
            ["Encuentro", `${e.encuentro} (${cuando})`],
            ["Campus", e.campus],
          ],
          nota: "Falta finalizar el Reporte, los Aportes y el Checklist del encuentro en la app.",
        });
        avisados++;
      } catch {
        // un fallo de correo no debe bloquear el resto de los avisos
      }
    }
  }

  return Response.json({ ok: true, avisados });
}
