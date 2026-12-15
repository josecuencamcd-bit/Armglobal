import { createServerClient, type CookieOptions } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import type { Database } from "@/lib/supabase/types";

/**
 * Refresca la sesión de Supabase Auth en cada request (patrón estándar de
 * @supabase/ssr para Next.js App Router) y redirige a /login si no hay
 * sesión — reemplaza el chequeo de token propio que hacía cada api_* de
 * Code.gs vía usuarioDe_(a.tk).
 */
export async function middleware(request: NextRequest) {
  let response = NextResponse.next({ request: { headers: request.headers } });

  const supabase = createServerClient<Database>(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        get(name: string) {
          return request.cookies.get(name)?.value;
        },
        set(name: string, value: string, options: CookieOptions) {
          response = NextResponse.next({ request: { headers: request.headers } });
          response.cookies.set({ name, value, ...options });
        },
        remove(name: string, options: CookieOptions) {
          response = NextResponse.next({ request: { headers: request.headers } });
          response.cookies.set({ name, value: "", ...options });
        },
      },
    }
  );

  const {
    data: { user },
  } = await supabase.auth.getUser();

  // Code.gs revisaba u.b (bloqueado) en cada api_*; acá el middleware es el
  // único punto de paso obligado, así que el chequeo va aquí — una cuenta
  // recién pedida (pendiente de aprobación) queda bloqueada hasta que un
  // Admin app la apruebe (ver /api/solicitudes-acceso).
  // El chequeo de "bloqueado" corría en CADA request (cada navegación, cada
  // llamada a la API) como una segunda ida y vuelta a Supabase, además de
  // la de getUser() — dos round-trips de red antes de que cualquier
  // pantalla empezara a cargar, en cada clic. Se cachea en una cookie
  // httpOnly propia del servidor (no la toca el navegador) por 2 minutos:
  // sigue bloqueando casi al instante, pero deja de pagar esa segunda
  // consulta en cada navegación dentro de esa ventana (30-nov/1-dic, José:
  // "necesitamos que tenga mayor fluidez").
  const CACHE_BLOQUEO = "arm_bq";
  const CACHE_MS = 2 * 60 * 1000;
  let bloqueado = false;
  if (user) {
    // El valor cacheado incluye el id del usuario: si en el mismo navegador
    // alguien cierra sesión y otra persona entra enseguida, una cookie con
    // el id de la cuenta anterior no se confunde con la nueva.
    const cache = request.cookies.get(CACHE_BLOQUEO)?.value;
    const [cacheUserId, cacheValor, cacheVenceStr] = cache?.split(":") ?? [];
    const cacheVigente = cacheUserId === user.id && cacheVenceStr && Number(cacheVenceStr) > Date.now();

    if (cacheVigente) {
      bloqueado = cacheValor === "1";
    } else {
      const { data: perfil } = await supabase.from("perfiles").select("bloqueado").eq("id", user.id).maybeSingle();
      bloqueado = !!perfil?.bloqueado;
      response.cookies.set(CACHE_BLOQUEO, `${user.id}:${bloqueado ? "1" : "0"}:${Date.now() + CACHE_MS}`, {
        httpOnly: true,
        sameSite: "lax",
        path: "/",
        maxAge: CACHE_MS / 1000,
      });
    }
    if (bloqueado) await supabase.auth.signOut();
  }
  const hayUsuario = !!user && !bloqueado;

  const esPublica =
    request.nextUrl.pathname === "/" ||
    request.nextUrl.pathname.startsWith("/login") ||
    // Vitrina de Merch: link que se comparte con gente sin cuenta en la
    // app (ver /vitrina/page.tsx y /api/vitrina/*) — a propósito no pasa
    // por el chequeo de sesión de abajo.
    request.nextUrl.pathname.startsWith("/vitrina") ||
    request.nextUrl.pathname.startsWith("/api/vitrina") ||
    // 15-dic: encuesta pública de disponibilidad (/disponibilidad) — se
    // armó para compartirse por WhatsApp a gente SIN cuenta en la app, pero
    // quedó fuera de esta lista, así que cualquiera sin sesión era
    // redirigido a /login al abrir el link, dejando la encuesta inusable.
    request.nextUrl.pathname.startsWith("/disponibilidad") ||
    request.nextUrl.pathname.startsWith("/api/disponibilidad") ||
    request.nextUrl.pathname.startsWith("/api/solicitudes-acceso") ||
    request.nextUrl.pathname.startsWith("/api/auth") ||
    request.nextUrl.pathname.startsWith("/api/whatsapp") ||
    request.nextUrl.pathname.startsWith("/api/cron");
  if (!hayUsuario && !esPublica) {
    const url = request.nextUrl.clone();
    if (bloqueado) url.searchParams.set("bloqueado", "1");
    url.pathname = "/login";
    return NextResponse.redirect(url);
  }

  return response;
}

export const config = {
  // Excluye también los archivos estáticos de /public (logo, íconos,
  // manifest, service worker): antes solo se excluía _next/static,
  // _next/image y favicon.ico, así que esos archivos quedaban atrapados por
  // el middleware y, sin sesión, redirigidos a /login (HTML en vez de la
  // imagen) — el logo del login salía roto y el manifest/íconos del PWA
  // también fallaban, bloqueando la instalación real de la app.
  matcher: ["/((?!_next/static|_next/image|.*\\.(?:png|jpg|jpeg|svg|gif|webp|ico|json|js|txt|xml|woff|woff2)$).*)"],
};
