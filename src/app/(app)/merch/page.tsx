"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useCampus } from "@/lib/campus-context";

type Producto = {
  id: number;
  nombre: string;
  descripcion: string | null;
  precio: number;
  foto_url: string | null;
  fotos: string[] | null;
  stock: number;
  activo: boolean;
};

/** Compatibilidad: productos creados antes de "fotos" solo tienen foto_url. */
function fotosDe(p: Producto): string[] {
  if (p.fotos && p.fotos.length > 0) return p.fotos;
  return p.foto_url ? [p.foto_url] : [];
}

type SolicitudPropia = {
  id: number;
  producto_id: number;
  cantidad: number;
  estado: "Pendiente" | "Reservada" | "Entregada" | "Rechazada" | "Anulada";
  creado_en: string;
};

function clp(n: number): string {
  return n.toLocaleString("es-CL", { style: "currency", currency: "CLP", maximumFractionDigits: 0 });
}

/** Mismo achique que el de la vitrina pública — el comprobante sube como
 * jpeg liviano, no el base64 que ya usan las fotos de producto/perfil. */
async function comprobanteADataUrl(file: File): Promise<string> {
  const bitmap = await createImageBitmap(file);
  const maxLado = 1000;
  const escala = Math.min(1, maxLado / Math.max(bitmap.width, bitmap.height));
  const w = bitmap.width * escala;
  const h = bitmap.height * escala;
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d")!;
  ctx.drawImage(bitmap, 0, 0, w, h);
  return canvas.toDataURL("image/jpeg", 0.75);
}

/**
 * Vitrina del catálogo de Merch: cualquier persona del campus ve los
 * productos con foto/precio/stock y pide comprar — RLS deja ver el
 * catálogo a todos, la solicitud no rebaja stock sola (la API recién lo
 * hace cuando el líder de Merch la marca "Entregada"). Gestionar el
 * catálogo en sí (crear productos, cargar stock, resolver solicitudes,
 * ver el informe de ingresos) vive en /merch/gestionar, espacio propio
 * separado de "Mi equipo" (José, 29-nov: mezclaba las dos cosas).
 */
export default function MerchCatalogoPage() {
  const { campusActivo } = useCampus();
  const [productos, setProductos] = useState<Producto[] | null>(null);
  const [misSolicitudes, setMisSolicitudes] = useState<SolicitudPropia[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [seleccionado, setSeleccionado] = useState<Producto | null>(null);
  // number | "": en el input se permite dejarlo vacío mientras se escribe
  // (p.ej. borrar "1" para tipear "2") — si se fuerza a 1 en cada tecla,
  // nunca se puede borrar para reemplazar el valor. Se recorta a un
  // entero válido entre 1 y el stock recién al salir del campo o al
  // enviar la solicitud.
  const [cantidad, setCantidad] = useState<number | "">(1);
  const cantidadValida = Math.max(1, Math.min(seleccionado?.stock ?? 1, Number(cantidad) || 1));
  const [metodoPago, setMetodoPago] = useState<"Transferencia" | "Presencial">("Transferencia");
  const [datosTransferencia, setDatosTransferencia] = useState<string | null>(null);
  const [comprobante, setComprobante] = useState<string | undefined>(undefined);
  const [nota, setNota] = useState("");
  const [enviando, setEnviando] = useState(false);
  const [puedeGestionar, setPuedeGestionar] = useState(false);

  const cargar = useCallback(async () => {
    const [rProd, rMias, rPerfil, rConfig] = await Promise.all([
      fetch(`/api/merch/productos?campus=${encodeURIComponent(campusActivo)}&activos=1`),
      // Solo Pendiente/Entregada: una vez Rechazada ya no hay nada por
      // hacer con ella, así que no tiene por qué seguir en "Mis solicitudes"
      // (José, 29-nov: "aún sale rechazada" — mismo criterio ya aplicado al
      // panel de polera/polerón).
      fetch(`/api/merch/producto-solicitudes?campus=${encodeURIComponent(campusActivo)}&propias=1&estado=Pendiente,Reservada,Entregada`),
      fetch("/api/perfil"),
      fetch(`/api/merch/config?campus=${encodeURIComponent(campusActivo)}`),
    ]);
    const [jProd, jMias, jPerfil, jConfig] = await Promise.all([rProd.json(), rMias.json(), rPerfil.json(), rConfig.json()]);
    if (jProd.ok) setProductos(jProd.data);
    if (jMias.ok) setMisSolicitudes(jMias.data);
    if (jConfig.ok) setDatosTransferencia(jConfig.data.datos_transferencia ?? null);
    if (jPerfil.ok) {
      const p = jPerfil.data as { roles: string[]; areas: string[]; sirve: string[] };
      // Ojo: NO es esFin() (eso incluiría a cualquier Administrador, sea
      // cual sea su área). José (27-11): un Administrador que no
      // sirve/lidera en Merch no debe ver este botón — caso detectado en
      // el perfil de Aline (Administrador + Líder de Conexión, sirve en
      // Worship). Visión total (auditar sin ser el responsable) solo para
      // Pastor*/Admin app — José (28-11): Ministro NO entra acá; si un
      // Ministro gestiona Merch es porque además es su líder/responsable
      // de área (areas/sirve), como Jennifer (Ministra Y líder de Merch).
      const esPastor = p.roles.some((r) => ["Pastor principal", "Pastor de campus", "Pastor"].includes(r));
      const esAdminApp = p.roles.includes("Admin app");
      setPuedeGestionar(esPastor || esAdminApp || p.areas.includes("Merch") || p.sirve.includes("Merch"));
    }
  }, [campusActivo]);

  useEffect(() => {
    cargar();
  }, [cargar]);

  function abrirSolicitud(p: Producto) {
    setSeleccionado(p);
    setCantidad(1);
    setMetodoPago("Transferencia");
    setComprobante(undefined);
    setNota("");
    setError(null);
  }

  async function confirmarSolicitud() {
    if (!seleccionado) return;
    setEnviando(true);
    setError(null);
    const res = await fetch("/api/merch/producto-solicitudes", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        campus: campusActivo,
        producto_id: seleccionado.id,
        cantidad: cantidadValida,
        metodo_pago: metodoPago,
        comprobante,
        nota: nota || undefined,
      }),
    });
    const json = await res.json();
    setEnviando(false);
    if (!json.ok) { setError(json.error); return; }
    setSeleccionado(null);
    await cargar();
  }

  return (
    <div className="contenedor" style={{ paddingTop: 24 }}>
      <div style={{ display: "flex", alignItems: "baseline", gap: 8, marginBottom: 10 }}>
        <h1 className="titulo" style={{ fontSize: "1.3rem", margin: 0 }}>Catálogo Merch</h1>
      </div>
      <p className="muted" style={{ marginTop: 0, marginBottom: puedeGestionar ? 10 : 20, fontSize: "0.85rem" }}>{campusActivo}</p>

      {puedeGestionar && (
        <Link
          href="/merch/gestionar"
          className="boton"
          style={{
            display: "flex", alignItems: "center", justifyContent: "center", gap: 8,
            textDecoration: "none", marginBottom: 20,
          }}
        >
          Gestionar: cargar productos y resolver solicitudes ›
        </Link>
      )}

      {error && <p className="aviso">{error}</p>}

      {productos === null && <p className="muted">Cargando…</p>}
      {productos?.length === 0 && <p className="muted">Todavía no hay productos cargados en el catálogo.</p>}

      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(140px, 1fr))", gap: 12 }}>
        {productos?.map((p) => {
          const agotado = p.stock <= 0;
          const pocoStock = !agotado && p.stock <= 3;
          return (
            <button
              key={p.id}
              type="button"
              className="tarjeta"
              onClick={() => !agotado && abrirSolicitud(p)}
              disabled={agotado}
              style={{
                display: "flex", flexDirection: "column", gap: 6, padding: 10, textAlign: "left",
                cursor: agotado ? "default" : "pointer", opacity: agotado ? 0.55 : 1,
              }}
            >
              <div
                style={{
                  width: "100%", aspectRatio: "1", borderRadius: 8, overflow: "hidden",
                  background: "var(--surface-2)", display: "flex", alignItems: "center", justifyContent: "center",
                }}
              >
                {fotosDe(p)[0] ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={fotosDe(p)[0]} alt="" style={{ width: "100%", height: "100%", objectFit: "cover" }} />
                ) : (
                  <span className="muted" style={{ fontSize: "0.75rem" }}>Sin foto</span>
                )}
              </div>
              <b style={{ fontSize: "0.88rem", lineHeight: 1.2 }}>{p.nombre}</b>
              {p.descripcion && <span className="muted" style={{ fontSize: "0.76rem", lineHeight: 1.25 }}>{p.descripcion}</span>}
              <span style={{ fontSize: "0.88rem", fontWeight: 700, color: "var(--gold)" }}>{clp(p.precio)}</span>
              {agotado ? (
                <span className="chip" style={{ fontSize: "0.7rem", padding: "2px 8px", minHeight: "auto", alignSelf: "flex-start" }}>Agotado</span>
              ) : pocoStock ? (
                <span className="chip" style={{ fontSize: "0.7rem", padding: "2px 8px", minHeight: "auto", alignSelf: "flex-start" }}>
                  Quedan {p.stock}
                </span>
              ) : (
                <span className="muted" style={{ fontSize: "0.75rem" }}>Stock: {p.stock}</span>
              )}
            </button>
          );
        })}
      </div>

      {misSolicitudes && misSolicitudes.length > 0 && (
        <div style={{ marginTop: 20 }}>
          <p className="muted" style={{ fontSize: "0.82rem", marginBottom: 8 }}>Mis solicitudes</p>
          {misSolicitudes.map((s) => {
            const prod = productos?.find((p) => p.id === s.producto_id);
            return (
              <div key={s.id} className="eco-row">
                <div>
                  <b>{prod?.nombre ?? "Producto"}</b>
                  <small>Cantidad: {s.cantidad}</small>
                </div>
                <span className={`eco-badge ${s.estado === "Entregada" ? "ok" : s.estado === "Rechazada" ? "bad" : "warn"}`}>
                  {s.estado}
                </span>
              </div>
            );
          })}
        </div>
      )}

      {seleccionado && (
        <div className="hoja-fondo" onClick={() => setSeleccionado(null)}>
          <div
            className="tarjeta stack hoja-cuerpo"
            style={{ borderRadius: "16px 16px 0 0", margin: 0 }}
            onClick={(e) => e.stopPropagation()}
          >
            <b>{seleccionado.nombre}</b>
            {fotosDe(seleccionado).length > 0 && (
              <div style={{ display: "flex", gap: 8, overflowX: "auto" }}>
                {fotosDe(seleccionado).map((foto, i) => (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img key={i} src={foto} alt="" style={{ width: 90, height: 90, borderRadius: 8, objectFit: "cover", flexShrink: 0 }} />
                ))}
              </div>
            )}
            <p className="muted" style={{ margin: 0 }}>{clp(seleccionado.precio)} · quedan {seleccionado.stock}</p>
            {error && <p className="aviso">{error}</p>}
            <div className="campo">
              <label>Cantidad</label>
              <input
                type="number" min={1} max={seleccionado.stock} value={cantidad}
                onChange={(e) => setCantidad(e.target.value === "" ? "" : Number(e.target.value))}
                onBlur={() => setCantidad(cantidadValida)}
              />
            </div>
            <div className="campo">
              <label>Método de pago</label>
              <select value={metodoPago} onChange={(e) => setMetodoPago(e.target.value as "Transferencia" | "Presencial")}>
                <option value="Transferencia">Transferencia</option>
                <option value="Presencial">Presencial (pago al retirar)</option>
              </select>
            </div>
            {metodoPago === "Transferencia" && (
              <div className="tarjeta" style={{ padding: 10, fontSize: "0.82rem" }}>
                {datosTransferencia ? (
                  <>
                    <p className="muted" style={{ margin: "0 0 6px" }}>Datos para transferir:</p>
                    <p style={{ margin: 0, whiteSpace: "pre-wrap" }}>{datosTransferencia}</p>
                  </>
                ) : (
                  <p className="muted" style={{ margin: 0 }}>Te van a compartir los datos de la cuenta al confirmar tu solicitud.</p>
                )}
                <label className="boton-secundario" style={{ display: "inline-block", width: "auto", fontSize: "0.78rem", marginTop: 8, cursor: "pointer" }}>
                  {comprobante ? "Comprobante adjunto ✓" : "Adjuntar comprobante (opcional)"}
                  <input type="file" accept="image/*" style={{ display: "none" }} onChange={async (e) => { const f = e.target.files?.[0]; if (f) setComprobante(await comprobanteADataUrl(f)); e.target.value = ""; }} />
                </label>
              </div>
            )}
            <div className="campo">
              <label>Nota (opcional)</label>
              <input value={nota} onChange={(e) => setNota(e.target.value)} placeholder="Ej: paso a buscarlo el domingo" />
            </div>
            <p className="muted" style={{ fontSize: "0.78rem", margin: 0 }}>
              Total: <b>{clp(seleccionado.precio * cantidadValida)}</b> — queda pendiente hasta que el líder de Merch confirme la entrega.
            </p>
            <div style={{ display: "flex", gap: 8 }}>
              <button className="boton-secundario" onClick={() => setSeleccionado(null)} disabled={enviando}>Cancelar</button>
              <button className="boton" onClick={confirmarSolicitud} disabled={enviando}>
                {enviando ? "Enviando…" : "Solicitar compra"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
