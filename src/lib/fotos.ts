import { createAdminClient } from "@/lib/supabase/admin";

/**
 * Reemplaza carpetaFotos_/guardarFotoFin_/api_getFoto de Code.gs (que subían
 * a una carpeta de Drive y devolvían el blob en base64 solo si el usuario
 * tenía permiso sobre el registro). Acá usamos un bucket PRIVADO de Supabase
 * Storage ("fotos", sin policies para anon/authenticated) — toda subida,
 * borrado y lectura pasa por el cliente admin (service_role) desde las
 * rutas, que son las que ya verifican permisos (vía RLS en la fila dueña de
 * la foto). Nunca se expone una URL pública directa.
 */
const BUCKET = "fotos";
const JPEG_RE = /^data:image\/jpeg;base64,([A-Za-z0-9+/=]+)$/;

/** Sube una foto jpeg en base64 (mismo formato/límite que guardarFotoFin_ y
 * api_subirFoto: 8MB de base64). Devuelve el path dentro del bucket. */
export async function subirFotoJpeg(dataUrl: string, carpeta: string, nombre: string, maxBase64 = 8_000_000) {
  const m = JPEG_RE.exec(String(dataUrl || ""));
  if (!m) throw new Error("La foto no es válida.");
  if (m[1].length > maxBase64) throw new Error("La foto es demasiado grande.");
  const bytes = Buffer.from(m[1], "base64");
  const path = `${carpeta}/${nombre}`;
  const admin = createAdminClient();
  const { error } = await admin.storage.from(BUCKET).upload(path, bytes, { contentType: "image/jpeg", upsert: true });
  if (error) throw new Error(error.message);
  return path;
}

/** URL firmada de corta duración para ver una foto — el llamador ya debe
 * haber verificado permiso sobre el registro dueño (vía RLS). */
export async function firmarFoto(path: string, segundos = 300) {
  const admin = createAdminClient();
  const { data, error } = await admin.storage.from(BUCKET).createSignedUrl(path, segundos);
  if (error) throw new Error(error.message);
  return data.signedUrl;
}

export async function borrarFoto(path: string) {
  const admin = createAdminClient();
  await admin.storage.from(BUCKET).remove([path]);
}

/**
 * Bucket PÚBLICO aparte ("merch-fotos") para fotos de catálogo de Merch
 * (vitrina pública, tarjeta de Inicio, etc.) — antes se guardaban como
 * base64 directo en la columna `fotos` de la base, lo que inflaba cada
 * respuesta de la API y nunca dejaba que el navegador cacheara la imagen
 * entre visitas (1-dic, José: "mayor fluidez"). Acá sí se expone una URL
 * pública estable a propósito: es contenido de catálogo, no un dato
 * sensible, y necesita ser legible sin sesión (vitrina).
 */
const BUCKET_MERCH = "merch-fotos";
const FOTO_PRODUCTO_RE = /^data:image\/(jpeg|png|webp);base64,([A-Za-z0-9+/=]+)$/;
const EXT_POR_TIPO: Record<string, string> = { jpeg: "jpg", png: "png", webp: "webp" };

/** Sube una foto de producto (jpeg/png/webp en base64) al bucket público y
 * devuelve su URL pública estable. */
export async function subirFotoProductoPublica(dataUrl: string, carpeta: string, nombre: string, maxBase64 = 45_000) {
  const m = FOTO_PRODUCTO_RE.exec(String(dataUrl || ""));
  if (!m) throw new Error("La foto no es válida.");
  const [, tipo, base64] = m;
  if (base64.length > maxBase64) throw new Error("La foto es demasiado grande.");
  const bytes = Buffer.from(base64, "base64");
  const path = `${carpeta}/${nombre}.${EXT_POR_TIPO[tipo]}`;
  const admin = createAdminClient();
  const { error } = await admin.storage
    .from(BUCKET_MERCH)
    .upload(path, bytes, { contentType: `image/${tipo}`, upsert: true });
  if (error) throw new Error(error.message);
  return admin.storage.from(BUCKET_MERCH).getPublicUrl(path).data.publicUrl;
}

export async function borrarFotoProductoPublica(path: string) {
  const admin = createAdminClient();
  await admin.storage.from(BUCKET_MERCH).remove([path]);
}

/** Procesa el array de fotos que manda el cliente al crear/editar un
 * producto: una entrada ya guardada (URL pública de este mismo bucket) se
 * deja tal cual; una entrada nueva (data: URL recién elegida en el
 * selector de fotos) se sube y se reemplaza por su URL pública. */
export async function procesarFotosProducto(fotos: string[], carpeta: string): Promise<string[]> {
  const resultado: string[] = [];
  for (const foto of fotos) {
    if (foto.startsWith("data:")) {
      resultado.push(await subirFotoProductoPublica(foto, carpeta, crypto.randomUUID()));
    } else {
      resultado.push(foto);
    }
  }
  return resultado;
}
