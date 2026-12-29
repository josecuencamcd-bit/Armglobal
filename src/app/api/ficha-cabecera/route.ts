import { createClient } from "@/lib/supabase/server";
import { ok, fail, fromSupabaseError, parseBody } from "@/lib/api-helpers";
import { identidadActuante } from "@/lib/identidad";
import { CAMPUS, lunesDe, nombreConCargo } from "@/lib/sesiones";
import { fichaTecnicaDeServicio } from "@/lib/ficha-tecnica";
import { z } from "zod";

/** 29-dic, José (voz): el "Horario" de la ficha NO es la hora en que
 * empieza el encuentro — es la hora de LLEGADA de los voluntarios,
 * siempre 2 horas antes, para TODOS los encuentros ("el encuentro es a
 * las 8, pero la ficha dice 6pm, porque es la hora de llegada"; domingo
 * 11am → ficha 9am; domingo 6pm → ficha 4pm — "todos los encuentros
 * tienen 2 horas menos en la ficha"). El nombre del servicio ("Jueves
 * 8pm", "Domingo 11am", "Domingo 6pm") trae la hora del ENCUENTRO; acá
 * se le restan 2 horas para mostrar la hora de llegada. */
function horarioDeServicio(servicio: string): string {
  const m = servicio.match(/(\d{1,2})(am|pm)$/i);
  if (!m) return "";
  let hora24 = parseInt(m[1], 10) % 12;
  if (m[2].toLowerCase() === "pm") hora24 += 12;
  hora24 = (hora24 - 2 + 24) % 24;
  const esPm = hora24 >= 12;
  let hora12 = hora24 % 12;
  if (hora12 === 0) hora12 = 12;
  return `${String(hora12).padStart(2, "0")}:00 ${esPm ? "pm" : "am"}`;
}

/**
 * Cabecera de la ficha completa (todas las áreas): combina tres fuentes.
 * Automático de la DB: administradores de campus (Administración semanal),
 * pastores de campus (por rol), horario (del nombre del servicio).
 * Automático de la planilla técnica (en vivo, ver ficha-tecnica.ts):
 * predicador, siembra, despedida, producción — el equipo técnico la llena
 * y acá se copia sola, sin volver a escribirla.
 * Manual, guardado en `ficha_cabecera`: líder de Voluntariado, Stand AR
 * Merch, Stand APLC (hasta que esos equipos tengan su propia área con
 * ficha, como Voluntariado) — y fallback si la planilla no respondió.
 */
export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const servicio = searchParams.get("servicio");
  const fecha = searchParams.get("fecha");
  if (!servicio) return fail("Falta el servicio.", 400);
  if (!fecha || !/^\d{4}-\d{2}-\d{2}$/.test(fecha)) return fail("Fecha no válida.", 400);
  const campus = CAMPUS.find((c) => c === searchParams.get("campus")) ?? CAMPUS[0];

  const supabase = await createClient();
  const semana = lunesDe(fecha);

  const [{ data: cabecera, error: e1 }, { data: admin, error: e2 }, { data: pastores, error: e3 }, tecnica, { data: respaldo }, { data: predicadoresDb, error: e4 }, { data: perfilesCorreo }] = await Promise.all([
    supabase.from("ficha_cabecera").select("*").eq("servicio", servicio).eq("fecha", fecha).maybeSingle(),
    // 29-dic, José (voz): "los administradores de campo no salen
    // reflejados en la ficha" — el flujo nuevo de chips (ver nota del
    // 28-dic en /api/administracion-semanal) dejó de escribir la columna
    // `nombres`; ahora solo guarda `correos`. Acá se seguía leyendo
    // `nombres` directo, así que toda semana guardada con el flujo nuevo
    // llegaba con nombres=null y cía a el respaldo vacío. Se trae también
    // `correos` para resolver el nombre en el mismo lugar (ver más abajo).
    supabase.from("administracion_semanal").select("nombres, correos").eq("campus", campus).eq("semana", semana).maybeSingle(),
    // 29-dic, José (voz): el orden salía "Mariana Varela y Jesús Camargo"
    // (orden de escaneo de Postgres, sin garantía) y debe ser "Jesús
    // Camargo y Mariana Varela" — se ordena por nombre (igual que ya hace
    // la consulta de predicadores, abajo) para que sea estable.
    supabase
      .from("perfiles")
      .select("nombre, roles, campus")
      .or(`campus.eq.${campus},campus.is.null`)
      .contains("roles", ["Pastor de campus"])
      .order("nombre"),
    fichaTecnicaDeServicio(servicio),
    // Respaldo fijo por campus (José, 15-dic): "los pastores son fijos, los
    // administradores van variando semanalmente, son por turno" — por eso
    // esto NUNCA reemplaza a administracion_semanal/roles si ya trajeron
    // algo; solo rellena cuando esa semana vino vacío, para que el
    // encabezado no salga en blanco.
    supabase.from("ficha_respaldo_campus").select("pastores, administradores").eq("campus", campus as never).maybeSingle(),
    // 15-dic, José (voz): la lista de "Predicador"/"Siembra" debe partir
    // siempre con todos los pastores y ministros (no solo lo que ya se
    // escribió antes) — se combina con las sugerencias históricas en el
    // cliente, que es donde se agregan nombres nuevos que no son pastor/
    // ministro ("deja un espacio para agregar a alguien más").
    supabase
      .from("perfiles")
      .select("nombre, roles, campus")
      .or(`campus.eq.${campus},campus.is.null`)
      .overlaps("roles", ["Pastor principal", "Pastor de campus", "Pastor", "Ministro"])
      .order("nombre"),
    // 29-dic: para resolver `correos` → nombre con cargo, igual que hace
    // /api/administracion-semanal (nombrePorCorreo) — sin esto, una
    // semana guardada solo con correos no tiene cómo mostrar el nombre.
    supabase.from("perfiles").select("correo, nombre, roles, genero"),
  ]);
  if (e1) return fromSupabaseError(e1);
  if (e2) return fromSupabaseError(e2);
  if (e3) return fromSupabaseError(e3);
  if (e4) return fromSupabaseError(e4);

  const pastoresNombres = (pastores ?? []).map((p) => p.nombre);
  const nombrePorCorreo = new Map(
    (perfilesCorreo ?? []).map((p) => [p.correo, nombreConCargo(p.nombre, p.roles as string[] | null, p.genero)])
  );
  const administradoresCampus = admin?.correos?.length
    ? admin.correos.map((c: string) => nombrePorCorreo.get(c) ?? c)
    : admin?.nombres?.length
      ? admin.nombres
      : (respaldo?.administradores ?? []);
  const pastoresCampus = pastoresNombres.length ? pastoresNombres : (respaldo?.pastores ?? []);
  const predicadores = Array.from(new Set((predicadoresDb ?? []).map((p) => p.nombre)));

  return ok({
    cabecera: cabecera ?? null,
    predicadores,
    administradoresCampus,
    pastoresCampus,
    horario: horarioDeServicio(servicio),
    // Si la planilla técnica no respondió (red, hoja sin mapear), cada
    // campo cae a lo guardado manual en ficha_cabecera. 17-dic: "Despedida"
    // en la planilla real NO lleva el nombre de los pastores — lleva el
    // rótulo fijo "Pastores de Campus" (confirmado letra por letra en dos
    // fotos reales). Antes caía al nombre real de los pastores, lo que
    // además podía ser largo y desbordar la celda.
    predicador: tecnica?.predicador || cabecera?.predicador || "",
    siembra: tecnica?.siembra || cabecera?.siembra || "",
    despedida: tecnica?.despedida || "Pastores de Campus",
    productorGeneral: tecnica?.productorGeneral || cabecera?.productor_general || "",
    encargadosTecnicos: tecnica?.encargadosTecnicos || cabecera?.encargados_tecnicos || "",
    productorEncuentro: tecnica?.productorEncuentro || cabecera?.productor_responsable || "",
    deTecnica: !!tecnica,
  });
}

const GuardarSchema = z.object({
  servicio: z.string().min(1),
  fecha: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Fecha no válida."),
  predicador: z.string().trim().max(200).optional(),
  lider_voluntariado: z.string().trim().max(200).optional(),
  productor_general: z.string().trim().max(200).optional(),
  encargados_tecnicos: z.string().trim().max(200).optional(),
  productor_responsable: z.string().trim().max(200).optional(),
  siembra: z.string().trim().max(200).optional(),
  stand_merch: z.string().trim().max(200).optional(),
  stand_aplc: z.string().trim().max(200).optional(),
  case_siembra: z.string().trim().max(200).optional(),
  punto_siembra: z.string().trim().max(200).optional(),
  // 17-dic, José: el recuadro "Stand APLC" de la planilla real tiene 4
  // casillas de nombre (Vol. 1-4), no un solo campo de texto — Case de
  // siembra cubre Vol. 1/2, Punto de siembra cubre Vol. 3/4. Los reemplaza.
  case_siembra_vol1: z.string().trim().max(200).optional(),
  case_siembra_vol2: z.string().trim().max(200).optional(),
  punto_siembra_vol1: z.string().trim().max(200).optional(),
  punto_siembra_vol2: z.string().trim().max(200).optional(),
  // 18-dic: casilla aparte para el nombre de cada "Vol. N" en Stand APLC
  // (distinta de la de Case/Punto de siembra) — ver migración
  // add_ficha_cabecera_aplc_vol_nombres.
  aplc_vol1_nombre: z.string().trim().max(200).optional(),
  aplc_vol2_nombre: z.string().trim().max(200).optional(),
  aplc_vol3_nombre: z.string().trim().max(200).optional(),
  aplc_vol4_nombre: z.string().trim().max(200).optional(),
});

export async function POST(req: Request) {
  const parsedBody = await parseBody(req, GuardarSchema);
  if ("error" in parsedBody) return parsedBody.error;

  const supabase = await createClient();
  const identidad = await identidadActuante(supabase);
  if (!identidad) return fail("No autenticado.", 401);
  // 18-dic, José (voz): los campos de esta cabecera (Predicador, Siembra,
  // Producción, Stands) los llena SOLO él, desde su propio perfil de Admin
  // app — un líder de área (Pastor de campus, Administrador, etc.) ve la
  // ficha completa pero no debe poder guardar acá, aunque `esFin` (reusada
  // de Finanzas/Reporte) lo dejaría pasar. Antes no había ningún filtro.
  if (!identidad.perfil.roles.includes("Admin app")) return fail("Solo el administrador de la app puede editar esta parte de la ficha.", 403);

  const { data: actual } = await supabase
    .from("ficha_cabecera")
    .select("cerrada")
    .eq("servicio", parsedBody.data.servicio)
    .eq("fecha", parsedBody.data.fecha)
    .maybeSingle();
  if (actual?.cerrada) return fail("La ficha de esta semana está cerrada — reábrela primero.", 403);

  const { data, error } = await supabase
    .from("ficha_cabecera")
    .upsert(
      {
        ...parsedBody.data,
        actualizado: new Date().toISOString(),
        por: identidad.perfil.correo,
      },
      { onConflict: "servicio,fecha" }
    )
    .select()
    .single();
  if (error) return fromSupabaseError(error);
  return ok(data, 201);
}
