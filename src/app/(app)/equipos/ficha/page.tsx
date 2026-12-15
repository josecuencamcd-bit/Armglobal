"use client";

import { useEffect, useMemo, useRef, useState, useCallback, Suspense } from "react";
import { useSearchParams, useRouter } from "next/navigation";
import Link from "next/link";
import { proximaFecha } from "@/lib/sesiones";
import { ENCUENTRO_DE_SERVICIO } from "@/lib/disponibilidad";
import { useCampus } from "@/lib/campus-context";

type Ficha = {
  id: number;
  servicio: string;
  tipo: string;
  area: string;
  fecha: string;
  puesto: string;
  nombre: string | null;
  encargado: string | null;
};

type Cabecera = {
  lider_voluntariado: string | null;
  stand_merch: string | null;
  stand_aplc: string | null;
  predicador: string | null;
  cerrada: boolean;
  cerrada_por: string | null;
} | null;

type DatosCabecera = {
  cabecera: Cabecera;
  administradoresCampus: string[];
  pastoresCampus: string[];
  horario: string;
  // Automático desde la planilla técnica en vivo (o fallback manual si no
  // respondió) — ver /api/ficha-cabecera.
  predicador: string;
  siembra: string;
  despedida: string;
  productorGeneral: string;
  encargadosTecnicos: string;
  productorEncuentro: string;
  deTecnica: boolean;
};

const SERVICIOS = ["Jueves 8pm", "Domingo 11am", "Domingo 6pm"] as const;

/** Orden de las áreas en el documento combinado — misma prioridad que trae
 * la ficha real en papel (Administración/Voluntariado primero, luego
 * Kids/Tweens, luego Técnica/Worship). Un área que no esté en esta lista
 * (nueva, o de datos viejos) queda al final, orden alfabético. */
const ORDEN_AREAS = [
  "Administración", "Voluntariado", "Conexión", "Stand de Oración",
  "Kids", "Tweens", "Worship", "Técnica", "Merch", "Amor por la Casa",
];

/** Un color de banda por área — igual idea que la ficha en papel (cada
 * área con su propio color para distinguirlas de un vistazo). Si aparece
 * un área nueva que no está en el mapa, cicla por la paleta de respaldo. */
const COLOR_AREA: Record<string, string> = {
  "Administración": "#d6d6d6",
  "Voluntariado": "#b7dfb0",
  "Conexión": "#b7dfb0",
  "Stand de Oración": "#f0c9a0",
  "Kids": "#f6d98a",
  "Tweens": "#9db3e8",
  "Worship": "#cdb0e6",
  "Técnica": "#e8aeae",
  "Merch": "#c3c3e8",
  "Amor por la Casa": "#e6cccc",
};
const PALETA_RESPALDO = ["#b7dfb0", "#a6d4ec", "#9fd6cc", "#f6d98a", "#9db3e8", "#cdb0e6", "#e8aeae", "#d6d6d6"];
function colorDeArea(area: string, idx: number): string {
  return COLOR_AREA[area] ?? PALETA_RESPALDO[idx % PALETA_RESPALDO.length];
}
function pares<T>(arr: T[], n: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < arr.length || out.length === 0; i += n) out.push(arr.slice(i, i + n));
  return out;
}

/** Campos que siguen siendo manuales — Siembra/Producción ya se copian
 * solos desde la planilla técnica (ver /api/ficha-cabecera). Predicador
 * también se copia sola cuando la planilla respondió, pero José (voz,
 * 15-dic) quiere poder rellenarla él mismo desde su perfil cuando no —
 * con un desplegable que se va guardando solo con cada nombre nuevo, en
 * vez de escribirlo a mano cada vez (ver /api/ficha-cabecera/sugerencias).
 * Stand Merch/APLC quedan manuales hasta que esos equipos tengan su propia
 * área con ficha, como ya tiene Voluntariado. */
const CAMPOS_MANUALES: { key: keyof NonNullable<Cabecera>; label: string }[] = [
  { key: "predicador", label: "Predicador" },
  { key: "lider_voluntariado", label: "Líderes de Voluntarios" },
  { key: "stand_merch", label: "Stand AR Merch" },
  { key: "stand_aplc", label: "Stand APLC" },
];

function fechaLegible(iso: string): string {
  const [y, m, d] = iso.split("-");
  return `${d}/${m}/${y}`;
}

function FichaCompletaInner() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const { campusActivo: campus } = useCampus();

  const [servicio, setServicio] = useState<(typeof SERVICIOS)[number]>(
    (searchParams.get("servicio") as (typeof SERVICIOS)[number]) || SERVICIOS[0]
  );
  const [fecha, setFecha] = useState(
    searchParams.get("fecha") || proximaFecha(ENCUENTRO_DE_SERVICIO[SERVICIOS[0]])
  );
  const [ficha, setFicha] = useState<Ficha[] | null>(null);
  const [datosCabecera, setDatosCabecera] = useState<DatosCabecera | null>(null);
  const [cargando, setCargando] = useState(false);
  const [generandoImagen, setGenerandoImagen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [editando, setEditando] = useState(false);
  const [form, setForm] = useState<Record<string, string>>({});
  const [guardando, setGuardando] = useState(false);
  // 15-dic: desplegable que se va guardando solo — nombres ya usados antes
  // en cada campo manual, para no escribirlos de nuevo cada semana.
  const [sugerencias, setSugerencias] = useState<Record<string, string[]>>({});
  const [cerrando, setCerrando] = useState(false);
  const visorRef = useRef<HTMLDivElement>(null);

  const cargarFicha = useCallback(async (serv: string, f: string, c: string) => {
    setCargando(true);
    const [resFicha, resCab] = await Promise.all([
      fetch(`/api/fichas-servicio?servicio=${encodeURIComponent(serv)}&fecha=${encodeURIComponent(f)}`),
      fetch(`/api/ficha-cabecera?servicio=${encodeURIComponent(serv)}&fecha=${encodeURIComponent(f)}&campus=${encodeURIComponent(c)}`),
    ]);
    const [jsonFicha, jsonCab] = await Promise.all([resFicha.json(), resCab.json()]);
    setCargando(false);
    if (!jsonFicha.ok) { setError(jsonFicha.error); return; }
    if (!jsonCab.ok) { setError(jsonCab.error); return; }
    setFicha(jsonFicha.data);
    setDatosCabecera(jsonCab.data);
    const c2 = jsonCab.data.cabecera ?? {};
    setForm({
      predicador: c2.predicador ?? "",
      lider_voluntariado: c2.lider_voluntariado ?? "",
      stand_merch: c2.stand_merch ?? "",
      stand_aplc: c2.stand_aplc ?? "",
    });
    setError(null);
  }, []);

  useEffect(() => {
    cargarFicha(servicio, fecha, campus);
    router.replace(`/equipos/ficha?servicio=${encodeURIComponent(servicio)}&fecha=${encodeURIComponent(fecha)}`, { scroll: false });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [servicio, fecha, campus, cargarFicha]);

  const porArea = useMemo(() => {
    const grupos = new Map<string, Map<string, { encargado: string; nombres: string[] }>>();
    for (const f of ficha ?? []) {
      if (!grupos.has(f.area)) grupos.set(f.area, new Map());
      const porPuesto = grupos.get(f.area)!;
      const clave = f.puesto.trim();
      if (!porPuesto.has(clave)) porPuesto.set(clave, { encargado: "", nombres: [] });
      const g = porPuesto.get(clave)!;
      if (f.encargado && f.encargado !== "TRUE") g.encargado = f.encargado;
      if (f.nombre?.trim()) g.nombres.push(f.nombre.trim());
    }
    const areas = [...grupos.keys()].sort((a, b) => {
      const ia = ORDEN_AREAS.indexOf(a);
      const ib = ORDEN_AREAS.indexOf(b);
      if (ia === -1 && ib === -1) return a.localeCompare(b, "es");
      if (ia === -1) return 1;
      if (ib === -1) return -1;
      return ia - ib;
    });
    return areas.map((area) => ({
      area,
      puestos: [...grupos.get(area)!.entries()].map(([puesto, g]) => ({ puesto, ...g })),
    }));
  }, [ficha]);

  async function guardarCabecera() {
    setGuardando(true);
    setError(null);
    const res = await fetch("/api/ficha-cabecera", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ servicio, fecha, ...form }),
    });
    const json = await res.json();
    setGuardando(false);
    if (!json.ok) { setError(json.error); return; }
    setEditando(false);
    await cargarFicha(servicio, fecha, campus);
  }

  async function alternarCierre(cerrar: boolean) {
    setCerrando(true);
    setError(null);
    const res = await fetch("/api/ficha-cabecera/cerrar", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ servicio, fecha, cerrada: cerrar }),
    });
    const json = await res.json();
    setCerrando(false);
    if (!json.ok) { setError(json.error); return; }
    await cargarFicha(servicio, fecha, campus);
  }

  async function descargarImagen() {
    if (!visorRef.current) return;
    setGenerandoImagen(true);
    setError(null);
    try {
      const { default: html2canvas } = await import("html2canvas");
      const canvas = await html2canvas(visorRef.current, { scale: 2, backgroundColor: "#ffffff", useCORS: true });
      const blob: Blob | null = await new Promise((resolve) => canvas.toBlob(resolve, "image/png"));
      if (!blob) throw new Error("sin blob");
      const nombreArchivo = `Ficha completa - ${servicio} - ${fecha}.png`.replace(/\//g, "-");
      const file = new File([blob], nombreArchivo, { type: "image/png" });
      const nav = navigator as Navigator & { canShare?: (data?: ShareData) => boolean; share?: (data: ShareData) => Promise<void> };
      if (nav.canShare && nav.canShare({ files: [file] }) && nav.share) {
        await nav.share({ files: [file], title: nombreArchivo });
      } else {
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = nombreArchivo;
        a.click();
        URL.revokeObjectURL(url);
      }
    } catch {
      setError("No se pudo generar la imagen. Intenta de nuevo.");
    } finally {
      setGenerandoImagen(false);
    }
  }

  /** Arma la ficha como texto plano (mismo orden que el visor) y abre
   * WhatsApp con el mensaje precargado — wa.me funciona igual en el
   * celular (abre la app) que en el PC (abre WhatsApp Web), sin pedir
   * permiso de compartir archivos como el botón de la imagen. */
  function compartirWhatsApp() {
    const c = datosCabecera;
    const val = (v: string | null | undefined) => (v && v.trim() ? v : "—");
    const lineas: string[] = [];
    lineas.push(`*FICHA DE SERVICIO*`);
    lineas.push(`ARM Global · ${campus}`);
    lineas.push(`${servicio} · ${fechaLegible(fecha)}`);
    if (c?.cabecera?.cerrada) lineas.push(`🔒 CERRADA${c.cabecera.cerrada_por ? ` · ${c.cabecera.cerrada_por}` : ""}`);
    lineas.push("");
    lineas.push(`*Horario:* ${c?.horario || "—"}`);
    lineas.push(`*Pastores:* ${c && c.pastoresCampus.length > 0 ? c.pastoresCampus.join(" y ") : "—"}`);
    lineas.push(`*Administradores de Campus:* ${c && c.administradoresCampus.length > 0 ? c.administradoresCampus.join(" - ") : "—"}`);
    lineas.push(`*Líderes de Voluntarios:* ${val(c?.cabecera?.lider_voluntariado)}`);

    for (const { area, puestos } of porArea) {
      lineas.push("");
      lineas.push(`*${area.toUpperCase()}*`);
      const encargadoArea = puestos.find((p) => p.encargado)?.encargado;
      if (encargadoArea) lineas.push(`Encargado: ${encargadoArea}`);
      for (const p of puestos) {
        lineas.push(`- ${p.puesto}: ${p.nombres.length > 0 ? p.nombres.join(", ") : "— sin asignar —"}`);
      }
    }

    lineas.push("");
    lineas.push(`*Predicador:* ${val(c?.predicador)}`);
    lineas.push(`*Siembra, Info y Despedida:* ${val(c?.siembra)} / ${val(c?.despedida)}`);
    lineas.push(`*Producción*`);
    lineas.push(`Productor General: ${val(c?.productorGeneral)}`);
    lineas.push(`Encargados Técnicos de Campus: ${val(c?.encargadosTecnicos)}`);
    lineas.push(`Productor Responsable del Encuentro: ${val(c?.productorEncuentro)}`);
    lineas.push(`Stand AR Merch: ${val(c?.cabecera?.stand_merch)}`);
    lineas.push(`Stand APLC: ${val(c?.cabecera?.stand_aplc)}`);

    window.open(`https://wa.me/?text=${encodeURIComponent(lineas.join("\n"))}`, "_blank");
  }

  const c = datosCabecera;
  const vacio = (v: string | null | undefined) => (v && v.trim() ? v : "—");

  return (
    <div className="contenedor">
      <p className="muted" style={{ marginBottom: 4 }}>
        <Link href="/equipos" style={{ color: "var(--accent)" }}>← Mi equipo</Link>
      </p>
      <h1 className="titulo">Ficha completa</h1>
      <p className="muted" style={{ marginTop: -8, marginBottom: 16 }}>
        Todas las áreas juntas, igual que la ficha en papel.
      </p>

      <div style={{ display: "flex", gap: 10, flexWrap: "wrap", marginBottom: 16 }}>
        <div className="campo" style={{ flex: 1, minWidth: 160 }}>
          <label>Servicio</label>
          <select
            value={servicio}
            onChange={(e) => {
              const s = e.target.value as (typeof SERVICIOS)[number];
              setServicio(s);
              setFecha(proximaFecha(ENCUENTRO_DE_SERVICIO[s]));
            }}
          >
            {SERVICIOS.map((s) => <option key={s} value={s}>{s}</option>)}
          </select>
        </div>
        <div className="campo" style={{ flex: 1, minWidth: 140 }}>
          <label>Fecha</label>
          <input type="date" value={fecha} onChange={(e) => setFecha(e.target.value)} />
        </div>
      </div>

      {error && <p className="aviso">{error}</p>}
      {cargando && <p className="muted">Cargando…</p>}

      {!cargando && porArea.length === 0 && c?.administradoresCampus.length === 0 && (
        <p className="muted">Sin puestos cargados para {servicio} · {fechaLegible(fecha)} en ninguna área todavía.</p>
      )}

      {!cargando && (porArea.length > 0 || c) && (
        <>
          <div
            ref={visorRef}
            style={{
              background: "#ffffff", color: "#1a1a1a", maxWidth: 680,
              fontFamily: "Arial, Helvetica, sans-serif", fontSize: 12,
              border: "2px solid #1a1a1a", borderRadius: 6, overflow: "hidden",
            }}
          >
            {/* Encabezado — franja con el nombre del documento + logo, igual que la ficha en papel */}
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "12px 16px", borderBottom: "2px solid #1a1a1a" }}>
              <div>
                <div style={{ fontSize: 13, fontWeight: 700, letterSpacing: 0.4 }}>
                  VOLUNTARIOS CAMPUS {campus.toUpperCase()}
                </div>
                <div style={{ fontSize: 11, color: "#555", marginTop: 1 }}>Campus {campus}</div>
                <div style={{ fontSize: 11, color: "#555", marginTop: 1 }}>{servicio}</div>
              </div>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/icon-512.png" alt="arm global" style={{ height: 34, width: "auto", borderRadius: 4 }} />
            </div>

            {c?.cabecera?.cerrada && (
              <div style={{ fontSize: 11, fontWeight: 700, color: "#b91c1c", textAlign: "center", padding: "4px 0", borderBottom: "1px solid #1a1a1a" }}>
                🔒 CERRADA{c.cabecera.cerrada_por ? ` · ${c.cabecera.cerrada_por}` : ""}
              </div>
            )}

            {/* Datos del encuentro */}
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", borderBottom: "2px solid #1a1a1a" }}>
              <div style={{ padding: "6px 12px", borderRight: "1px solid #1a1a1a" }}><b>Fecha:</b> {fechaLegible(fecha)}</div>
              <div style={{ padding: "6px 12px" }}><b>Horario:</b> {c?.horario || "—"}</div>
              <div style={{ padding: "6px 12px", borderTop: "1px solid #1a1a1a", borderRight: "1px solid #1a1a1a", gridColumn: "1 / 2" }}>
                <b>Pastores:</b> {c && c.pastoresCampus.length > 0 ? c.pastoresCampus.join(" y ") : "—"}
              </div>
              <div style={{ padding: "6px 12px", borderTop: "1px solid #1a1a1a" }}>
                <b>Líderes de Voluntarios:</b> {vacio(c?.cabecera?.lider_voluntariado)}
              </div>
              <div style={{ padding: "6px 12px", borderTop: "1px solid #1a1a1a", gridColumn: "1 / -1" }}>
                <b>Administradores de Campus:</b> {c && c.administradoresCampus.length > 0 ? c.administradoresCampus.join(" - ") : "—"}
              </div>
            </div>
            {c && !c.deTecnica && (
              <div style={{ fontSize: 11, color: "#b45309", padding: "6px 12px", borderBottom: "1px solid #1a1a1a" }}>
                No se pudo leer la planilla técnica — Predicador/Siembra/Producción quedan en lo último guardado manual.
              </div>
            )}

            {/* Áreas — banda de color + tabla de puestos, igual que la ficha en papel */}
            {porArea.map(({ area, puestos }, idx) => {
              const color = colorDeArea(area, idx);
              const encargadoArea = puestos.find((p) => p.encargado)?.encargado || "—";
              const filas = puestos.flatMap((p) =>
                pares(p.nombres, 2).map((par) => ({ puesto: p.puesto, par }))
              );
              return (
                <div key={area}>
                  <div style={{ background: color, fontWeight: 700, fontSize: 12, textAlign: "center", padding: "4px 10px", textTransform: "uppercase", borderTop: "1px solid #1a1a1a", borderBottom: "1px solid #1a1a1a" }}>
                    {area}
                  </div>
                  <div style={{ display: "grid", gridTemplateColumns: "1.2fr 1fr 1fr" }}>
                    <div style={{ gridColumn: "1 / -1", padding: "4px 12px", background: `${color}66`, borderBottom: "1px solid #1a1a1a", fontWeight: 600 }}>
                      ENCARGADO DE ÁREA: <span style={{ fontWeight: 400 }}>{encargadoArea}</span>
                    </div>
                    {filas.length === 0 && (
                      <div style={{ gridColumn: "1 / -1", padding: "4px 12px", color: "#777", borderBottom: "1px solid #ddd" }}>
                        — sin puestos cargados —
                      </div>
                    )}
                    {filas.map((f, i) => (
                      <div key={`${f.puesto}-${i}`} style={{ display: "contents" }}>
                        <div style={{ padding: "4px 12px", fontWeight: 600, background: `${color}33`, borderBottom: "1px solid #ddd", borderRight: "1px solid #ddd" }}>
                          {f.puesto}
                        </div>
                        <div style={{ padding: "4px 12px", borderBottom: "1px solid #ddd", borderRight: "1px solid #ddd" }}>{f.par[0] ?? ""}</div>
                        <div style={{ padding: "4px 12px", borderBottom: "1px solid #ddd" }}>{f.par[1] ?? ""}</div>
                      </div>
                    ))}
                  </div>
                </div>
              );
            })}

            {/* Pie — predicador/siembra y producción, lado a lado como en la ficha en papel */}
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", borderTop: "2px solid #1a1a1a" }}>
              <div style={{ padding: "8px 12px", borderRight: "1px solid #1a1a1a", lineHeight: 1.7 }}>
                <div><b>Predicador:</b> {vacio(c?.predicador)}</div>
                <div><b>Siembra, Info y Despedida:</b> {vacio(c?.siembra)} / {vacio(c?.despedida)}</div>
              </div>
              <div style={{ padding: "8px 12px", lineHeight: 1.7 }}>
                <div style={{ fontWeight: 700, marginBottom: 2 }}>Producción</div>
                <div>Productor General: {vacio(c?.productorGeneral)}</div>
                <div>Encargados Técnicos de Campus: {vacio(c?.encargadosTecnicos)}</div>
                <div>Productor Responsable del Encuentro: {vacio(c?.productorEncuentro)}</div>
              </div>
            </div>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", borderTop: "1px solid #1a1a1a" }}>
              <div style={{ padding: "6px 12px", borderRight: "1px solid #1a1a1a" }}><b>Stand AR Merch:</b> {vacio(c?.cabecera?.stand_merch)}</div>
              <div style={{ padding: "6px 12px" }}><b>Stand APLC:</b> {vacio(c?.cabecera?.stand_aplc)}</div>
            </div>

            <div style={{ fontSize: 10, color: "#aaa", textAlign: "center", padding: "8px 0", borderTop: "1px solid #1a1a1a" }}>
              Generado desde la app · {new Date().toLocaleDateString("es-CL")}
            </div>
          </div>

          <div style={{ display: "flex", gap: 10, flexWrap: "wrap", marginTop: 14 }}>
            <button className="boton" onClick={descargarImagen} disabled={generandoImagen}>
              {generandoImagen ? "Generando…" : "Descargar / compartir imagen"}
            </button>
            <button
              type="button"
              className="boton-secundario"
              style={{ width: "auto", padding: "0 14px", borderColor: "#25D366", color: "#1a9e4f" }}
              onClick={compartirWhatsApp}
            >
              Compartir por WhatsApp
            </button>
            <button
              type="button"
              className="boton-secundario"
              style={{ width: "auto", padding: "0 14px" }}
              onClick={() => setEditando((v) => !v)}
            >
              {editando ? "Cerrar edición" : "Editar líder de voluntariado / stands"}
            </button>
            <button
              type="button"
              className="boton-secundario"
              style={{
                width: "auto",
                padding: "0 14px",
                borderColor: datosCabecera?.cabecera?.cerrada ? "#16a34a" : "#b91c1c",
                color: datosCabecera?.cabecera?.cerrada ? "#16a34a" : "#b91c1c",
              }}
              onClick={() => alternarCierre(!datosCabecera?.cabecera?.cerrada)}
              disabled={cerrando}
            >
              {cerrando
                ? "Guardando…"
                : datosCabecera?.cabecera?.cerrada
                ? "Reabrir ficha"
                : "Cerrar ficha"}
            </button>
          </div>

          {datosCabecera?.cabecera?.cerrada && (
            <p className="muted" style={{ fontSize: "0.8rem", marginTop: 6 }}>
              La ficha de esta semana está cerrada — ningún líder de área puede editarla hasta que la reabras.
            </p>
          )}

          {editando && (
            <section className="tarjeta stack" style={{ marginTop: 14 }}>
              <p className="muted" style={{ margin: 0, fontSize: "0.82rem" }}>
                Siembra y Producción ya se copian solos desde la planilla técnica. Predicador se copia sola cuando la
                planilla respondió — si no, la rellenas tú acá. El resto queda manual. En cada campo, el desplegable
                va guardando solo los nombres que ya usaste antes.
              </p>
              {CAMPOS_MANUALES.map((campo) => {
                const listId = `sugerencias-${campo.key}`;
                return (
                  <div className="campo" key={campo.key}>
                    <label>{campo.label}</label>
                    <input
                      list={listId}
                      value={form[campo.key] ?? ""}
                      onChange={(e) => setForm((f) => ({ ...f, [campo.key]: e.target.value }))}
                      onFocus={() => {
                        if (sugerencias[campo.key]) return;
                        fetch(`/api/ficha-cabecera/sugerencias?campo=${encodeURIComponent(campo.key)}`)
                          .then((r) => r.json())
                          .then((j) => { if (j.ok) setSugerencias((s) => ({ ...s, [campo.key]: j.data })); })
                          .catch(() => {});
                      }}
                      placeholder={campo.key === "lider_voluntariado" ? "Nombre y nombre" : undefined}
                    />
                    <datalist id={listId}>
                      {(sugerencias[campo.key] ?? []).map((n) => <option key={n} value={n} />)}
                    </datalist>
                  </div>
                );
              })}
              <button type="button" className="boton" onClick={guardarCabecera} disabled={guardando}>
                {guardando ? "Guardando…" : "Guardar"}
              </button>
            </section>
          )}
        </>
      )}
    </div>
  );
}

export default function FichaCompletaPage() {
  return (
    <Suspense fallback={<div className="contenedor"><p className="muted">Cargando…</p></div>}>
      <FichaCompletaInner />
    </Suspense>
  );
}
