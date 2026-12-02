"use client";

import { useEffect, useState, Suspense } from "react";
import { useSearchParams } from "next/navigation";
import Image from "next/image";
import "./vitrina.css";

type Variante = { id: number; tipo: string; talla: string; color: string; stock: number };

type Producto = {
  id: number;
  nombre: string;
  descripcion: string | null;
  precio: number;
  foto_url: string | null;
  fotos: string[] | null;
  stock: number;
  variantes: Variante[];
};

/** Un ítem del carrito: un producto (con su talla/color si corresponde) y
 * la cantidad elegida. `key` identifica la combinación producto+variante
 * para poder sumar cantidades si se agrega dos veces lo mismo. */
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

function clp(n: number): string {
  return n.toLocaleString("es-CL", { style: "currency", currency: "CLP", maximumFractionDigits: 0 });
}

/** Comprime la foto del comprobante a jpeg liviano antes de mandarla (mismo
 * tope de 8MB base64 que acepta subirFotoJpeg, pero la achicamos para que
 * suba rápido desde el celular de alguien sin la app). */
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

function VitrinaPublica() {
  const params = useSearchParams();
  const campus = params.get("campus");

  const [productos, setProductos] = useState<Producto[] | null>(null);
  const [datosTransferencia, setDatosTransferencia] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Carrito: elegir varios productos y pagar todo junto al final (José,
  // 29-nov: "la persona selecciona y luego en el carrito llega el momento
  // de pago hay llena todos los datos, así evitamos que cada vez que
  // selecione un producto tenga que llenar sus datos").
  const [carrito, setCarrito] = useState<ItemCarrito[]>([]);
  const [carritoAbierto, setCarritoAbierto] = useState(false);
  const totalItems = carrito.reduce((acc, it) => acc + it.cantidad, 0);
  const totalCarrito = carrito.reduce((acc, it) => acc + it.precio * it.cantidad, 0);

  // Ficha de un producto: elegir talla/color y cantidad antes de agregarlo.
  const [seleccionado, setSeleccionado] = useState<Producto | null>(null);
  const [varianteId, setVarianteId] = useState<number | "">("");
  const [cantidad, setCantidad] = useState(1);
  const [agregado, setAgregado] = useState(false);

  // Datos del comprador — se piden UNA sola vez, al confirmar el carrito.
  const [checkoutAbierto, setCheckoutAbierto] = useState(false);
  const [nombre, setNombre] = useState("");
  const [telefono, setTelefono] = useState("");
  const [correo, setCorreo] = useState("");
  const [metodoPago, setMetodoPago] = useState<"Transferencia" | "Presencial">("Transferencia");
  const [comprobante, setComprobante] = useState<string | undefined>(undefined);
  const [nota, setNota] = useState("");
  const [enviando, setEnviando] = useState(false);
  const [enviado, setEnviado] = useState(false);
  const [errorCheckout, setErrorCheckout] = useState<string | null>(null);

  useEffect(() => {
    if (!campus) return;
    fetch(`/api/vitrina/productos?campus=${encodeURIComponent(campus)}`)
      .then((r) => r.json())
      .then((json) => {
        if (!json.ok) { setError(json.error); return; }
        setProductos(json.data.productos);
        setDatosTransferencia(json.data.datosTransferencia);
      })
      .catch(() => setError("No se pudo cargar el catálogo."));
  }, [campus]);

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
    const variante = seleccionado.variantes.find((v) => v.id === varianteId);
    const key = `${seleccionado.id}-${varianteId || "x"}`;
    const stockDisponible = variante ? variante.stock : seleccionado.stock;
    setCarrito((prev) => {
      const yaEsta = prev.find((it) => it.key === key);
      if (yaEsta) {
        const nuevaCantidad = Math.min(stockDisponible, yaEsta.cantidad + cantidad);
        return prev.map((it) => (it.key === key ? { ...it, cantidad: nuevaCantidad } : it));
      }
      return [
        ...prev,
        {
          key, productoId: seleccionado.id, varianteId: variante?.id, nombre: seleccionado.nombre,
          varianteLabel: variante ? `${variante.tipo} · ${variante.talla}${variante.color ? ` · ${variante.color}` : ""}` : undefined,
          precio: seleccionado.precio, cantidad, stockDisponible,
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
    if (!campus || carrito.length === 0) return;
    if (!nombre.trim() || !telefono.trim() || !correo.trim()) {
      setErrorCheckout("Deja tu nombre, teléfono y correo.");
      return;
    }
    setEnviando(true);
    setErrorCheckout(null);
    const res = await fetch("/api/vitrina/solicitudes/carrito", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        campus,
        items: carrito.map((it) => ({ producto_id: it.productoId, variante_id: it.varianteId, cantidad: it.cantidad })),
        nombre, telefono, correo, metodo_pago: metodoPago, comprobante, nota: nota || undefined,
      }),
    });
    const json = await res.json();
    setEnviando(false);
    if (!json.ok) { setErrorCheckout(json.error); return; }
    setEnviado(true);
    setCarrito([]);
  }

  if (!campus) {
    return (
      <div className="vit-pagina">
        <div className="vit-contenido" style={{ paddingTop: 40, textAlign: "center" }}>
          <p className="vit-aviso">Este link no indica el campus. Pide el link correcto a quien te lo compartió.</p>
        </div>
      </div>
    );
  }

  return (
    <div className="vit-pagina" style={{ paddingBottom: carrito.length > 0 ? 100 : 32 }}>
      <header className="vit-cabecera">
        <span className="vit-eyebrow">Catálogo oficial · {campus}</span>
        <h1 className="vit-titulo">Catálogo Merch</h1>
        <p className="vit-subtitulo">Elige lo que quieras y retira en tu campus.</p>
      </header>

      <div className="vit-contenido">
        {error && !seleccionado && <p className="vit-aviso">{error}</p>}
        {productos === null && !error && <p className="vit-muted">Cargando…</p>}
        {productos?.length === 0 && <p className="vit-muted">Todavía no hay productos cargados en el catálogo.</p>}

        <div className="vit-grid">
          {productos?.map((p) => {
            const agotado = p.stock <= 0;
            return (
              <button
                key={p.id} type="button" className="vit-tarjeta" onClick={() => !agotado && abrir(p)} disabled={agotado}
              >
                <div className="vit-foto">
                  {fotosDe(p)[0] ? (
                    <Image src={fotosDe(p)[0]} alt="" fill sizes="(max-width: 480px) 45vw, 220px" style={{ objectFit: "cover" }} />
                  ) : (
                    <span className="vit-foto-vacia">Sin foto</span>
                  )}
                </div>
                <b className="vit-nombre">{p.nombre}</b>
                {p.descripcion && <span className="vit-descripcion">{p.descripcion}</span>}
                <span className="vit-precio">{clp(p.precio)}</span>
                {agotado ? (
                  <span className="vit-chip vit-chip--agotado">Agotado</span>
                ) : p.stock <= 3 ? (
                  <span className="vit-chip vit-chip--bajo">Quedan {p.stock}</span>
                ) : (
                  <span className="vit-chip">Disponible</span>
                )}
              </button>
            );
          })}
        </div>
      </div>

      {/* Barra flotante del carrito — aparece apenas hay algo agregado. */}
      {carrito.length > 0 && !seleccionado && !carritoAbierto && !checkoutAbierto && (
        <button type="button" className="vit-barra-carrito" onClick={() => setCarritoAbierto(true)}>
          <span>{totalItems} producto{totalItems === 1 ? "" : "s"}</span>
          <b>{clp(totalCarrito)} · Ver carrito ›</b>
        </button>
      )}

      {/* Ficha del producto: elegir talla/color y cantidad, agregar al carrito. */}
      {seleccionado && (
        <div className="vit-overlay" onClick={() => setSeleccionado(null)}>
          <div className="vit-hoja" onClick={(e) => e.stopPropagation()}>
            <b>{seleccionado.nombre}</b>
            {fotosDe(seleccionado).length > 0 && (
              <div className="vit-fotos-fila">
                {fotosDe(seleccionado).map((foto, i) => (
                  <Image key={i} src={foto} alt="" width={90} height={90} style={{ objectFit: "cover", flexShrink: 0 }} />
                ))}
              </div>
            )}
            {seleccionado.descripcion && <p className="vit-muted" style={{ margin: 0 }}>{seleccionado.descripcion}</p>}
            <p style={{ margin: 0, fontWeight: 700 }}>
              {clp(seleccionado.precio)}
              {seleccionado.variantes.length === 0 && <span className="vit-muted" style={{ fontWeight: 400 }}> · quedan {seleccionado.stock}</span>}
            </p>
            {error && <p className="vit-aviso">{error}</p>}
            {seleccionado.variantes.length > 0 && (
              <div className="vit-campo">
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
            <div className="vit-campo">
              <label>Cantidad</label>
              {(() => {
                const tope = seleccionado.variantes.length > 0
                  ? (seleccionado.variantes.find((v) => v.id === varianteId)?.stock ?? 1)
                  : seleccionado.stock;
                return (
                  <input type="number" min={1} max={tope} value={cantidad} onChange={(e) => { setCantidad(Math.max(1, Math.min(tope, Number(e.target.value) || 1))); setAgregado(false); }} />
                );
              })()}
            </div>
            <div className="vit-fila-acciones">
              <button className="vit-boton-secundario" onClick={() => setSeleccionado(null)}>{agregado ? "Volver al catálogo" : "Cancelar"}</button>
              <button className="vit-boton" onClick={agregarAlCarrito}>{agregado ? "Agregado ✓ — agregar más" : "Agregar al carrito"}</button>
            </div>
            {carrito.length > 0 && (
              <button
                type="button" className="vit-boton-texto"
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
        <div className="vit-overlay" onClick={() => setCarritoAbierto(false)}>
          <div className="vit-hoja" onClick={(e) => e.stopPropagation()}>
            <b>Tu carrito</b>
            {carrito.length === 0 ? (
              <p className="vit-muted" style={{ margin: 0 }}>No has agregado nada todavía.</p>
            ) : (
              <>
                {carrito.map((it) => (
                  <div key={it.key} className="vit-item-carrito">
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <b style={{ fontSize: "0.9rem", fontWeight: 600 }}>{it.nombre}</b>
                      {it.varianteLabel && <div className="vit-muted" style={{ fontSize: "0.78rem" }}>{it.varianteLabel}</div>}
                      <div className="vit-muted" style={{ fontSize: "0.78rem" }}>{clp(it.precio)} c/u</div>
                    </div>
                    <button type="button" className="vit-cantidad-btn" onClick={() => cambiarCantidadCarrito(it.key, -1)}>−</button>
                    <span style={{ minWidth: 20, textAlign: "center", fontSize: "0.88rem" }}>{it.cantidad}</span>
                    <button type="button" className="vit-cantidad-btn" disabled={it.cantidad >= it.stockDisponible} onClick={() => cambiarCantidadCarrito(it.key, 1)}>+</button>
                    <button type="button" className="vit-quitar" onClick={() => quitarDelCarrito(it.key)}>×</button>
                  </div>
                ))}
                <p className="vit-total" style={{ margin: 0 }}>Total: <b>{clp(totalCarrito)}</b></p>
              </>
            )}
            <div className="vit-fila-acciones">
              <button className="vit-boton-secundario" onClick={() => setCarritoAbierto(false)}>Seguir comprando</button>
              {carrito.length > 0 && <button className="vit-boton" onClick={abrirCheckout}>Continuar con tus datos</button>}
            </div>
          </div>
        </div>
      )}

      {/* Datos del comprador — una sola vez, para todo el carrito. */}
      {checkoutAbierto && (
        <div className="vit-overlay" onClick={() => !enviado && setCheckoutAbierto(false)}>
          <div className="vit-hoja" onClick={(e) => e.stopPropagation()}>
            {enviado ? (
              <>
                <b>¡Listo, {nombre.split(" ")[0]}!</b>
                <p className="vit-muted" style={{ margin: 0 }}>
                  Tu pedido ({totalItems} producto{totalItems === 1 ? "" : "s"}, {clp(totalCarrito)}) quedó registrado. Te llegó una copia a {correo} y te vamos a avisar ahí apenas quede aprobado.
                </p>
                <button className="vit-boton" onClick={() => setCheckoutAbierto(false)}>Volver al catálogo</button>
              </>
            ) : (
              <>
                <b>Tus datos</b>
                <p className="vit-muted" style={{ margin: 0, fontSize: "0.85rem" }}>{totalItems} producto{totalItems === 1 ? "" : "s"} · Total {clp(totalCarrito)}</p>
                {errorCheckout && <p className="vit-aviso">{errorCheckout}</p>}
                <div className="vit-campo">
                  <label>Tu nombre</label>
                  <input value={nombre} onChange={(e) => setNombre(e.target.value)} placeholder="Nombre y apellido" />
                </div>
                <div className="vit-campo">
                  <label>Teléfono</label>
                  <input value={telefono} onChange={(e) => setTelefono(e.target.value)} placeholder="Para coordinar contigo" />
                </div>
                <div className="vit-campo">
                  <label>Correo electrónico</label>
                  <input type="email" value={correo} onChange={(e) => setCorreo(e.target.value)} placeholder="Ahí te llega la confirmación y el aviso de retiro" />
                </div>
                <div className="vit-campo">
                  <label>Método de pago</label>
                  <select value={metodoPago} onChange={(e) => setMetodoPago(e.target.value as "Transferencia" | "Presencial")}>
                    <option value="Transferencia">Transferencia</option>
                    <option value="Presencial">Presencial (pago al retirar)</option>
                  </select>
                </div>
                {metodoPago === "Transferencia" && (
                  <div className="vit-caja-transferencia">
                    {datosTransferencia ? (
                      <>
                        <p className="vit-muted" style={{ margin: "0 0 6px" }}>Datos para transferir:</p>
                        <p style={{ margin: 0, whiteSpace: "pre-wrap" }}>{datosTransferencia}</p>
                      </>
                    ) : (
                      <p className="vit-muted" style={{ margin: 0 }}>Te van a compartir los datos de la cuenta al confirmar tu pedido.</p>
                    )}
                    <label className="vit-adjuntar">
                      {comprobante ? "Comprobante adjunto ✓" : "Adjuntar comprobante (opcional)"}
                      <input type="file" accept="image/*" style={{ display: "none" }} onChange={async (e) => { const f = e.target.files?.[0]; if (f) setComprobante(await comprobanteADataUrl(f)); e.target.value = ""; }} />
                    </label>
                  </div>
                )}
                <div className="vit-campo">
                  <label>Nota (opcional)</label>
                  <input value={nota} onChange={(e) => setNota(e.target.value)} placeholder="Ej: paso a buscarlo el domingo" />
                </div>
                <p className="vit-total" style={{ margin: 0 }}>Total a pagar: <b>{clp(totalCarrito)}</b></p>
                <div className="vit-fila-acciones">
                  <button className="vit-boton-secundario" onClick={() => setCheckoutAbierto(false)} disabled={enviando}>Volver al carrito</button>
                  <button className="vit-boton" onClick={confirmarPedido} disabled={enviando}>{enviando ? "Enviando…" : "Confirmar pedido"}</button>
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

export default function VitrinaPage() {
  return (
    <Suspense fallback={<div className="vit-pagina"><div className="vit-contenido" style={{ paddingTop: 40 }}><p className="vit-muted">Cargando…</p></div></div>}>
      <VitrinaPublica />
    </Suspense>
  );
}
