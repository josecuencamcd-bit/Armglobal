"use client";

import { useEffect, useState, useCallback, useRef } from "react";
import { useParams } from "next/navigation";
import Link from "next/link";
import { ASIS_IDS, VOL_IDS, MODALIDADES, equiposVigentes, hoy } from "@/lib/sesiones";
import { fotoAJpegDataUrl } from "@/lib/fotos-cliente";
import ModalCompartir from "@/components/ModalCompartir";
import { VolverInteligente } from "@/components/VolverInteligente";

type Foto = { path: string; url: string };

const ASIS_LABELS: Record<string, string> = {
  auditorio: "Auditorio", kids: "Kids", tweens: "Tweens",
  bebes: "Sala bebé: bebés", papas: "Sala bebé: papás", sensorial: "Sala sensorial",
  cambios: "Cambios",
};
const VOL_LABELS: Record<string, string> = {
  servicio: "Servicio", tecnica: "Técnica", kids: "Kids", tweens: "Tweens", worship: "Worship",
  cocina: "Cocina", rrss: "R.R.S.S", seguridad: "Seguridad", salabebes: "Sala bebés",
  conexion: "Conexión", oracion: "Oración", merch: "Merch", amor: "Amor por la casa", sensorial: "Sala sensorial",
  // José (voz): el numero va en letras, y el nombre completo del
  // contador es "Un regalo, Mil Sonrisas" (no solo "Mil Sonrisas").
  cambios: "Cambios", sonrisas: "Un regalo, Mil Sonrisas",
};

type Sesion = {
  responsable: string | null; modalidad: string | null; predicador: string | null;
  mensaje: string | null; lideres: string | null; adm: string | null;
  aceptaron: number | null; on_acepto: number | null; on_espect: number | null;
  actualizado: string | null;
};
type Estado = {
  key: string;
  responsable: string;
  // Administradores asignados en Administración semanal para la semana de
  // este encuentro — si viene vacío, el Responsable se elige de la lista
  // tradicional de equipos (una sola opción); si no, se precarga con estos
  // nombres y se pueden marcar/desmarcar varios.
  administracionAsignada: string[];
  finalizado: boolean;
  aportesFinalizado: boolean;
  checklistFinalizado: boolean;
  sesion: Sesion | null;
  asistencia: { area: string; cantidad: number }[];
  voluntarios: { area: string; cantidad: number }[];
  aportes: { id: string; nombre: string; monto: number; categoria: string; metodo: string }[];
};

function fechaCL(iso: string) {
  const [y, m, d] = iso.split("-");
  return `${d}/${m}/${y}`;
}

/**
 * Reporte de un encuentro: datos del reporte, asistencia/voluntarios por
 * área (con +/-), aceptaron a Jesús (presencial y online), líderes/adm.
 * de campus y aportes — equivalente a la vista principal del módulo Encuentros
 * del HTML embebido de Code.gs (api_estado / api_setCampo).
 */
export default function EncuentroPage() {
  const params = useParams<{ key: string }>();
  const key = params.key;

  const [estado, setEstado] = useState<Estado | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [guardando, setGuardando] = useState(false);
  const [compartiendo, setCompartiendo] = useState(false);

  // Autorización para modificar un encuentro finalizado (api_autPedir /
  // auth_autorizado): si tengo una solicitud "Autorizada" y vigente para
  // esta misma sesión, los campos se vuelven a habilitar; si tengo una
  // "Pendiente", muestro ese estado en vez del formulario para pedir otra.
  const [autorizado, setAutorizado] = useState(false);
  const [solicitudPendiente, setSolicitudPendiente] = useState(false);
  const [pidiendo, setPidiendo] = useState(false);
  const [motivo, setMotivo] = useState("");
  const [enviandoMotivo, setEnviandoMotivo] = useState(false);

  // Fotos del cierre del POS (api_subirFoto / api_delFoto / api_getFoto):
  // hasta 6 fotos del comprobante de cierre de caja de este encuentro.
  const [fotos, setFotos] = useState<Foto[] | null>(null);
  const [subiendoFoto, setSubiendoFoto] = useState(false);
  const [errorFoto, setErrorFoto] = useState<string | null>(null);

  const cargarFotos = useCallback(async () => {
    const res = await fetch(`/api/sesiones/${key}/fotos`);
    const json = await res.json();
    setFotos(json.ok ? json.data.fotos : []);
  }, [key]);

  async function subirFoto(file: File) {
    setErrorFoto(null);
    setSubiendoFoto(true);
    try {
      const dataUrl = await fotoAJpegDataUrl(file);
      const res = await fetch(`/api/sesiones/${key}/fotos`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ foto: dataUrl }),
      });
      const json = await res.json();
      if (!json.ok) { setErrorFoto(json.error); return; }
      await cargarFotos();
    } catch (e) {
      setErrorFoto(e instanceof Error ? e.message : "No se pudo subir la foto.");
    } finally {
      setSubiendoFoto(false);
    }
  }

  async function borrarFoto(path: string) {
    if (!confirm("¿Borrar esta foto del cierre?")) return;
    const res = await fetch(`/api/sesiones/${key}/fotos`, {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ path }),
    });
    const json = await res.json();
    if (!json.ok) { setErrorFoto(json.error); return; }
    await cargarFotos();
  }

  const cargar = useCallback(async () => {
    const res = await fetch(`/api/sesiones/${key}`);
    const json = await res.json();
    if (!json.ok) { setError(json.error); return; }
    setEstado(json.data);
    setError(null);
  }, [key]);

  const cargarAutorizacion = useCallback(async () => {
    const [rp, ra] = await Promise.all([fetch("/api/perfil"), fetch(`/api/autorizaciones?sesion_key=${encodeURIComponent(decodeURIComponent(key))}`)]);
    const [jp, ja] = await Promise.all([rp.json(), ra.json()]);
    if (!jp.ok || !ja.ok) return;
    const mias = (ja.data as { correo: string; estado: string; vence: string | null }[])
      .filter((a) => a.correo === jp.data.correo);
    setAutorizado(mias.some((a) => a.estado === "Autorizada" && a.vence && new Date(a.vence) > new Date()));
    setSolicitudPendiente(mias.some((a) => a.estado === "Pendiente Pastor" || a.estado === "Pendiente Admin"));
  }, [key]);

  useEffect(() => {
    cargar();
    cargarAutorizacion();
    cargarFotos();
  }, [cargar, cargarAutorizacion, cargarFotos]);

  async function pedirAutorizacion() {
    if (!motivo.trim()) { setError("Cuéntanos el motivo para pedir autorización."); return; }
    setEnviandoMotivo(true);
    try {
      const [c, e, ev, f] = decodeURIComponent(key).split("|");
      const res = await fetch("/api/autorizaciones", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ campus: c, encuentro: e, evento: ev, fecha: f, motivo: motivo.trim() }),
      });
      const json = await res.json().catch(() => null);
      if (!json || !json.ok) { setError(json?.error || "No se pudo enviar la solicitud. Intenta de nuevo."); return; }
      setPidiendo(false);
      setMotivo("");
      setError(null);
      await cargarAutorizacion();
    } catch {
      setError("No se pudo enviar la solicitud — revisa tu conexión e intenta de nuevo.");
    } finally {
      setEnviandoMotivo(false);
    }
  }

  // Antes cada click de + / - (o número escrito) esperaba la ida y vuelta
  // al servidor (que además recalcula todo el encuentro con leerSesion())
  // antes de que el número cambiara en pantalla — por eso se sentía lento.
  // Ahora el número cambia al toque (optimista) y el guardado real va por
  // detrás, con debounce por campo para no mandar una request por cada
  // click si la persona suma varias veces seguidas. "mensaje"/"predicador"
  // etc. ya guardan solo al salir del campo (onBlur), así que no necesitan
  // debounce — se mandan de inmediato igual que antes.
  const debounceRef = useRef<Record<string, ReturnType<typeof setTimeout>>>({});

  function aplicarLocal(prev: Estado, campo: string, valor: string | number): Estado {
    if (campo.startsWith("asis_")) {
      const area = campo.slice(5);
      const existe = prev.asistencia.some((a) => a.area === area);
      return {
        ...prev,
        asistencia: existe
          ? prev.asistencia.map((a) => (a.area === area ? { ...a, cantidad: Number(valor) } : a))
          : [...prev.asistencia, { area, cantidad: Number(valor) }],
      };
    }
    if (campo.startsWith("vol_")) {
      const area = campo.slice(4);
      const existe = prev.voluntarios.some((v) => v.area === area);
      return {
        ...prev,
        voluntarios: existe
          ? prev.voluntarios.map((v) => (v.area === area ? { ...v, cantidad: Number(valor) } : v))
          : [...prev.voluntarios, { area, cantidad: Number(valor) }],
      };
    }
    const columna = campo === "aceptaron" ? "aceptaron" : campo === "onAcepto" ? "on_acepto" : campo === "onEspect" ? "on_espect" : campo;
    return { ...prev, sesion: prev.sesion ? { ...prev.sesion, [columna]: valor } : prev.sesion };
  }

  async function guardarCampo(campo: string, valor: string | number) {
    setGuardando(true);
    try {
      const res = await fetch(`/api/sesiones/${key}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ campo, valor }),
      });
      const json = await res.json();
      if (!json.ok) {
        setError(json.error);
        await cargar(); // revierte: trae de vuelta el valor real del servidor
        return;
      }
      setError(null);
    } catch {
      setError("No se pudo guardar — revisa tu conexión.");
      await cargar();
    } finally {
      setGuardando(false);
    }
  }

  function setCampo(campo: string, valor: string | number, inmediato = false) {
    setEstado((prev) => (prev ? aplicarLocal(prev, campo, valor) : prev));
    if (inmediato) {
      guardarCampo(campo, valor);
      return;
    }
    clearTimeout(debounceRef.current[campo]);
    debounceRef.current[campo] = setTimeout(() => guardarCampo(campo, valor), 500);
  }

  /** Dentro del mismo día del encuentro se puede cerrar y reabrir las
   * veces que haga falta (ver auth_mismo_dia en RLS) — pasado ese día, ni
   * este botón ni el resto de los campos se pueden tocar sin una
   * autorización vigente, así que el intento simplemente falla con el
   * error de RLS que ya traduce fromSupabaseError. */
  async function finalizar(valor: boolean) {
    if (!confirm(valor ? "¿Marcar el Reporte de este encuentro como finalizado?" : "¿Reabrir el Reporte para seguir editándolo?")) return;
    const res = await fetch(`/api/sesiones/${key}/finalizar`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ finalizado: valor }),
    });
    const json = await res.json();
    if (!json.ok) { setError(json.error); return; }
    setEstado(json.data);
  }

  /** buildReport() de app.html: el resumen que se compartía por WhatsApp —
   * fecha, modalidad, predicador/mensaje, aceptaron a Jesús, desglose por
   * área de asistencia y de voluntarios, online, líderes y adm. de campus.
   * Ahora se muestra en ModalCompartir (mensaje editable + Cerrar/Copiar +
   * PDF/Excel/correo), igual que la app vieja — antes era navigator.share
   * directo con fallback a portapapeles. */
  function textoReporte() {
    if (!estado) return "";
    const s = estado.sesion;
    const asis = (id: string) => estado.asistencia.find((a) => a.area === id)?.cantidad ?? 0;
    const bebes = asis("bebes") + asis("papas");
    const nombreEnc = encuentro === "Evento Especial" && evento ? evento : encuentro;

    const L: string[] = [];
    L.push(`Reporte Encuentro Campus ${campus}`, "");
    L.push(`*Fecha:* ${fechaCL(fecha)}`);
    L.push(`*Encuentro* ${nombreEnc}`);
    L.push(`*Modalidad:* ${(s?.modalidad ?? "").trim()}`);
    L.push(`*Campus:* ${campus}`, "");
    L.push(`*Predicador:* ${(s?.predicador ?? "").trim()}`);
    L.push(`*Nombre:* ${(s?.mensaje ?? "").trim()}`, "");
    L.push("*Presencial*", `Aceptaron a Jesús: ${s?.aceptaron ?? 0}`, `Total general: ${totAsis + totVol}`, "");
    L.push("*Asistencia*");
    L.push(`- Auditorio: ${asis("auditorio")}`, `- Kids: ${asis("kids")}`, `- Tweens: ${asis("tweens")}`);
    L.push(`- Sala bebe: ${bebes}`);
    L.push(`- Sala sensorial: ${asis("sensorial")}`);
    L.push(`- Cambios: ${asis("cambios")}`, "");
    L.push("*Voluntarios*");
    VOL_IDS.forEach((id) => {
      const cantidad = estado.voluntarios.find((v) => v.area === id)?.cantidad ?? 0;
      L.push(`- ${VOL_LABELS[id] ?? id}: ${cantidad}`);
    });
    L.push("", "_*Online*_", `Aceptaron a Jesús: ${s?.on_acepto ?? 0}`, `Espectadores a la vez: ${s?.on_espect ?? 0}`, "");
    L.push(`*Líderes de voluntarios*: ${(s?.lideres ?? "").trim()}`, "");
    L.push(`*Adm. de Campus*: ${(s?.adm ?? "").trim()}`);
    return L.join("\n");
  }

  if (!estado && !error) return <div className="contenedor">Cargando…</div>;

  const [campus, encuentro, evento, fecha] = decodeURIComponent(key).split("|");
  const equipos = ["", ...equiposVigentes()];
  const totAsis = estado?.asistencia.reduce((s, a) => s + a.cantidad, 0) ?? 0;
  const totVol = estado?.voluntarios.reduce((s, v) => s + v.cantidad, 0) ?? 0;
  // Mismo día del encuentro: libre para editar (abrir/cerrar/reabrir las
  // veces que haga falta). Pasado ese día, hace falta autorización vigente
  // — esto espeja lo que ya exige RLS (auth_mismo_dia/auth_autorizado), así
  // que si algo queda desincronizado, el guardado falla igual del lado
  // del servidor.
  const esHoy = fecha === hoy();
  const bloqueado = !esHoy && !autorizado;

  return (
    <div className="contenedor" style={{ paddingTop: 20 }}>
      <VolverInteligente href="/encuentros" />
      <h1 className="titulo" style={{ fontSize: "1.2rem", margin: "4px 0 0" }}>Reporte</h1>
      <p className="muted" style={{ margin: "2px 0 16px" }}>
        {encuentro} · {campus} · {fechaCL(fecha)}
        {guardando && <span style={{ marginLeft: 8 }}>· guardando…</span>}
      </p>
      {error && <p className="aviso">{error}</p>}
      {!esHoy && autorizado && (
        <p className="ok">Tienes autorización vigente para modificar este encuentro.</p>
      )}
      {!esHoy && !autorizado && !solicitudPendiente && (
        <p className="aviso">Este encuentro es de un día anterior. Pide autorización para modificarlo.</p>
      )}
      {!esHoy && !autorizado && solicitudPendiente && (
        <p className="aviso">Ya pediste autorización para modificar este encuentro — esperando que el Pastor o Soporte la aprueben.</p>
      )}
      {estado && (
        <p className="muted" style={{ fontSize: "0.78rem", margin: "-12px 0 16px" }}>
          {estado.finalizado && estado.aportesFinalizado && estado.checklistFinalizado
            ? "Encuentro cerrado por completo — Reporte, Aportes y Checklist finalizados."
            : `Falta cerrar: ${[!estado.finalizado && "Reporte", !estado.aportesFinalizado && "Aportes", !estado.checklistFinalizado && "Checklist"].filter(Boolean).join(", ")}.`}
        </p>
      )}

      {estado && (
        <>
          <Seccion titulo="Responsable">
            {estado.administracionAsignada.length > 0 ? (
              <ResponsableAdministracion
                administracion={estado.administracionAsignada}
                valor={estado.sesion?.responsable ?? estado.responsable}
                disabled={bloqueado}
                onToggle={(nombres) => setCampo("responsable", nombres.join(" y "), true)}
              />
            ) : (
              <div className="campo">
                <select
                  value={estado.sesion?.responsable ?? estado.responsable}
                  disabled={bloqueado}
                  onChange={(e) => setCampo("responsable", e.target.value, true)}
                >
                  {equiposVigentes().map((eq) => <option key={eq} value={eq}>{eq}</option>)}
                </select>
              </div>
            )}
          </Seccion>

          <Seccion titulo="Datos del reporte">
            <div className="campo">
              <label>Modalidad</label>
              <select
                value={estado.sesion?.modalidad ?? MODALIDADES[0]}
                disabled={bloqueado}
                onChange={(e) => setCampo("modalidad", e.target.value, true)}
              >
                {MODALIDADES.map((m) => <option key={m} value={m}>{m}</option>)}
              </select>
            </div>
            <div className="campo">
              <label>Predicador</label>
              <input
                defaultValue={estado.sesion?.predicador ?? ""}
                placeholder="Nombre del predicador"
                disabled={bloqueado}
                onBlur={(e) => setCampo("predicador", e.target.value, true)}
              />
            </div>
            <div className="campo">
              <label>Nombre del mensaje</label>
              <input
                defaultValue={estado.sesion?.mensaje ?? ""}
                placeholder="Título del mensaje"
                disabled={bloqueado}
                onBlur={(e) => setCampo("mensaje", e.target.value, true)}
              />
            </div>
          </Seccion>

          <Seccion titulo="Presencial">
            <Stepper
              label="Aceptaron a Jesús"
              valor={estado.sesion?.aceptaron ?? 0}
              disabled={bloqueado}
              onChange={(v) => setCampo("aceptaron", v)}
            />
          </Seccion>

          <Seccion titulo="Asistencia" badge={totAsis}>
            {ASIS_IDS.map((id) => {
              const fila = estado.asistencia.find((a) => a.area === id);
              return (
                <Stepper
                  key={id}
                  label={ASIS_LABELS[id] ?? id}
                  valor={fila?.cantidad ?? 0}
                  disabled={bloqueado}
                  onChange={(v) => setCampo(`asis_${id}`, v)}
                />
              );
            })}
          </Seccion>

          <Seccion titulo="Voluntarios" badge={totVol}>
            {VOL_IDS.map((id) => {
              const fila = estado.voluntarios.find((v) => v.area === id);
              return (
                <Stepper
                  key={id}
                  label={VOL_LABELS[id] ?? id}
                  valor={fila?.cantidad ?? 0}
                  disabled={bloqueado}
                  onChange={(v) => setCampo(`vol_${id}`, v)}
                />
              );
            })}
          </Seccion>

          <Seccion titulo="Online">
            <Stepper
              label="Aceptaron a Jesús"
              valor={estado.sesion?.on_acepto ?? 0}
              disabled={bloqueado}
              onChange={(v) => setCampo("onAcepto", v)}
            />
            <Stepper
              label="Espectadores a la vez"
              valor={estado.sesion?.on_espect ?? 0}
              disabled={bloqueado}
              onChange={(v) => setCampo("onEspect", v)}
            />
          </Seccion>

          <div className="tarjeta">
            <div className="campo">
              <label>Líderes de voluntarios</label>
              <input
                defaultValue={estado.sesion?.lideres ?? ""}
                placeholder="Nombres"
                disabled={bloqueado}
                onBlur={(e) => setCampo("lideres", e.target.value, true)}
              />
            </div>
            <div className="campo" style={{ marginBottom: 0 }}>
              <label>Adm. de campus</label>
              <select
                value={estado.sesion?.adm ?? ""}
                disabled={bloqueado}
                onChange={(e) => setCampo("adm", e.target.value, true)}
              >
                {equipos.map((eq) => <option key={eq || "ninguno"} value={eq}>{eq || "Sin asignar"}</option>)}
              </select>
            </div>
          </div>

          <Link href={`/encuentros/${key}/aportes`} className="tarjeta" style={{ display: "flex", alignItems: "center", justifyContent: "space-between", textDecoration: "none", color: "inherit" }}>
            <div>
              <p style={{ margin: 0, fontWeight: 600 }}>Aportes</p>
              <p className="muted" style={{ margin: "2px 0 0", fontSize: "0.8rem" }}>
                {estado.aportes.length} registrado{estado.aportes.length === 1 ? "" : "s"} · ${estado.aportes.reduce((s, a) => s + a.monto, 0).toLocaleString("es-CL")}
              </p>
            </div>
            <span className="muted">›</span>
          </Link>

          <Link href={`/encuentros/${key}/checklist`} className="tarjeta" style={{ display: "flex", alignItems: "center", justifyContent: "space-between", textDecoration: "none", color: "inherit" }}>
            <div>
              <p style={{ margin: 0, fontWeight: 600 }}>Checklist pre encuentro</p>
              <p className="muted" style={{ margin: "2px 0 0", fontSize: "0.8rem" }}>
                {estado.checklistFinalizado ? "Finalizado" : "Pendiente"}
              </p>
            </div>
            <span className="muted">›</span>
          </Link>

          <div className="tarjeta">
            <p style={{ margin: "0 0 10px", fontWeight: 600 }}>Foto del cierre del POS</p>
            {errorFoto && <p className="aviso">{errorFoto}</p>}
            {fotos && fotos.length > 0 && (
              <div style={{ display: "flex", flexWrap: "wrap", gap: 8, marginBottom: 10 }}>
                {fotos.map((f) => (
                  <div key={f.path} style={{ position: "relative" }}>
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={f.url} alt="Cierre" style={{ width: 84, height: 84, objectFit: "cover", borderRadius: 8, border: "1px solid var(--line)" }} loading="lazy" decoding="async" />
                    {!bloqueado && (
                      <button
                        type="button"
                        onClick={() => borrarFoto(f.path)}
                        style={{
                          position: "absolute", top: -6, right: -6, width: 22, height: 22, borderRadius: "50%",
                          border: "none", background: "var(--danger)", color: "#fff", fontSize: "0.7rem", cursor: "pointer",
                        }}
                      >
                        ✕
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}
            {!fotos && <p className="muted" style={{ fontSize: "0.8rem" }}>Cargando fotos…</p>}
            {fotos && fotos.length >= 6 && <p className="muted" style={{ fontSize: "0.78rem" }}>Ya hay 6 fotos (máximo).</p>}
            {fotos && fotos.length < 6 && !bloqueado && (
              <label className="boton-secundario" style={{ display: "inline-block", fontSize: "0.8rem", cursor: "pointer" }}>
                {subiendoFoto ? "Subiendo…" : "+ Agregar foto"}
                <input
                  type="file"
                  accept="image/*"
                  disabled={subiendoFoto}
                  style={{ display: "none" }}
                  onChange={(e) => { const f = e.target.files?.[0]; if (f) subirFoto(f); e.target.value = ""; }}
                />
              </label>
            )}
          </div>

          <div className="tarjeta">
            <div className="fila"><span className="muted">Asistencia</span><span className="num">{totAsis}</span></div>
            <div className="fila"><span className="muted">Voluntarios</span><span className="num">{totVol}</span></div>
            <div className="fila" style={{ fontWeight: 700 }}><span>Total general</span><span className="num">{totAsis + totVol}</span></div>
          </div>

          <div style={{ display: "flex", gap: 8, marginTop: 16, marginBottom: 4 }}>
            <button
              type="button"
              style={{
                flex: 1, background: "var(--ok)", color: "#06281c", border: "none", fontWeight: 700,
                borderRadius: 10, padding: "12px 6px", cursor: "pointer", fontSize: "0.85rem",
              }}
              onClick={() => setCompartiendo(true)}
            >
              Compartir
            </button>
            <button
              type="button"
              disabled={bloqueado}
              onClick={() => finalizar(!estado.finalizado)}
              style={{
                flex: 1, borderRadius: 10, padding: "12px 6px", fontWeight: 700, fontSize: "0.85rem",
                border: "none", cursor: bloqueado ? "default" : "pointer",
                background: estado.finalizado ? "var(--gold-grad)" : "var(--surface-2)",
                color: estado.finalizado ? "var(--accent-ink)" : "var(--ink)",
                opacity: bloqueado ? 0.5 : estado.finalizado ? 1 : 0.9,
                whiteSpace: "pre-line",
              }}
            >
              {estado.finalizado ? <>Reabrir{"\n"}reporte</> : <>Reporte{"\n"}finalizado</>}
            </button>
            <button
              type="button"
              disabled={!bloqueado || solicitudPendiente}
              onClick={() => setPidiendo(true)}
              style={{
                flex: 1, borderRadius: 10, padding: "12px 6px", fontWeight: 600, fontSize: "0.85rem",
                border: "1px solid var(--line)", background: "var(--surface-2)",
                color: bloqueado ? "var(--ink)" : "var(--muted)",
                cursor: bloqueado && !solicitudPendiente ? "pointer" : "default",
                opacity: bloqueado && !solicitudPendiente ? 1 : 0.5,
                whiteSpace: "pre-line",
              }}
            >
              Modificar{"\n"}registro
            </button>
          </div>

          {pidiendo && (
            <div className="tarjeta">
              <p style={{ margin: "0 0 8px", fontWeight: 600 }}>Pedir autorización para modificar</p>
              <div className="campo" style={{ marginBottom: 10 }}>
                <label>Motivo</label>
                <textarea
                  rows={3}
                  value={motivo}
                  maxLength={300}
                  placeholder="¿Qué necesitas corregir y por qué?"
                  onChange={(e) => setMotivo(e.target.value)}
                />
              </div>
              <div style={{ display: "flex", gap: 8 }}>
                <button type="button" className="boton" disabled={enviandoMotivo} onClick={pedirAutorizacion}>
                  Enviar solicitud
                </button>
                <button
                  type="button"
                  style={{ padding: "12px 16px", background: "none", border: "1px solid var(--line)", borderRadius: 10, color: "var(--muted)" }}
                  onClick={() => { setPidiendo(false); setMotivo(""); }}
                >
                  Cancelar
                </button>
              </div>
            </div>
          )}

          <p className="sync-status">
            <span className="punto" />
            Sincronizado · {new Date(estado.sesion?.actualizado ?? Date.now()).toLocaleTimeString("es-CL", { hour: "2-digit", minute: "2-digit", hour12: false })}
          </p>
        </>
      )}

      <ModalCompartir
        abierto={compartiendo}
        onCerrar={() => setCompartiendo(false)}
        titulo="Reporte Encuentro"
        mensajeInicial={textoReporte()}
        nombreArchivo={`encuentro-${key ? decodeURIComponent(key).split("|")[0] : ""}-${key ? decodeURIComponent(key).split("|")[3] : ""}`}
      />
    </div>
  );
}

/**
 * Responsable precargado desde Administración semanal: muestra como chips a
 * los administradores que el pastor de campus asignó para la semana de
 * este encuentro, todos marcados por defecto (así llega "como ya definido"
 * sin que nadie tenga que elegir). Si hay un cambio de última hora, se
 * tocan para marcar/desmarcar — el orden del guardado sigue siempre el de
 * `administracion` para que no "salte" al tocar distintos nombres.
 */
function ResponsableAdministracion({
  administracion, valor, disabled, onToggle,
}: { administracion: string[]; valor: string; disabled?: boolean; onToggle: (nombres: string[]) => void }) {
  const seleccionados = new Set(valor.split(" y ").map((n) => n.trim()).filter(Boolean));
  return (
    <div>
      <p className="muted" style={{ margin: "0 0 8px", fontSize: "0.78rem" }}>
        Precargado desde Administración semanal — toca para ajustar.
      </p>
      <div className="chips">
        {administracion.map((nombre) => {
          const activo = seleccionados.has(nombre);
          return (
            <button
              key={nombre}
              type="button"
              className="chip"
              aria-pressed={activo}
              disabled={disabled}
              onClick={() => {
                const siguiente = new Set(seleccionados);
                if (activo) siguiente.delete(nombre); else siguiente.add(nombre);
                onToggle(administracion.filter((n) => siguiente.has(n)));
              }}
            >
              {nombre}
            </button>
          );
        })}
      </div>
    </div>
  );
}

function Seccion({ titulo, badge, children }: { titulo: string; badge?: number; children: React.ReactNode }) {
  return (
    <div className="tarjeta">
      <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 12 }}>
        <span style={{ width: 7, height: 7, borderRadius: "50%", background: "var(--accent)", flexShrink: 0 }} />
        <span className="muted" style={{ fontSize: "0.72rem", textTransform: "uppercase", letterSpacing: "0.06em", flex: 1 }}>
          {titulo}
        </span>
        {badge != null && <span className="num muted" style={{ fontSize: "0.75rem" }}>{badge}</span>}
      </div>
      {children}
    </div>
  );
}

function Stepper({ label, valor, disabled, onChange }: { label: string; valor: number; disabled?: boolean; onChange: (v: number) => void }) {
  // El número del centro ahora también se puede tocar y escribir directo
  // (antes solo se podía sumar de a uno con los botones − / +). Mientras
  // se está editando se muestra el texto que el usuario va tecleando;
  // al salir del campo (blur) o apretar Enter se redondea y se guarda.
  const [editando, setEditando] = useState(false);
  const [texto, setTexto] = useState(String(valor));

  useEffect(() => {
    if (!editando) setTexto(String(valor));
  }, [valor, editando]);

  function confirmar() {
    const n = Math.max(0, Math.round(Number(texto.replace(",", ".")) || 0));
    setEditando(false);
    if (n !== valor) onChange(n);
    else setTexto(String(valor));
  }

  return (
    <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "8px 0" }}>
      <span style={{ fontSize: "0.9rem" }}>{label}</span>
      <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
        <button
          type="button"
          disabled={disabled || valor <= 0}
          onClick={() => onChange(Math.max(0, valor - 1))}
          style={{
            width: 32, height: 32, borderRadius: 8, border: "1px solid var(--line)",
            background: "var(--surface-2)", color: "var(--ink)", fontSize: "1.1rem", lineHeight: 1, cursor: "pointer",
          }}
        >
          −
        </button>
        <input
          className="num"
          type="text"
          inputMode="numeric"
          disabled={disabled}
          value={texto}
          onFocus={(e) => { setEditando(true); e.target.select(); }}
          onChange={(e) => setTexto(e.target.value.replace(/[^\d]/g, ""))}
          onBlur={confirmar}
          onKeyDown={(e) => { if (e.key === "Enter") e.currentTarget.blur(); }}
          style={{
            width: 36, textAlign: "center", fontWeight: 600, background: "transparent",
            border: "none", borderBottom: "1px solid var(--line)", color: "var(--ink)", fontSize: "1rem",
            padding: "2px 0", fontFamily: "inherit",
          }}
        />
        <button
          type="button"
          disabled={disabled}
          onClick={() => onChange(valor + 1)}
          style={{
            width: 32, height: 32, borderRadius: 8, border: "1px solid var(--line)",
            background: "var(--surface-2)", color: "var(--ink)", fontSize: "1.1rem", lineHeight: 1, cursor: "pointer",
          }}
        >
          +
        </button>
      </div>
    </div>
  );
}
