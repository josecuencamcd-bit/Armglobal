"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useCampus } from "@/lib/campus-context";

type Variante = { id: number; tipo: string; talla: string; color: string; stock: number };

type Producto = {
  id: number;
  nombre: string;
  descripcion: string | null;
  precio: number;
  foto_url: string | null;
  fotos: string[] | null;
  stock: number;
  activo: boolean;
  variantes: Variante[];
};

/** Un ítem del carrito: un producto (con su talla/color si corresponde) y
 * la cantidad elegida — igual que en /vitrina, para no tener que llenar
 * método de pago/comprobante producto por producto (José, 29-nov: "y desde
 * la app que permita hacer lo mismo, de hecho que así sea el flujo"). */
type ItemCarrito = {
  key: string;
  productoId: number;
  varianteId?: number;
  nombre: string;
  varianteLabel?: string;
  precio: number;
  cantidad: number;
  stockDisponible: number;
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
 * productos con foto/precio/stock y arma un carrito con varios productos
 * (cada uno con su talla/color si es Vestuario) antes de pagar todo junto
 * — mismo flujo que el link público /vitrina (José, 29-nov: "así evitamos
 * que cada vez que seleccione un producto tenga que llenar sus datos").
 * La solicitud no rebaja stock sola (la API recién lo hace cuando el líder
 * de Merch la marca "Entregada"). Gestionar el catálogo en sí (crear
 * productos, cargar stock, resolver solicitudes, ver el informe de
 * ingresos) vive en /merch/gestionar, espacio propio separado de "Mi
 * equipo" (José, 29-nov: mezclaba las dos cosas).
 */
export default function MerchCatalogoPage() {
  const { campusActivo } = useCampus();
  const [productos, setProductos] = useState<Producto[] | null>(null);
  const [misSolicitudes, setMisSolicitudes] = useState<SolicitudPropia[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [datosTransferencia, setDatosTransferencia] = useState<string | null>(null);
  const [puedeGestionar, setPuedeGestionar] = useState(false);

  // Carrito.
  const [carrito, setCarrito] = useState<ItemCarrito[]>([]);
  const [carritoAbierto, setCarritoAbierto] = useState(false);
  const totalItems = carrito.reduce((acc, it) => acc + it.cantidad, 0);
  const totalCarrito = carrito.reduce((acc, it) => acc + it.precio * it.cantidad, 0);

  // Ficha de un producto: elegir talla/color y cantidad antes de agregarlo.
  const [seleccionado, setSeleccionado] = useState<Producto | null>(null);
  const [varianteId, setVarianteId] = useState<number | "">("");
  // number | "": permite dejar el campo vacío mientras se escribe.
  const [cantidad, setCantidad] = useState<number | "">(1);
  const [agregado, setAgregado] = useState(false);

  // Pago — una sola vez, para todo el carrito.
  const [checkoutAbierto, setCheckoutAbierto] = useState(false);
  const [metodoPago, setMetodoPago] = useState<"Transferencia" | "Presencial">("Transferencia");
  const [comprobante, setComprobante] = useState<string | undefined>(undefined);
  const [nota, setNota] = useState("");
  const [enviando, setEnviando] = useState(false);
  const [enviado, setEnviado] = useState(false);
  const [errorCheckout, setErrorCheckout] = useState<string | null>(null);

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

  function abrir(p: Producto) {
    setSeleccionado(p);
    setVarianteId(p.variantes.find((v) => v.stock > 0)?.id ?? "");
    setCantidad(1);
    setAgregado(false);
    setError(null);
  }

  function agregarAlCarrito() {
    if (!seleccionado) return;
    if (seleccionado.variantes.length > 0 && !varianteId) {
      setError("Elige una talla y color.");
      return;
    }
    const cantidadValida = Math.max(1, Number(cantidad) || 1);
    const variante = seleccionado.variantes.find((v) => v.id === varianteId);
    const key = `${seleccionado.id}-${varianteId || "x"}`;
    const stockDisponible = variante ? variante.stock : seleccionado.stock;
    setCarrito((prev) => {
      const yaEsta = prev.find((it) => it.key === key);
      if (yaEsta) {
        const nuevaCantidad = Math.min(stockDisponible, yaEsta.cantidad + cantidadValida);
        return prev.map((it) => (it.key === key ? { ...it, cantidad: nuevaCantidad } : it));
      }
      return [
        ...prev,
        {
          key, productoId: seleccionado.id, varianteId: variante?.id, nombre: seleccionado.nombre,
          varianteLabel: variante ? `${variante.tipo} · ${variante.talla}${variante.color ? ` · ${variante.color}` : ""}` : undefined,
          precio: seleccionado.precio, cantidad: cantidadValida, stockDisponible,
        },
      ];
    });
    setAgregado(true);
    setError(null);
  }

  function cambiarCantidadCarrito(key: string, delta: number) {
    setCarrito((prev) =>
      prev
        .map((it) => (it.key === key ? { ...it, cantidad: Math.max(0, Math.min(it.stockDisponible, it.cantidad + delta)) } : it))
        .filter((it) => it.cantidad > 0)
    );
  }

  function quitarDelCarrito(key: string) {
    setCarrito((prev) => prev.filter((it) => it.key !== key));
  }

  function abrirCheckout() {
    setCarritoAbierto(false);
    setCheckoutAbierto(true);
    setEnviado(false);
    setErrorCheckout(null);
  }

  async function confirmarPedido() {
    if (carrito.length === 0) return;
    setEnviando(true);
    setErrorCheckout(null);
    const res = await fetch("/api/merch/producto-solicitudes/carrito", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        campus: campusActivo,
        items: carrito.map((it) => ({ producto_id: it.productoId, variante_id: it.varianteId, cantidad: it.cantidad })),
        metodo_pago: metodoPago, comprobante, nota: nota || undefined,
      }),
    });
    const json = await res.json();
    setEnviando(false);
    if (!json.ok) { setErrorCheckout(json.error); return; }
    setEnviado(true);
    setCarrito([]);
    await cargar();
  }

  return (
    <div className="contenedor" style={{ paddingTop: 24, paddingBottom: carrito.length > 0 ? 90 : 24 }}>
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

      {error && !seleccionado && <p className="aviso">{error}</p>}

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
              onClick={() => !agotado && abrir(p)}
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
                  <img src={fotosDe(p)[0]} alt="" style={{ width: "100%", height: "100%", objectFit: "cover" }} loading="lazy" decoding="async" />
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

      {/* Barra flotante del carrito — aparece apenas hay algo agregado. */}
      {carrito.length > 0 && !seleccionado && !carritoAbierto && !checkoutAbierto && (
        <button
          type="button" onClick={() => setCarritoAbierto(true)}
          style={{
            position: "fixed", left: 12, right: 12, bottom: 12, maxWidth: 560, margin: "0 auto", zIndex: 40,
            display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10,
            background: "var(--ink)", color: "var(--fondo)", border: "none", borderRadius: 14,
            padding: "12px 16px", cursor: "pointer", boxShadow: "0 6px 20px rgba(0,0,0,0.35)",
          }}
        >
          <span>🛒 {totalItems} producto{totalItems === 1 ? "" : "s"}</span>
          <span style={{ fontWeight: 700 }}>{clp(totalCarrito)} · Ver carrito ›</span>
        </button>
      )}

      {/* Ficha del producto: elegir talla/color y cantidad, agregar al carrito. */}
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
                  <img key={i} src={foto} alt="" style={{ width: 90, height: 90, borderRadius: 8, objectFit: "cover", flexShrink: 0 }} loading="lazy" decoding="async" />
                ))}
              </div>
            )}
            {seleccionado.descripcion && <p className="muted" style={{ margin: 0 }}>{seleccionado.descripcion}</p>}
            <p className="muted" style={{ margin: 0 }}>
              {clp(seleccionado.precio)}
              {seleccionado.variantes.length === 0 && ` · quedan ${seleccionado.stock}`}
            </p>
            {error && <p className="aviso">{error}</p>}
            {seleccionado.variantes.length > 0 && (
              <div className="campo">
                <label>Talla / color</label>
                <select value={varianteId} onChange={(e) => { setVarianteId(Number(e.target.value)); setAgregado(false); }}>
                  {seleccionado.variantes.map((v) => (
                    <option key={v.id} value={v.id} disabled={v.stock <= 0}>
                      {v.tipo} · {v.talla}{v.color ? ` · ${v.color}` : ""} — {v.stock <= 0 ? "agotado" : `quedan ${v.stock}`}
                    </option>
                  ))}
                </select>
              </div>
            )}
            <div className="campo">
              <label>Cantidad</label>
              {(() => {
                const tope = seleccionado.variantes.length > 0
                  ? (seleccionado.variantes.find((v) => v.id === varianteId)?.stock ?? 1)
                  : seleccionado.stock;
                return (
                  <input
                    type="number" min={1} max={tope} value={cantidad}
                    onChange={(e) => { setCantidad(e.target.value === "" ? "" : Number(e.target.value)); setAgregado(false); }}
                    onBlur={() => setCantidad(Math.max(1, Math.min(tope, Number(cantidad) || 1)))}
                  />
                );
              })()}
            </div>
            <div style={{ display: "flex", gap: 8 }}>
              <button className="boton-secundario" onClick={() => setSeleccionado(null)}>{agregado ? "Volver al catálogo" : "Cancelar"}</button>
              <button className="boton" onClick={agregarAlCarrito}>{agregado ? "Agregado ✓ — agregar más" : "Agregar al carrito"}</button>
            </div>
            {carrito.length > 0 && (
              <button
                type="button" className="muted" style={{ background: "none", border: "none", padding: 0, cursor: "pointer", fontSize: "0.82rem", textDecoration: "underline" }}
                onClick={() => { setSeleccionado(null); setCarritoAbierto(true); }}
              >
                Ver carrito ({totalItems})
              </button>
            )}
          </div>
        </div>
      )}

      {/* Carrito: revisar/ajustar cantidades antes de pasar al pago. */}
      {carritoAbierto && (
        <div className="hoja-fondo" onClick={() => setCarritoAbierto(false)}>
          <div className="tarjeta stack hoja-cuerpo" style={{ borderRadius: "16px 16px 0 0", margin: 0 }} onClick={(e) => e.stopPropagation()}>
            <b>Tu carrito</b>
            {carrito.length === 0 ? (
              <p className="muted" style={{ margin: 0 }}>No has agregado nada todavía.</p>
            ) : (
              <>
                {carrito.map((it) => (
                  <div key={it.key} style={{ display: "flex", alignItems: "center", gap: 8, borderTop: "1px solid var(--line)", paddingTop: 8 }}>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <b style={{ fontSize: "0.86rem" }}>{it.nombre}</b>
                      {it.varianteLabel && <div className="muted" style={{ fontSize: "0.76rem" }}>{it.varianteLabel}</div>}
                      <div className="muted" style={{ fontSize: "0.76rem" }}>{clp(it.precio)} c/u</div>
                    </div>
                    <button type="button" className="boton-secundario" style={{ width: 28, padding: 0, fontSize: "0.9rem" }} onClick={() => cambiarCantidadCarrito(it.key, -1)}>−</button>
                    <span style={{ minWidth: 20, textAlign: "center", fontSize: "0.86rem" }}>{it.cantidad}</span>
                    <button type="button" className="boton-secundario" style={{ width: 28, padding: 0, fontSize: "0.9rem" }} disabled={it.cantidad >= it.stockDisponible} onClick={() => cambiarCantidadCarrito(it.key, 1)}>+</button>
                    <button type="button" className="muted" style={{ background: "none", border: "none", padding: "0 0 0 4px", cursor: "pointer", fontSize: "0.95rem" }} onClick={() => quitarDelCarrito(it.key)}>×</button>
                  </div>
                ))}
                <p style={{ margin: 0, fontSize: "0.92rem" }}>Total: <b>{clp(totalCarrito)}</b></p>
              </>
            )}
            <div style={{ display: "flex", gap: 8 }}>
              <button className="boton-secundario" onClick={() => setCarritoAbierto(false)}>Seguir comprando</button>
              {carrito.length > 0 && <button className="boton" onClick={abrirCheckout}>Continuar con el pago</button>}
            </div>
          </div>
        </div>
      )}

      {/* Pago — una sola vez, para todo el carrito. */}
      {checkoutAbierto && (
        <div className="hoja-fondo" onClick={() => !enviado && setCheckoutAbierto(false)}>
          <div className="tarjeta stack hoja-cuerpo" style={{ borderRadius: "16px 16px 0 0", margin: 0 }} onClick={(e) => e.stopPropagation()}>
            {enviado ? (
              <>
                <b>¡Listo!</b>
                <p className="muted" style={{ margin: 0 }}>Tu pedido quedó registrado — queda pendiente hasta que el líder de Merch confirme la entrega.</p>
                <button className="boton" onClick={() => setCheckoutAbierto(false)}>Volver al catálogo</button>
              </>
            ) : (
              <>
                <b>Confirmar pedido</b>
                <p className="muted" style={{ margin: 0, fontSize: "0.82rem" }}>{totalItems} producto{totalItems === 1 ? "" : "s"} · Total {clp(totalCarrito)}</p>
                {errorCheckout && <p className="aviso">{errorCheckout}</p>}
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
                      <p className="muted" style={{ margin: 0 }}>Te van a compartir los datos de la cuenta al confirmar tu pedido.</p>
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
                  Total: <b>{clp(totalCarrito)}</b> — queda pendiente hasta que el líder de Merch confirme la entrega.
                </p>
                <div style={{ display: "flex", gap: 8 }}>
                  <button className="boton-secundario" onClick={() => setCheckoutAbierto(false)} disabled={enviando}>Volver al carrito</button>
                  <button className="boton" onClick={confirmarPedido} disabled={enviando}>{enviando ? "Enviando…" : "Confirmar pedido"}</button>
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
