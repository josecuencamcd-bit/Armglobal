"use client";

import { useEffect, useState, useCallback } from "react";
import { useRouter } from "next/navigation";
import { Icono } from "@/lib/iconos";
import { esAppAdmin } from "@/lib/visibilidad-modulos";

type Acceso = { correo: string; nombre: string; nota: string | null; estado: string };
type AutEncuentro = { id: number; nombre: string; campus: string; encuentro: string; fecha: string; motivo: string; estado: string };
type AutFondos = { id: number; solicitante: string | null; campus: string; area: string; mes: string; motivo: string; estado: string };
type Ayuda = { id: number; correo: string; nombre: string | null; perfil_id: string | null; tipo: string | null; mensaje: string; estado: string };

const TILES: { key: string; label: string; icon: string; href?: string; soloAdminApp?: boolean }[] = [
  { key: "accesos", label: "Accesos", icon: "soporte" },
  { key: "perfiles", label: "Perfiles", icon: "perfiles", href: "/perfiles", soloAdminApp: true },
  { key: "fondos", label: "Fondos", icon: "fondo", href: "/fondos" },
  { key: "cumpleanos", label: "Cumpleaños", icon: "cumples", href: "/cumpleanos", soloAdminApp: true },
  { key: "administracion-semanal", label: "Administración semanal", icon: "administracionSemanal", href: "/administracion-semanal" },
  { key: "nombres", label: "Nombres", icon: "perfiles", href: "/soporte/nombres", soloAdminApp: true },
  { key: "actividad", label: "Actividad", icon: "actividad", href: "/actividad", soloAdminApp: true },
];

/** Soporte: mismo menú de la app vieja (grilla Accesos/Perfiles/Fondos/
 * Cumpleaños/Administración semanal/Nombres), mostrando UNA sección a la vez — igual que
 * vSoporte() (tabsPorRol + dispatch), no todas juntas. "Accesos" es la
 * única que se resuelve en esta misma pantalla (solicitudes de acceso +
 * reaperturas, que no tienen otro lugar en el nav); el resto de los tiles
 * son atajos a su propio módulo completo. Los saludos de cumpleaños por
 * aprobar y los últimos enviados viven en /cumpleanos (tile "Cumpleaños"),
 * no acá — tenerlos duplicados en las dos pantallas era el bug real. */
export default function SoportePage() {
  const router = useRouter();
  const [accesos, setAccesos] = useState<Acceso[] | null>(null);
  const [autEnc, setAutEnc] = useState<AutEncuentro[] | null>(null);
  const [autFon, setAutFon] = useState<AutFondos[] | null>(null);
  const [ayudas, setAyudas] = useState<Ayuda[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState<string | null>(null);
  const [entrando, setEntrando] = useState<string | null>(null);
  // Perfiles, Cumpleaños, Nombres y Actividad son solo del Admin app — el
  // Pastor (de campus, principal o sin campus) los administra levantando
  // un aviso en "Avisos de ayuda", no entrando directo a esas pantallas.
  const [esAdminApp, setEsAdminApp] = useState(false);

  useEffect(() => {
    fetch("/api/perfil").then((r) => r.json()).then((json) => {
      if (json.ok) setEsAdminApp(esAppAdmin(json.data));
    });
  }, []);

  const cargar = useCallback(async () => {
    const [ra, rae, raf, ray] = await Promise.all([
      fetch("/api/solicitudes-acceso"),
      fetch("/api/autorizaciones"),
      fetch("/api/fondos/autorizaciones"),
      fetch("/api/ayuda"),
    ]);
    const [ja, jae, jaf, jay] = await Promise.all([ra.json(), rae.json(), raf.json(), ray.json()]);
    if (ja.ok) setAccesos(ja.data.filter((x: Acceso) => x.estado === "Pendiente"));
    if (jae.ok) setAutEnc(jae.data.filter((x: AutEncuentro) => x.estado === "Pendiente Pastor" || x.estado === "Pendiente Admin"));
    if (jaf.ok) setAutFon(jaf.data.filter((x: AutFondos) => x.estado === "Pendiente Pastor" || x.estado === "Pendiente Admin"));
    if (jay.ok) setAyudas(jay.data.filter((x: Ayuda) => x.estado === "Pendiente"));
  }, []);

  async function resolverAyuda(id: number) {
    setOcupado(`ay${id}`);
    const res = await fetch(`/api/ayuda/${id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: "{}" });
    const json = await res.json();
    setOcupado(null);
    if (!json.ok) { setError(json.error); return; }
    await cargar();
  }

  // 28-dic, José (voz): "la selecciono y no hace nada / se queda pegado" —
  // window.confirm() queda bloqueado/sin respuesta en algunos navegadores
  // móviles (sobre todo en modo "agregado a inicio"/PWA), así que el click
  // nunca pasaba del confirm(). Se reemplaza por una confirmación propia
  // (ver JSX más abajo), y el fetch queda en try/finally para que el botón
  // nunca quede pegado en "Entrando…" si la red falla.
  const [confirmandoVerComo, setConfirmandoVerComo] = useState<string | null>(null);

  async function verComo(perfilId: string) {
    setConfirmandoVerComo(null);
    setEntrando(perfilId);
    setError(null);
    try {
      const res = await fetch("/api/admin/impersonar", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ perfilId }),
      });
      const json = await res.json();
      if (!json.ok) { setError(json.error); return; }
      // 28-dic, José (voz, bug recurrente): router.push+refresh NO vuelve a
      // montar el layout de (app) (sigue siendo la misma navegación dentro
      // del mismo layout), así que el useEffect que revisa si hay "vista
      // como X" activa (AppLayout, src/app/(app)/layout.tsx) nunca se
      // volvía a ejecutar — la "franja amarilla" para salir no aparecía
      // aunque la impersonación sí quedaba activa en la base de datos.
      // Recarga completa (como ya hacía salirDeLaVista) para que el layout
      // se monte de nuevo y la detecte.
      window.location.href = "/inicio";
    } catch {
      setError("No se pudo entrar — revisa tu conexión e intenta de nuevo.");
    } finally {
      setEntrando(null);
    }
  }

  useEffect(() => {
    cargar();
  }, [cargar]);

  async function resolver(url: string, llave: string, body: Record<string, unknown>) {
    setOcupado(llave);
    const res = await fetch(url, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    const json = await res.json();
    setOcupado(null);
    if (!json.ok) { setError(json.error); return; }
    await cargar();
  }

  async function resolverAcceso(correo: string, aprobar: boolean) {
    setOcupado(correo);
    const res = await fetch(`/api/solicitudes-acceso/${encodeURIComponent(correo)}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ aprobar }),
    });
    const json = await res.json();
    setOcupado(null);
    if (!json.ok) { setError(json.error); return; }
    await cargar();
  }

  return (
    <div className="contenedor" style={{ paddingTop: 24 }}>
      <h1 className="titulo" style={{ fontSize: "1.3rem", marginBottom: 16 }}>Soporte</h1>
      {error && <p className="aviso">{error}</p>}

      <div style={{ display: "grid", gridTemplateColumns: "repeat(2, 1fr)", gap: 10, marginBottom: 20 }}>
        {TILES.filter((t) => !t.soloAdminApp || esAdminApp).map((t) => (
          <button
            key={t.key}
            onClick={() => t.href && router.push(t.href)}
            className="tarjeta"
            style={{
              display: "flex", alignItems: "center", gap: 10, margin: 0, padding: "14px 16px",
              cursor: "pointer", textAlign: "left",
              background: t.key === "accesos" ? "var(--gold-grad)" : undefined,
              color: t.key === "accesos" ? "#1a1203" : undefined,
              border: t.key === "accesos" ? "none" : undefined,
            }}
          >
            <Icono id={t.icon} size={20} />
            <span style={{ fontWeight: 600 }}>{t.label}</span>
          </button>
        ))}
      </div>

      <Seccion titulo="Avisos de ayuda" vacio="No hay avisos pendientes." cantidad={ayudas?.length}>
        {ayudas?.map((a) => (
          <div className="eco-row" key={a.id}>
            <div>
              <b>{a.nombre ?? a.correo} · {a.tipo ?? "Aviso"}</b>
              <small>{a.correo}</small>
              {a.mensaje && <small>Dice: {a.mensaje}</small>}
            </div>
            <div style={{ display: "flex", gap: 6, flexShrink: 0, flexWrap: "wrap", alignItems: "center" }}>
              {a.perfil_id && confirmandoVerComo === a.perfil_id && (
                <>
                  <button className="boton" style={{ padding: "6px 10px", fontSize: "0.82rem" }} disabled={entrando === a.perfil_id} onClick={() => verComo(a.perfil_id!)}>
                    {entrando === a.perfil_id ? "Entrando…" : "Sí, entrar"}
                  </button>
                  <button className="boton-secundario" style={{ padding: "6px 10px", fontSize: "0.82rem" }} onClick={() => setConfirmandoVerComo(null)}>
                    Cancelar
                  </button>
                </>
              )}
              {a.perfil_id && confirmandoVerComo !== a.perfil_id && (
                <button className="boton-secundario" style={{ padding: "6px 10px", fontSize: "0.82rem" }} onClick={() => setConfirmandoVerComo(a.perfil_id!)}>
                  👁 Ver como
                </button>
              )}
              <button className="boton" style={{ padding: "6px 10px", fontSize: "0.82rem" }} disabled={ocupado === `ay${a.id}`} onClick={() => resolverAyuda(a.id)}>
                Resuelto
              </button>
            </div>
          </div>
        ))}
      </Seccion>

      <Seccion titulo="Solicitudes de acceso" vacio="No hay solicitudes pendientes." cantidad={accesos?.length}>
        {accesos?.map((a) => (
          <div className="fila" key={a.correo}>
            <div>
              <div>{a.nombre}</div>
              <div className="muted" style={{ fontSize: "0.78rem" }}>{a.correo}{a.nota ? ` · ${a.nota}` : ""}</div>
            </div>
            <div style={{ display: "flex", gap: 6 }}>
              <button className="boton" style={{ padding: "6px 10px", fontSize: "0.82rem" }} disabled={ocupado === a.correo} onClick={() => resolverAcceso(a.correo, true)}>Aprobar</button>
              <button style={{ padding: "6px 10px", fontSize: "0.82rem", background: "none", border: "1px solid var(--line)", borderRadius: 8, color: "var(--muted)" }} disabled={ocupado === a.correo} onClick={() => resolverAcceso(a.correo, false)}>Rechazar</button>
            </div>
          </div>
        ))}
      </Seccion>

      <Seccion titulo="Reabrir encuentros" vacio="Sin solicitudes pendientes." cantidad={autEnc?.length}>
        {autEnc?.map((a) => (
          <div className="fila" key={a.id}>
            <div>
              <div>{a.nombre} · {a.campus}</div>
              <div className="muted" style={{ fontSize: "0.78rem" }}>{a.encuentro} · {a.fecha} · {a.motivo}</div>
              <div className="muted" style={{ fontSize: "0.72rem" }}>
                {a.estado === "Pendiente Pastor" ? "Esperando el Ok del Pastor" : "El Pastor ya dio el Ok · falta el paso final"}
              </div>
            </div>
            <div style={{ display: "flex", gap: 6 }}>
              <button className="boton" style={{ padding: "6px 10px", fontSize: "0.82rem" }} disabled={ocupado === `ae${a.id}`} onClick={() => resolver(`/api/autorizaciones/${a.id}`, `ae${a.id}`, { aprobar: true })}>Autorizar</button>
              <button style={{ padding: "6px 10px", fontSize: "0.82rem", background: "none", border: "1px solid var(--line)", borderRadius: 8, color: "var(--muted)" }} disabled={ocupado === `ae${a.id}`} onClick={() => resolver(`/api/autorizaciones/${a.id}`, `ae${a.id}`, { aprobar: false })}>Rechazar</button>
            </div>
          </div>
        ))}
      </Seccion>

      <Seccion titulo="Reabrir mes de fondos" vacio="Sin solicitudes pendientes." cantidad={autFon?.length}>
        {autFon?.map((a) => (
          <div className="fila" key={a.id}>
            <div>
              <div>{a.solicitante ?? "—"} · {a.campus}</div>
              <div className="muted" style={{ fontSize: "0.78rem" }}>{a.area} · {a.mes} · {a.motivo}</div>
            </div>
            <div style={{ display: "flex", gap: 6 }}>
              <button className="boton" style={{ padding: "6px 10px", fontSize: "0.82rem" }} disabled={ocupado === `af${a.id}`} onClick={() => resolver(`/api/fondos/autorizaciones/${a.id}`, `af${a.id}`, { aprobar: true })}>Dar Ok / Aprobar</button>
              <button style={{ padding: "6px 10px", fontSize: "0.82rem", background: "none", border: "1px solid var(--line)", borderRadius: 8, color: "var(--muted)" }} disabled={ocupado === `af${a.id}`} onClick={() => resolver(`/api/fondos/autorizaciones/${a.id}`, `af${a.id}`, { aprobar: false })}>Rechazar</button>
            </div>
          </div>
        ))}
      </Seccion>

    </div>
  );
}

function Seccion({ titulo, vacio, cantidad, children }: { titulo: string; vacio: string; cantidad?: number; children: React.ReactNode }) {
  if (cantidad === undefined) return null;
  return (
    <div style={{ marginBottom: 18 }}>
      <p style={{ fontWeight: 600, margin: "0 0 8px", display: "flex", alignItems: "center", gap: 8 }}>
        {titulo}
        {cantidad > 0 && (
          <span style={{ background: "var(--accent)", color: "var(--accent-ink)", borderRadius: 999, fontSize: "0.72rem", padding: "1px 8px", fontWeight: 700 }}>
            {cantidad}
          </span>
        )}
      </p>
      {cantidad === 0 ? <p className="muted">{vacio}</p> : <div className="tarjeta" style={{ padding: "4px 12px" }}>{children}</div>}
    </div>
  );
}
