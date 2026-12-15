"use client";

import { useEffect, useState, useCallback, useRef } from "react";
import Link from "next/link";
import { createClient } from "@/lib/supabase/client";
import { useCampus } from "@/lib/campus-context";
import { esPastorC, esAppAdmin, type PerfilVisibilidad } from "@/lib/visibilidad-modulos";

type MiPerfil = { nombre: string; correo: string; telefono: string | null; nacimiento: string | null; foto_url: string | null };

type RespaldoCampus = { pastores: string[]; administradores: string[] };

/** Reduce la imagen a un cuadrado chico y la comprime a JPEG hasta que
 * entre en el tope de 45000 caracteres que acepta /api/perfil (mismo
 * límite de Code.gs, que guardaba la foto directo en la celda). */
async function fotoADataUrl(file: File): Promise<string> {
  const bitmap = await createImageBitmap(file);
  const lado = 320;
  const canvas = document.createElement("canvas");
  canvas.width = lado;
  canvas.height = lado;
  const ctx = canvas.getContext("2d")!;
  const escala = Math.max(lado / bitmap.width, lado / bitmap.height);
  const w = bitmap.width * escala;
  const h = bitmap.height * escala;
  ctx.drawImage(bitmap, (lado - w) / 2, (lado - h) / 2, w, h);
  for (const calidad of [0.8, 0.6, 0.4, 0.25]) {
    const url = canvas.toDataURL("image/jpeg", calidad);
    if (url.length <= 45_000) return url;
  }
  throw new Error("La foto es muy pesada. Prueba con otra.");
}

/** Mi perfil: datos propios (teléfono, fecha de cumpleaños, correo de
 * acceso) — equivalente a la pantalla "Mi perfil" de la app vieja, contra
 * /api/perfil (GET/PATCH), ya existente. Cambiar roles/campus NO va acá
 * (eso es solo de Admin app, en /perfiles). */
export default function MiPerfilPage() {
  const supabase = createClient();
  const { campusActivo } = useCampus();
  const [perfil, setPerfil] = useState<MiPerfil | null>(null);
  const [altoResponsable, setAltoResponsable] = useState(false);

  // 15-dic, José (voz): "los pastores son fijos, los administradores van
  // variando semanalmente, son por turno" — respaldo fijo por campus que
  // la ficha usa SOLO cuando la asignación automática de esa semana viene
  // vacía (Pastor de campus/Admin app). El calendario semana a semana real
  // sigue en /administracion-semanal (enlazado más abajo).
  const [respaldoPastores, setRespaldoPastores] = useState("");
  const [respaldoAdmins, setRespaldoAdmins] = useState("");
  const [guardandoRespaldo, setGuardandoRespaldo] = useState(false);
  const [mensajeRespaldo, setMensajeRespaldo] = useState<string | null>(null);
  const [telefono, setTelefono] = useState("");
  const [nacimiento, setNacimiento] = useState("");
  const [guardando, setGuardando] = useState(false);
  const [mensaje, setMensaje] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [correoNuevo, setCorreoNuevo] = useState("");
  const [cambiandoCorreo, setCambiandoCorreo] = useState(false);
  const [subiendoFoto, setSubiendoFoto] = useState(false);
  const inputFotoRef = useRef<HTMLInputElement>(null);
  const [tema, setTema] = useState<"oscuro" | "claro">("oscuro");

  useEffect(() => {
    if (document.documentElement.getAttribute("data-tema") === "claro") setTema("claro");
  }, []);

  function cambiarTema(t: "oscuro" | "claro") {
    setTema(t);
    if (t === "claro") {
      document.documentElement.setAttribute("data-tema", "claro");
      localStorage.setItem("arm-tema", "claro");
    } else {
      document.documentElement.removeAttribute("data-tema");
      localStorage.removeItem("arm-tema");
    }
  }

  const cargar = useCallback(async () => {
    const res = await fetch("/api/perfil");
    const json = await res.json();
    if (!json.ok) { setError(json.error); return; }
    setPerfil(json.data);
    setTelefono(json.data.telefono ?? "");
    setNacimiento(json.data.nacimiento ?? "");
    const p = json.data as PerfilVisibilidad;
    setAltoResponsable(esPastorC(p) || esAppAdmin(p));
  }, []);

  useEffect(() => {
    cargar();
  }, [cargar]);

  const cargarRespaldo = useCallback(async (c: string) => {
    const res = await fetch(`/api/ficha-cabecera/respaldo-campus?campus=${encodeURIComponent(c)}`);
    const json = await res.json();
    if (!json.ok) return;
    const d = json.data as RespaldoCampus;
    setRespaldoPastores(d.pastores.join(", "));
    setRespaldoAdmins(d.administradores.join(", "));
  }, []);

  useEffect(() => {
    if (altoResponsable) cargarRespaldo(campusActivo);
  }, [altoResponsable, campusActivo, cargarRespaldo]);

  async function guardarRespaldo() {
    setGuardandoRespaldo(true);
    setMensajeRespaldo(null);
    const pastores = respaldoPastores.split(",").map((s) => s.trim()).filter(Boolean);
    const administradores = respaldoAdmins.split(",").map((s) => s.trim()).filter(Boolean);
    const res = await fetch("/api/ficha-cabecera/respaldo-campus", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ campus: campusActivo, pastores, administradores }),
    });
    const json = await res.json();
    setGuardandoRespaldo(false);
    if (!json.ok) { setError(json.error); return; }
    setMensajeRespaldo("Respaldo guardado.");
  }

  async function guardar() {
    setGuardando(true);
    setMensaje(null);
    const cambios: Record<string, string> = {};
    if (telefono) cambios.telefono = telefono;
    if (nacimiento) cambios.nacimiento = nacimiento;
    const res = await fetch("/api/perfil", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(cambios),
    });
    const json = await res.json();
    setGuardando(false);
    if (!json.ok) { setError(json.error); return; }
    setMensaje("Datos guardados.");
    await cargar();
  }

  async function cambiarFoto(file: File | undefined) {
    if (!file) return;
    setSubiendoFoto(true);
    setError(null);
    try {
      const foto_url = await fotoADataUrl(file);
      const res = await fetch("/api/perfil", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ foto_url }),
      });
      const json = await res.json();
      if (!json.ok) { setError(json.error); return; }
      setMensaje("Foto actualizada.");
      await cargar();
    } catch (e) {
      setError(e instanceof Error ? e.message : "No se pudo procesar la foto.");
    } finally {
      setSubiendoFoto(false);
    }
  }

  async function cambiarCorreo() {
    if (!correoNuevo) return;
    setCambiandoCorreo(true);
    setError(null);
    const { error: err } = await supabase.auth.updateUser({ email: correoNuevo });
    setCambiandoCorreo(false);
    if (err) { setError(err.message); return; }
    setMensaje("Te enviamos un correo de confirmación al nuevo correo. Confírmalo para que el cambio quede activo.");
    setCorreoNuevo("");
  }

  if (!perfil && !error) return <div className="contenedor">Cargando…</div>;

  return (
    <div className="contenedor" style={{ paddingTop: 24 }}>
      <h1 className="titulo" style={{ fontSize: "1.3rem" }}>Mi perfil</h1>
      {error && <p className="aviso">{error}</p>}
      {mensaje && <p className="muted">{mensaje}</p>}

      {perfil && (
        <>
          <div className="tarjeta">
            <div style={{ display: "flex", alignItems: "center", gap: 14, marginBottom: 14 }}>
              <input
                ref={inputFotoRef}
                type="file"
                accept="image/*"
                onChange={(e) => {
                  cambiarFoto(e.target.files?.[0]);
                  e.target.value = "";
                }}
                disabled={subiendoFoto}
                style={{ display: "none" }}
              />
              <button
                type="button"
                onClick={() => inputFotoRef.current?.click()}
                disabled={subiendoFoto}
                style={{
                  width: 64, height: 64, borderRadius: "50%", flex: "0 0 auto", overflow: "hidden",
                  background: perfil.foto_url ? undefined : "var(--gold-grad)",
                  display: "flex", alignItems: "center", justifyContent: "center",
                  color: "var(--accent-ink)", cursor: subiendoFoto ? "default" : "pointer",
                  position: "relative", border: "none", padding: 0,
                }}
              >
                {perfil.foto_url ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={perfil.foto_url} alt="" style={{ width: "100%", height: "100%", objectFit: "cover" }} />
                ) : (
                  <span style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 2 }}>
                    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                      <path d="M4 7h3l2-2h6l2 2h3a1 1 0 0 1 1 1v11a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V8a1 1 0 0 1 1-1Z" />
                      <circle cx="12" cy="13" r="3.5" />
                    </svg>
                    <span style={{ fontSize: "0.58rem", fontWeight: 700 }}>Subir</span>
                  </span>
                )}
                {subiendoFoto && (
                  <span
                    style={{
                      position: "absolute", inset: 0, display: "flex", alignItems: "center", justifyContent: "center",
                      background: "rgba(0,0,0,0.45)", color: "#fff", fontSize: "0.6rem", fontWeight: 700,
                    }}
                  >
                    …
                  </span>
                )}
              </button>
              <div>
                <p style={{ fontWeight: 700, margin: 0 }}>{perfil.nombre}</p>
                <p className="muted" style={{ margin: "2px 0 8px", fontSize: "0.85rem" }}>{perfil.correo}</p>
                {perfil.foto_url && (
                  <button
                    type="button"
                    onClick={() => inputFotoRef.current?.click()}
                    disabled={subiendoFoto}
                    style={{
                      display: "inline-block", fontSize: "0.78rem", color: "var(--accent)", cursor: "pointer",
                      border: "1px solid var(--line)", borderRadius: 999, padding: "4px 10px", background: "none",
                    }}
                  >
                    {subiendoFoto ? "Subiendo…" : "Cambiar foto"}
                  </button>
                )}
              </div>
            </div>

            <div className="campo">
              <label>Teléfono</label>
              <input value={telefono} onChange={(e) => setTelefono(e.target.value)} placeholder="+56 9 1234 5678" />
            </div>
            <div className="campo">
              <label>Fecha de cumpleaños</label>
              <input type="date" value={nacimiento} onChange={(e) => setNacimiento(e.target.value)} />
            </div>
            <button className="boton" onClick={guardar} disabled={guardando}>
              {guardando ? "Guardando…" : "Guardar mis datos"}
            </button>
          </div>

          <div className="tarjeta">
            <p style={{ fontWeight: 600, margin: "0 0 10px" }}>Apariencia</p>
            <div className="seg">
              <button type="button" aria-pressed={tema === "oscuro"} onClick={() => cambiarTema("oscuro")}>Oscuro</button>
              <button type="button" aria-pressed={tema === "claro"} onClick={() => cambiarTema("claro")}>Claro</button>
            </div>
          </div>

          <div className="tarjeta">
            <p style={{ fontWeight: 600, margin: "0 0 4px" }}>Correo con el que entro</p>
            <p className="muted" style={{ margin: "0 0 12px", fontSize: "0.8rem" }}>
              Si lo cambias, desde ahora entras con el correo nuevo y tu misma clave.
            </p>
            <div className="campo">
              <input type="email" value={correoNuevo} onChange={(e) => setCorreoNuevo(e.target.value)} placeholder="nuevo@correo.com" />
            </div>
            <button
              style={{ width: "100%", padding: "10px", background: "none", border: "1px solid var(--line)", borderRadius: 10, color: "var(--ink)", cursor: "pointer" }}
              onClick={cambiarCorreo}
              disabled={cambiandoCorreo || !correoNuevo}
            >
              {cambiandoCorreo ? "…" : "Cambiar mi correo de acceso"}
            </button>
          </div>

          {altoResponsable && (
            <div className="tarjeta">
              <p style={{ fontWeight: 600, margin: "0 0 4px" }}>Administración de campus</p>
              <p className="muted" style={{ margin: "0 0 12px", fontSize: "0.8rem" }}>
                Quién administra cada semana (y a quién le llega la alerta) se define semana a
                semana, con imagen para compartir por WhatsApp, en el calendario mensual.
              </p>
              <Link
                href="/administracion-semanal"
                className="boton-secundario"
                style={{ display: "inline-block", width: "auto", padding: "8px 14px", textDecoration: "none" }}
              >
                Abrir calendario de administradores →
              </Link>

              <p style={{ fontWeight: 600, margin: "18px 0 4px" }}>Respaldo fijo para la ficha</p>
              <p className="muted" style={{ margin: "0 0 12px", fontSize: "0.8rem" }}>
                Los pastores de campus casi no cambian; los administradores van rotando por
                turno en el calendario de arriba. Esto NO reemplaza esa asignación semanal —
                solo rellena el encabezado de la ficha si, para una semana puntual, esa
                asignación viene vacía. Nombres separados por coma.
              </p>
              <div className="campo">
                <label>Pastores de Campus</label>
                <input
                  value={respaldoPastores}
                  onChange={(e) => setRespaldoPastores(e.target.value)}
                  placeholder="Ej: Pr. Juan Pérez"
                />
              </div>
              <div className="campo">
                <label>Administradores de Campus</label>
                <input
                  value={respaldoAdmins}
                  onChange={(e) => setRespaldoAdmins(e.target.value)}
                  placeholder="Ej: Ana Soto, Pedro Ramírez"
                />
              </div>
              {mensajeRespaldo && <p className="muted" style={{ fontSize: "0.8rem" }}>{mensajeRespaldo}</p>}
              <button className="boton" onClick={guardarRespaldo} disabled={guardandoRespaldo}>
                {guardandoRespaldo ? "Guardando…" : "Guardar respaldo"}
              </button>
            </div>
          )}
        </>
      )}
    </div>
  );
}
