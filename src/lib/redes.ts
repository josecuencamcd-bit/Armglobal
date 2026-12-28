/**
 * José, 28-dic-2026 (voz): perfiles.instagram/facebook guardan lo que la
 * persona escriba (usuario con o sin @, o la URL completa) — estas
 * funciones arman el link clickeable para Cumpleaños a partir de eso,
 * sin obligar a nadie a escribir la URL completa.
 */
export function linkInstagram(valor: string | null | undefined): string | null {
  const v = (valor ?? "").trim();
  if (!v) return null;
  if (/^https?:\/\//i.test(v)) return v;
  return `https://instagram.com/${v.replace(/^@/, "")}`;
}

export function linkFacebook(valor: string | null | undefined): string | null {
  const v = (valor ?? "").trim();
  if (!v) return null;
  if (/^https?:\/\//i.test(v)) return v;
  return `https://facebook.com/${v.replace(/^@/, "")}`;
}
