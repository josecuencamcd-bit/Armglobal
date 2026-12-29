import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { ok, fail, fromSupabaseError, parseBody } from "@/lib/api-helpers";
import { identidadActuante } from "@/lib/identidad";
import { ENCUENTRO_DE_SERVICIO } from "@/lib/disponibilidad";
import { enviarFichaPublicada } from "@/lib/email";
import { z } from "zod";

/**
 * Cierra o reabre la ficha de un servicio+fecha. Cerrada, nadie puede
 * seguir agregando/editando puestos en ninguna área (ver el chequeo en
 * /api/fichas-servicio) hasta que se reabra — pedido explícito de José
 * Miguel: él es el único que cierra y comparte la ficha final.
 *
 * 29-dic, José (voz): "el botón de confirmar la ficha no lo debe tener
 * más nadie sino yo nada más" — antes bastaba esFin() (Pastor/Ministro/
 * Administrador, cualquiera de esos roles). Ahora exige el permiso
 * puntual puede_publicar_fichas (perfiles), igual que puede_cargar_gastos:
 * por persona, no por rol — hoy solo José lo tiene.
 */
const Schema = z.object({
  servicio: z.string().trim().min(1),
  fecha: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Fecha no válida."),
  cerrada: z.boolean(),
});

export async function POST(req: Request) {
  const parsedBody = await parseBody(req, Schema);
  if ("error" in parsedBody) return parsedBody.error;
  const { servicio, fecha, cerrada } = parsedBody.data;

  const supabase = await createClient();
  const identidad = await identidadActuante(supabase);
  if (!identidad) return fail("No autenticado.", 401);
  if (!identidad.perfil.puede_publicar_fichas) return fail("No tienes permiso para cerrar o reabrir la ficha.", 403);

  const { data, error } = await supabase
    .from("ficha_cabecera")
    .upsert(
      {
        servicio,
        fecha,
        cerrada,
        cerrada_por: cerrada ? identidad.perfil.correo : null,
        cerrada_en: cerrada ? new Date().toISOString() : null,
        actualizado: new Date().toISOString(),
        por: identidad.perfil.correo,
      },
      { onConflict: "servicio,fecha" }
    )
    .select()
    .single();
  if (error) return fromSupabaseError(error);

  // José, 28-dic (voz): al publicar (cerrar) la ficha, avisar por correo a
  // cada persona con un puesto asignado — no bloquea la respuesta si algo
  // falla (nombre sin correo registrado, Gmail caído, etc.).
  if (cerrada) {
    notificarFichaPublicada(servicio, fecha).catch((e) =>
      console.error("[ficha-cabecera/cerrar] error notificando ficha publicada:", e)
    );
  }

  return ok(data);
}

async function notificarFichaPublicada(servicio: string, fecha: string) {
  const encuentro = ENCUENTRO_DE_SERVICIO[servicio];
  const admin = createAdminClient();
  const { data: puestos } = await admin
    .from("fichas_servicio")
    .select("area, puesto, nombre")
    .eq("servicio", servicio)
    .eq("fecha", fecha)
    .not("nombre", "is", null);
  if (!puestos?.length) return;

  // Una fila por persona (si sirve en dos puestos el mismo día, un solo
  // correo con el primer puesto/área encontrado) — dedupe por nombre.
  const porNombre = new Map<string, string>();
  for (const p of puestos) {
    const nombre = p.nombre?.trim();
    if (nombre && !porNombre.has(nombre.toLowerCase())) porNombre.set(nombre.toLowerCase(), nombre);
  }

  for (const nombre of porNombre.values()) {
    // José, 29-dic (voz): el correo debe decir el área donde sirve —
    // Kids/Tweens no tienen puesto, así que "puesto" solo no alcanzaba.
    const fila = puestos.find((p) => p.nombre?.trim().toLowerCase() === nombre.toLowerCase());
    const area = fila?.area ?? null;
    const puesto = fila?.puesto ?? null;
    // El nombre puede venir de integrantes (voluntario de equipo) o de
    // perfiles (líder/admin con cuenta) — se busca en los dos, sin
    // distinguir mayúsculas/acentos de más o de menos en el tipeo.
    const [{ data: integrante }, { data: perfil }] = await Promise.all([
      admin.from("integrantes").select("correo").ilike("nombre", nombre).not("correo", "is", null).limit(1).maybeSingle(),
      admin.from("perfiles").select("correo").ilike("nombre", nombre).limit(1).maybeSingle(),
    ]);
    const correo = perfil?.correo ?? integrante?.correo;
    if (!correo) continue;
    await enviarFichaPublicada({ correo, nombre, encuentro: encuentro ?? servicio, fecha, area, puesto }).catch((e) =>
      console.error(`[ficha-cabecera/cerrar] error enviando correo a ${nombre}:`, e)
    );
  }
}
