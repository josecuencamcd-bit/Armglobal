"use client";

import { useCallback, useEffect, useState } from "react";
import Image from "next/image";
import { CATEGORIAS_MERCH, TALLAS, TIPOS_PRENDA, COLORES_SUGERIDOS } from "@/lib/sesiones";

type Variante = { id: number; tipo: string; talla: string; color: string; stock: number };

/** Texto de referencia de "Descripción" según la categoría elegida (José,
 * 29-nov: "los escritos opcionales hay que mejorarlo de acuerdo a lo que se
 * debe colocar realmente") — antes era siempre el ejemplo de un libro. */
function placeholderDescripcion(categoria: string): string {
  switch (categoria) {
    case "Vestuario": return "Ej: Algodón peinado 180 grs, corte unisex";
    case "Libros": return "Ej: Tapa blanda, 180 páginas";
    case "Accesorios": return "Ej: Llavero metálico, 5 cm";
    case "Tazas": return "Ej: Cerámica, 350 ml";
    case "Termos": return "Ej: Acero inoxidable, 500 ml";
    default: return "Detalles del producto (opcional)";
  }
}

type Producto = {
  id: number;
  nombre: string;
  descripcion: string | null;
  precio: number;
  foto_url: string | null;
  fotos: string[] | null;
  stock: number;
  activo: boolean;
  categoria: string;
  variantes: Variante[];
};

const MAX_FOTOS = 6;
type MetodoPago = "Efectivo" | "Transferencia" | "Tarjeta";

/** Compatibilidad: productos creados antes de "fotos" solo tienen foto_url. */
function fotosDe(p: Producto): string[] {
  if (p.fotos && p.fotos.length > 0) return p.fotos;
  return p.foto_url ? [p.foto_url] : [];
}
type SolicitudMerch = {
  id: number;
  campus: string;
  area: string;
  integrante_id: number | null;
  solicitante: string;
  tipo: string;
  talla: string;
  cantidad: number;
  metodo_pago: string;
  comprobante_url: string | null;
  estado: string;
  nota: string | null;
  creado_en: string;
};
type SolicitudProducto = {
  id: number;
  producto_id: number;
  variante_id: number | null;
  solicitante: string;
  correo_solicitante: string | null;
  telefono_solicitante: string | null;
  cantidad: number;
  estado: string;
  nota: string | null;
  metodo_pago: string | null;
  comprobante_url: string | null;
  creado_en: string;
  resuelto_en: string | null;
  vence_en: string | null;
  // Varios productos pedidos juntos desde el carrito comparten el mismo
  // pedido_id — se agrupan en una sola tarjeta para aprobar/rechazar todo
  // junto, en vez de uno por uno (29-nov, José: "viene agrupado en una sola
  // compra y en la aplicación lo está separando y hay que aprobar uno por
  // uno").
  pedido_id: string | null;
};
type VentaMovimiento = {
  id: number;
  producto_id: number;
  nombre: string;
  cantidad: number;
  monto: number | null;
  metodo_pago: string | null;
  nota: string | null;
  por: string | null;
  fecha: string;
  anulado: boolean;
  anulado_en: string | null;
};
type Informe = {
  stock: Producto[];
  masVendidos: { producto_id: number; nombre: string; unidades: number; ingresos: number; ventas: number }[];
  porCategoria: { categoria: string; unidades: number; ingresos: number; ventas: number }[];
  ingresosTotales: number;
  unidadesTotales: number;
  movimientos: VentaMovimiento[];
  categoria: string | null;
  desde: string | null;
  hasta: string | null;
};

function clp(n: number): string {
  return n.toLocaleString("es-CL", { style: "currency", currency: "CLP", maximumFractionDigits: 0 });
}
function hoyISO(): string {
  return new Date().toISOString().slice(0, 10);
}
function hace30DiasISO(): string {
  const d = new Date();
  d.setDate(d.getDate() - 30);
  return d.toISOString().slice(0, 10);
}

/** Comprime la foto del producto a un cuadrado chico en JPEG, mismo patrón
 * que fotoPerfilADataUrl de page.tsx / vista-miembro.tsx, hasta entrar en
 * el tope de 45000 caracteres que acepta /api/merch/productos. */
async function fotoProductoADataUrl(file: File): Promise<string> {
  const bitmap = await createImageBitmap(file);
  const lado = 480;
  const canvas = document.createElement("canvas");
  canvas.width = lado;
  canvas.height = lado;
  const ctx = canvas.getContext("2d")!;
  const escala = Math.max(lado / bitmap.width, lado / bitmap.height);
  const w = bitmap.width * escala;
  const h = bitmap.height * escala;
  ctx.drawImage(bitmap, (lado - w) / 2, (lado - h) / 2, w, h);
  for (const calidad of [0.75, 0.6, 0.4, 0.25]) {
    const url = canvas.toDataURL("image/jpeg", calidad);
    if (url.length <= 45_000) return url;
  }
  throw new Error("La foto es muy pesada. Prueba con otra.");
}

/**
 * Panel de gestión del catálogo general de Merch (vitrina en /merch): crear
 * productos con foto/precio, cargar stock, registrar ventas directas,
 * resolver solicitudes de compra de la vitrina y ver el informe de
 * ingresos — vive en /merch/gestionar, el padre ya se encarga del acceso.
 * RLS (28-nov): cargar/editar
 * productos y registrar movimientos queda solo para área Merch o Admin
 * app; un Pastor (principal/de campus) puede VER todo esto (mismo acceso
 * que Jennifer) pero no puede cargar ni registrar nada. Finanzas y
 * Ministro quedaron completamente afuera.
 */
export default function MerchCatalogo({ campus }: { campus: string }) {
  const [productos, setProductos] = useState<Producto[] | null>(null);
  const [solicitudes, setSolicitudes] = useState<SolicitudProducto[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState<number | string | null>(null);

  // Solicitudes de polera/polerón (merch_solicitudes): pedido de uniforme
  // de un integrante de CUALQUIER equipo — se crea desde "Mi equipo" (botón
  // "Pedir polera" en la ficha del integrante) y se resuelve acá, junto al
  // resto de la gestión de Merch, en vez de como un bloque suelto en la
  // página de Equipos (José, 29-nov: "esto no debería salir en equipo").
  const [solicitudesPolera, setSolicitudesPolera] = useState<SolicitudMerch[] | null>(null);
  const [errorPolera, setErrorPolera] = useState<string | null>(null);

  const [creando, setCreando] = useState(false);
  const [fotosNuevas, setFotosNuevas] = useState<string[]>([]);
  // Categoría elegida en "Nuevo producto" — controlada (en vez de un select
  // sin controlar) porque Vestuario cambia los campos que se muestran
  // (José, 29-nov: "que sea dinámico, depende del producto que se vaya").
  const [categoriaNueva, setCategoriaNueva] = useState("Otros");
  const [variantesNuevas, setVariantesNuevas] = useState<{ tipo: string; talla: string; color: string; stock: number }[]>([]);
  const [tipoNuevo, setTipoNuevo] = useState<string>(TIPOS_PRENDA[0]);
  const [tallaNueva, setTallaNueva] = useState<string>(TALLAS[0]);
  const [colorNuevo, setColorNuevo] = useState("");
  const [stockVarianteNueva, setStockVarianteNueva] = useState(0);

  const [desde, setDesde] = useState(hace30DiasISO());
  const [hasta, setHasta] = useState(hoyISO());
  // "" = Todas las categorías (José, 29-nov: "ver el informe si es general
  // o por categoría").
  const [categoriaInforme, setCategoriaInforme] = useState("");
  const [informe, setInforme] = useState<Informe | null>(null);
  const [cargandoInforme, setCargandoInforme] = useState(false);

  const [datosTransferencia, setDatosTransferencia] = useState("");
  const [guardandoConfig, setGuardandoConfig] = useState(false);
  const [linkCopiado, setLinkCopiado] = useState(false);
  // Nota opcional por solicitud al resolverla (p.ej. "Retira el 5/12") —
  // se guarda junto a Entregada/Rechazada, keyed por id de la solicitud.
  const [notasSolicitud, setNotasSolicitud] = useState<Record<number, string>>({});
  // Misma nota pero para un pedido (varios productos agrupados por
  // pedido_id) — keyed por pedido_id en vez de id de solicitud.
  const [notasPedido, setNotasPedido] = useState<Record<string, string>>({});

  const cargar = useCallback(async () => {
    const [rProd, rSol, rConfig] = await Promise.all([
      fetch(`/api/merch/productos?campus=${encodeURIComponent(campus)}`),
      // Entregada entra acá también (no solo Pendiente/Reservada) para
      // poder anular una venta reciente si se registró por error — se
      // filtran las viejas más abajo, al mostrarlas, para no arrastrar
      // años de historial en este panel.
      fetch(`/api/merch/producto-solicitudes?campus=${encodeURIComponent(campus)}&estado=Pendiente,Reservada,Entregada`),
      fetch(`/api/merch/config?campus=${encodeURIComponent(campus)}`),
    ]);
    const [jProd, jSol, jConfig] = await Promise.all([rProd.json(), rSol.json(), rConfig.json()]);
    if (jProd.ok) setProductos(jProd.data);
    if (jSol.ok) setSolicitudes(jSol.data);
    if (jConfig.ok) setDatosTransferencia(jConfig.data.datos_transferencia ?? "");
  }, [campus]);

  // Una Entregada solo se puede anular dentro de una ventana corta (3 días)
  // — pasado eso ya no aparece en este panel, para no juntar años de
  // ventas cerradas acá (el historial real vive en el informe de ingresos).
  const ANULABLE_HORAS = 72;
  function entregadaAnulable(s: SolicitudProducto): boolean {
    if (s.estado !== "Entregada" || !s.resuelto_en) return false;
    return Date.now() - new Date(s.resuelto_en).getTime() < ANULABLE_HORAS * 3600 * 1000;
  }

  useEffect(() => {
    cargar();
  }, [cargar]);

  const cargarSolicitudesPolera = useCallback(async () => {
    // Solo Pendiente/Aprobada — una vez Rechazada o Entregada ya no hay nada
    // que hacer con ella, así que no tiene por qué seguir en la vista (29-nov,
    // José: "cuando se rechace se elimine la vista" — antes se traían todas,
    // sin filtrar por estado, a diferencia del panel de compras de la vitrina).
    const res = await fetch(`/api/merch/solicitudes?campus=${encodeURIComponent(campus)}&estado=Pendiente,Aprobada`);
    const json = await res.json();
    if (json.ok) setSolicitudesPolera(json.data);
  }, [campus]);

  useEffect(() => {
    cargarSolicitudesPolera();
  }, [cargarSolicitudesPolera]);

  const generarInforme = useCallback(async () => {
    setCargandoInforme(true);
    setError(null);
    const catQS = categoriaInforme ? `&categoria=${encodeURIComponent(categoriaInforme)}` : "";
    const res = await fetch(`/api/merch/productos/informe?campus=${encodeURIComponent(campus)}&desde=${desde}&hasta=${hasta}${catQS}`);
    const json = await res.json();
    setCargandoInforme(false);
    if (!json.ok) { setError(json.error); return; }
    setInforme(json.data);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [campus, desde, hasta, categoriaInforme]);

  async function crearProducto(fd: FormData) {
    setCreando(true);
    setError(null);
    const res = await fetch("/api/merch/productos", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        campus,
        nombre: fd.get("nombre"),
        categoria: fd.get("categoria"),
        descripcion: (fd.get("descripcion") as string)?.trim() || undefined,
        precio: Number(fd.get("precio") || 0),
        stock: Number(fd.get("stock") || 0),
        fotos: fotosNuevas,
        variantes: categoriaNueva === "Vestuario" && variantesNuevas.length > 0 ? variantesNuevas : undefined,
      }),
    });
    const json = await res.json();
    setCreando(false);
    if (!json.ok) { setError(json.error); return; }
    setFotosNuevas([]);
    setVariantesNuevas([]);
    setCategoriaNueva("Otros");
    (document.getElementById("form-nuevo-producto") as HTMLFormElement | null)?.reset();
    await cargar();
  }

  function agregarVarianteNueva() {
    if (variantesNuevas.some((v) => v.tipo === tipoNuevo && v.talla === tallaNueva && v.color.trim() === colorNuevo.trim())) {
      setError("Esa prenda, talla y color ya están agregados.");
      return;
    }
    setVariantesNuevas((prev) => [...prev, { tipo: tipoNuevo, talla: tallaNueva, color: colorNuevo.trim(), stock: Math.max(0, stockVarianteNueva) }]);
    setColorNuevo("");
    setStockVarianteNueva(0);
  }

  // Sumar una talla/color nueva a un producto Vestuario que ya existe.
  async function agregarVarianteExistente(productoId: number, tipo: string, talla: string, color: string, stock: number) {
    setOcupado(`variante-${productoId}`);
    setError(null);
    const res = await fetch(`/api/merch/productos/${productoId}/variantes`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ tipo, talla, color, stock }),
    });
    const json = await res.json();
    setOcupado(null);
    if (!json.ok) { setError(json.error); return; }
    await cargar();
  }

  async function agregarFotoNueva(file: File) {
    if (fotosNuevas.length >= MAX_FOTOS) { setError(`Máximo ${MAX_FOTOS} fotos por producto.`); return; }
    const foto = await fotoProductoADataUrl(file);
    setFotosNuevas((prev) => [...prev, foto]);
  }

  async function agregarFotoProducto(id: number, fotosActuales: string[], file: File) {
    if (fotosActuales.length >= MAX_FOTOS) { setError(`Máximo ${MAX_FOTOS} fotos por producto.`); return; }
    setOcupado(`foto-${id}`);
    setError(null);
    try {
      const foto = await fotoProductoADataUrl(file);
      const res = await fetch(`/api/merch/productos/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ fotos: [...fotosActuales, foto] }),
      });
      const json = await res.json();
      if (!json.ok) { setError(json.error); return; }
      await cargar();
    } catch (e) {
      setError(e instanceof Error ? e.message : "No se pudo subir la foto.");
    } finally {
      setOcupado(null);
    }
  }

  async function quitarFotoProducto(id: number, fotosActuales: string[], index: number) {
    setOcupado(`foto-${id}`);
    setError(null);
    const res = await fetch(`/api/merch/productos/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ fotos: fotosActuales.filter((_, i) => i !== index) }),
    });
    const json = await res.json();
    setOcupado(null);
    if (!json.ok) { setError(json.error); return; }
    await cargar();
  }

  async function cambiarActivo(id: number, activo: boolean) {
    setOcupado(`activo-${id}`);
    const res = await fetch(`/api/merch/productos/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ activo }),
    });
    const json = await res.json();
    setOcupado(null);
    if (!json.ok) { setError(json.error); return; }
    await cargar();
  }

  // Corregir nombre/descripción/precio/categoría de un producto ya cargado
  // (José, 29-nov: "subí las poleras pero tengo que editar").
  async function editarProducto(id: number, cambios: { nombre: string; descripcion?: string; precio: number; categoria: string }) {
    setOcupado(`editar-${id}`);
    setError(null);
    const res = await fetch(`/api/merch/productos/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(cambios),
    });
    const json = await res.json();
    setOcupado(null);
    if (!json.ok) { setError(json.error); return; }
    await cargar();
  }

  // Corregir una talla/color ya cargada (stock, talla o color mal puestos
  // al crear el producto) — edita directo, no pasa por el ledger de ventas.
  async function editarVariante(productoId: number, varianteId: number, cambios: { talla?: string; color?: string; stock?: number }) {
    setOcupado(`variante-${varianteId}`);
    setError(null);
    const res = await fetch(`/api/merch/productos/${productoId}/variantes/${varianteId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(cambios),
    });
    const json = await res.json();
    setOcupado(null);
    if (!json.ok) { setError(json.error); return; }
    await cargar();
  }

  async function eliminarVariante(productoId: number, varianteId: number) {
    setOcupado(`variante-${varianteId}`);
    setError(null);
    const res = await fetch(`/api/merch/productos/${productoId}/variantes/${varianteId}`, { method: "DELETE" });
    const json = await res.json();
    setOcupado(null);
    if (!json.ok) { setError(json.error); return; }
    await cargar();
  }

  // Borrar un producto completo del catálogo (José, 10-dic: necesita poder
  // eliminar productos de prueba, no solo ocultarlos). Irreversible — la
  // confirmación ("¿seguro?") vive en ProductoFila, acá solo se ejecuta.
  async function eliminarProducto(id: number) {
    setOcupado(`eliminar-${id}`);
    setError(null);
    const res = await fetch(`/api/merch/productos/${id}`, { method: "DELETE" });
    const json = await res.json();
    setOcupado(null);
    if (!json.ok) { setError(json.error); return; }
    await cargar();
  }

  async function registrarMovimiento(
    id: number, tipo_mov: "Entrada" | "Venta", cantidad: number, metodoPago?: MetodoPago, nota?: string, varianteId?: number
  ) {
    if (cantidad < 1) return;
    setOcupado(`mov-${id}`);
    setError(null);
    const res = await fetch(`/api/merch/productos/${id}/movimiento`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(
        tipo_mov === "Venta"
          ? { tipo_mov, cantidad, metodo_pago: metodoPago, nota, variante_id: varianteId }
          : { tipo_mov, cantidad, nota, variante_id: varianteId }
      ),
    });
    const json = await res.json();
    setOcupado(null);
    if (!json.ok) { setError(json.error); return; }
    await cargar();
    if (informe) await generarInforme();
  }

  async function reservarProducto(
    productoId: number, cantidad: number, solicitante: string, metodoPago: "Transferencia" | "Presencial",
    nota?: string, telefono?: string, correo?: string, varianteId?: number
  ) {
    setOcupado(`reserva-${productoId}`);
    setError(null);
    const res = await fetch(`/api/merch/productos/${productoId}/reservar`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ cantidad, solicitante, metodo_pago: metodoPago, nota, telefono, correo, variante_id: varianteId }),
    });
    const json = await res.json();
    setOcupado(null);
    if (!json.ok) { setError(json.error); return; }
    await cargar();
    if (informe) await generarInforme();
  }

  async function resolverSolicitud(id: number, estado: "Reservada" | "Entregada" | "Rechazada" | "Anulada") {
    setOcupado(`sol-${id}`);
    setError(null);
    const nota = notasSolicitud[id]?.trim();
    const res = await fetch(`/api/merch/producto-solicitudes/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(nota ? { estado, nota } : { estado }),
    });
    const json = await res.json();
    setOcupado(null);
    if (!json.ok) { setError(json.error); return; }
    setNotasSolicitud((prev) => { const { [id]: _omit, ...resto } = prev; return resto; });
    await cargar();
    if (informe) await generarInforme();
  }

  async function resolverPedido(pedidoId: string, estado: "Reservada" | "Entregada" | "Rechazada" | "Anulada") {
    setOcupado(`pedido-${pedidoId}`);
    setError(null);
    const nota = notasPedido[pedidoId]?.trim();
    const res = await fetch(`/api/merch/producto-solicitudes/pedido/${pedidoId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(nota ? { estado, nota } : { estado }),
    });
    const json = await res.json();
    setOcupado(null);
    if (!json.ok) { setError(json.error); return; }
    setNotasPedido((prev) => { const { [pedidoId]: _omit, ...resto } = prev; return resto; });
    await cargar();
    if (informe) await generarInforme();
  }

  async function resolverSolicitudPolera(id: number, estado: "Aprobada" | "Rechazada" | "Entregada") {
    setOcupado(`polera-${id}`);
    setErrorPolera(null);
    const res = await fetch(`/api/merch/solicitudes/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ estado }),
    });
    const json = await res.json();
    setOcupado(null);
    if (!json.ok) { setErrorPolera(json.error); return; }
    await cargarSolicitudesPolera();
  }

  async function verComprobantePolera(id: number) {
    const res = await fetch(`/api/merch/solicitudes/${id}/foto`);
    const json = await res.json();
    if (!json.ok) { setErrorPolera(json.error); return; }
    window.open(json.data.url, "_blank");
  }

  // Anular una venta ya registrada (directa o de una solicitud resuelta
  // "Entregada"), buscada por fecha en el informe — sin límite de tiempo,
  // a diferencia del "Anular venta" de las solicitudes recientes.
  async function anularVenta(id: number) {
    setOcupado(`venta-${id}`);
    setError(null);
    const res = await fetch(`/api/merch/productos/movimientos/${id}/anular`, { method: "POST" });
    const json = await res.json();
    setOcupado(null);
    if (!json.ok) { setError(json.error); return; }
    await cargar();
    await generarInforme();
  }

  async function guardarConfig() {
    setGuardandoConfig(true);
    setError(null);
    const res = await fetch("/api/merch/config", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ campus, datos_transferencia: datosTransferencia.trim() || null }),
    });
    const json = await res.json();
    setGuardandoConfig(false);
    if (!json.ok) { setError(json.error); return; }
  }

  async function copiarLink() {
    const url = `${window.location.origin}/vitrina?campus=${encodeURIComponent(campus)}`;
    try {
      await navigator.clipboard.writeText(url);
      setLinkCopiado(true);
      setTimeout(() => setLinkCopiado(false), 2500);
    } catch {
      window.prompt("Copia el link:", url);
    }
  }

  async function verComprobante(id: number) {
    const res = await fetch(`/api/merch/producto-solicitudes/${id}/foto`);
    const json = await res.json();
    if (!json.ok) { setError(json.error); return; }
    window.open(json.data.url, "_blank");
  }

  return (
    <>
      {/* Sugerencias de color para todos los campos "Color" de este panel
       * (José, 29-nov: "colores... en caso sea otro lo deje escribir") —
       * un <datalist> deja escribir cualquier texto y sugiere estos. */}
      <datalist id="colores-merch">
        {COLORES_SUGERIDOS.map((c) => <option key={c} value={c} />)}
      </datalist>
      {solicitudesPolera && solicitudesPolera.length > 0 && (
        <div className="tarjeta stack" style={{ marginBottom: 16 }}>
          <span className="label">Solicitudes de polera / polerón</span>
          {errorPolera && <p className="aviso">{errorPolera}</p>}
          {solicitudesPolera.map((s) => (
            <div key={s.id} style={{ display: "flex", flexDirection: "column", gap: 8 }}>
              <div className="eco-row">
                <div>
                  <b>{s.tipo} {s.talla} × {s.cantidad}</b>
                  <small>{s.area} · pidió {s.solicitante} · {s.metodo_pago}</small>
                  {s.nota && <small>Nota: {s.nota}</small>}
                </div>
                <span className={`eco-badge ${s.estado === "Aprobada" || s.estado === "Entregada" ? "ok" : s.estado === "Rechazada" ? "bad" : "warn"}`}>
                  {s.estado}
                </span>
              </div>
              <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                {s.comprobante_url && (
                  <button type="button" className="boton-secundario" onClick={() => verComprobantePolera(s.id)}>
                    Ver comprobante
                  </button>
                )}
                {s.estado === "Pendiente" && (
                  <>
                    <button
                      type="button"
                      className="boton-secundario"
                      disabled={ocupado === `polera-${s.id}`}
                      onClick={() => resolverSolicitudPolera(s.id, "Rechazada")}
                    >
                      Rechazar
                    </button>
                    <button
                      type="button"
                      className="boton"
                      disabled={ocupado === `polera-${s.id}`}
                      onClick={() => resolverSolicitudPolera(s.id, "Aprobada")}
                    >
                      {ocupado === `polera-${s.id}` ? "…" : "Aprobar"}
                    </button>
                  </>
                )}
                {s.estado === "Aprobada" && (
                  <>
                    <button
                      type="button"
                      className="boton-secundario"
                      disabled={ocupado === `polera-${s.id}`}
                      onClick={() => resolverSolicitudPolera(s.id, "Rechazada")}
                    >
                      {ocupado === `polera-${s.id}` ? "…" : "Anular"}
                    </button>
                    <button
                      type="button"
                      className="boton"
                      disabled={ocupado === `polera-${s.id}`}
                      onClick={() => resolverSolicitudPolera(s.id, "Entregada")}
                    >
                      {ocupado === `polera-${s.id}` ? "…" : "Marcar entregada"}
                    </button>
                  </>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
      <div className="tarjeta stack" style={{ marginBottom: 16 }}>
      <span className="label">Catálogo (vitrina)</span>
      {error && <p className="aviso">{error}</p>}

      <div className="tarjeta" style={{ display: "flex", flexDirection: "column", gap: 10 }}>
        <p className="muted" style={{ margin: 0, fontSize: "0.8rem" }}>Compartir vitrina</p>
        <p style={{ margin: 0, fontSize: "0.82rem" }}>
          Cualquiera con este link ve el catálogo y pide comprar, sin necesitar cuenta en la app.
        </p>
        <button type="button" className="boton-secundario" style={{ width: "auto", padding: "8px 14px" }} onClick={copiarLink}>
          {linkCopiado ? "¡Copiado!" : "Copiar link para compartir"}
        </button>
        <div className="campo">
          <label>Datos de transferencia (se muestran cuando eligen pagar así)</label>
          <textarea
            value={datosTransferencia} onChange={(e) => setDatosTransferencia(e.target.value)}
            placeholder="Ej: Banco Estado, Cuenta Vista 123456789, RUT 11.111.111-1, Nombre Apellido"
            rows={3} style={{ resize: "vertical" }}
          />
        </div>
        <button type="button" className="boton-secundario" style={{ width: "auto", padding: "8px 14px" }} onClick={guardarConfig} disabled={guardandoConfig}>
          {guardandoConfig ? "Guardando…" : "Guardar datos"}
        </button>
      </div>

      {solicitudes && solicitudes.filter((s) => s.estado !== "Entregada" || entregadaAnulable(s)).length > 0 && (
        <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          <p className="muted" style={{ margin: 0, fontSize: "0.8rem" }}>Solicitudes de compra pendientes</p>
          {(() => {
            const filtradas = solicitudes.filter((s) => s.estado !== "Entregada" || entregadaAnulable(s));
            const vistos = new Set<string>();
            return filtradas.map((s) => {
              // Varios productos pedidos juntos desde el carrito comparten
              // pedido_id — se resuelven como un solo pago, no uno por uno
              // (29-nov, José: "viene agrupado en una sola compra... hay que
              // aprobar uno por uno" — era justo lo que no quería).
              if (s.pedido_id) {
                if (vistos.has(s.pedido_id)) return null;
                vistos.add(s.pedido_id);
                const grupo = filtradas.filter((x) => x.pedido_id === s.pedido_id);
                const reservada = s.estado === "Reservada";
                const entregada = s.estado === "Entregada";
                const total = grupo.reduce((acc, it) => {
                  const prod = productos?.find((p) => p.id === it.producto_id);
                  return acc + (prod?.precio ?? 0) * it.cantidad;
                }, 0);
                const comprobante = grupo.find((it) => it.comprobante_url);
                const ocupadoPedido = ocupado === `pedido-${s.pedido_id}`;
                return (
                  <div key={s.pedido_id} className="eco-row" style={{ flexWrap: "wrap", rowGap: 8 }}>
                    <div>
                      {grupo.map((it) => {
                        const prod = productos?.find((p) => p.id === it.producto_id);
                        const variante = prod?.variantes.find((v) => v.id === it.variante_id);
                        return (
                          <div key={it.id}>
                            <b>{prod?.nombre ?? "Producto"}</b> × {it.cantidad}
                            {variante && <span className="muted"> ({variante.tipo} · {variante.talla}{variante.color ? ` · ${variante.color}` : ""})</span>}
                          </div>
                        );
                      })}
                      <div style={{ marginTop: 2 }}>
                        <b>Total: {clp(total)}</b>
                        {(reservada || entregada) && (
                          <span style={{ marginLeft: 6, fontSize: "0.68rem", padding: "2px 6px", borderRadius: 6, background: "var(--surface-2)" }}>
                            {reservada ? "Pago validado" : "Entregada"}
                          </span>
                        )}
                      </div>
                      <small>
                        {s.solicitante}{s.telefono_solicitante ? ` · ${s.telefono_solicitante}` : ""}{s.correo_solicitante ? ` · ${s.correo_solicitante}` : ""}
                        {s.metodo_pago ? ` · ${s.metodo_pago}` : ""}{s.nota ? ` · ${s.nota}` : ""}
                        {reservada && s.vence_en && ` · Vence: ${new Date(s.vence_en).toLocaleDateString("es-CL", { day: "numeric", month: "short" })}`}
                      </small>
                      {comprobante && (
                        <button type="button" className="muted" style={{ background: "none", border: "none", padding: 0, fontSize: "0.76rem", textDecoration: "underline", cursor: "pointer" }} onClick={() => verComprobante(comprobante.id)}>
                          Ver comprobante
                        </button>
                      )}
                    </div>
                    <span style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center" }}>
                      <input
                        type="text" value={notasPedido[s.pedido_id] ?? ""}
                        onChange={(e) => setNotasPedido((prev) => ({ ...prev, [s.pedido_id as string]: e.target.value }))}
                        placeholder={entregada ? "Nota (ej: por qué se anula)" : reservada ? "Nota (opcional)" : "Nota (ej: retira el 5/12 de 10 a 12)"} maxLength={300}
                        className="input-suelto" style={{ width: 170, fontSize: "0.76rem" }}
                      />
                      {entregada ? (
                        <button
                          className="boton-secundario" style={{ width: "auto", padding: "6px 10px", fontSize: "0.78rem" }}
                          disabled={ocupadoPedido} onClick={() => resolverPedido(s.pedido_id as string, "Anulada")}
                        >
                          {ocupadoPedido ? "…" : "Anular venta"}
                        </button>
                      ) : (
                        <>
                          <button
                            className="boton-secundario" style={{ width: "auto", padding: "6px 10px", fontSize: "0.78rem" }}
                            disabled={ocupadoPedido} onClick={() => resolverPedido(s.pedido_id as string, "Rechazada")}
                          >
                            {reservada ? "Anular pago" : "Rechazar"}
                          </button>
                          {!reservada && (
                            <button
                              className="boton-secundario" style={{ width: "auto", padding: "6px 10px", fontSize: "0.78rem" }}
                              disabled={ocupadoPedido} onClick={() => resolverPedido(s.pedido_id as string, "Reservada")}
                            >
                              Aprobar pago
                            </button>
                          )}
                          <button
                            className="boton" style={{ width: "auto", padding: "6px 10px", fontSize: "0.78rem" }}
                            disabled={ocupadoPedido} onClick={() => resolverPedido(s.pedido_id as string, "Entregada")}
                          >
                            {ocupadoPedido ? "…" : "Entregar"}
                          </button>
                        </>
                      )}
                    </span>
                  </div>
                );
              }

              const prod = productos?.find((p) => p.id === s.producto_id);
              const variante = prod?.variantes.find((v) => v.id === s.variante_id);
              const reservada = s.estado === "Reservada";
              const entregada = s.estado === "Entregada";
              return (
                <div key={s.id} className="eco-row" style={{ flexWrap: "wrap", rowGap: 8 }}>
                  <div>
                    <b>{prod?.nombre ?? "Producto"}</b> × {s.cantidad}
                    {variante && <span className="muted"> ({variante.tipo} · {variante.talla}{variante.color ? ` · ${variante.color}` : ""})</span>}
                    {(reservada || entregada) && (
                      <span style={{ marginLeft: 6, fontSize: "0.68rem", padding: "2px 6px", borderRadius: 6, background: "var(--surface-2)" }}>
                        {reservada ? "Pago validado" : "Entregada"}
                      </span>
                    )}
                    <small>
                      {s.solicitante}{s.telefono_solicitante ? ` · ${s.telefono_solicitante}` : ""}{s.correo_solicitante ? ` · ${s.correo_solicitante}` : ""}
                      {s.metodo_pago ? ` · ${s.metodo_pago}` : ""}{s.nota ? ` · ${s.nota}` : ""}
                      {reservada && s.vence_en && ` · Vence: ${new Date(s.vence_en).toLocaleDateString("es-CL", { day: "numeric", month: "short" })}`}
                    </small>
                    {s.comprobante_url && (
                      <button type="button" className="muted" style={{ background: "none", border: "none", padding: 0, fontSize: "0.76rem", textDecoration: "underline", cursor: "pointer" }} onClick={() => verComprobante(s.id)}>
                        Ver comprobante
                      </button>
                    )}
                  </div>
                  <span style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center" }}>
                    <input
                      type="text" value={notasSolicitud[s.id] ?? ""}
                      onChange={(e) => setNotasSolicitud((prev) => ({ ...prev, [s.id]: e.target.value }))}
                      placeholder={entregada ? "Nota (ej: por qué se anula)" : reservada ? "Nota (opcional)" : "Nota (ej: retira el 5/12 de 10 a 12)"} maxLength={300}
                      className="input-suelto" style={{ width: 170, fontSize: "0.76rem" }}
                    />
                    {entregada ? (
                      <button
                        className="boton-secundario" style={{ width: "auto", padding: "6px 10px", fontSize: "0.78rem" }}
                        disabled={ocupado === `sol-${s.id}`} onClick={() => resolverSolicitud(s.id, "Anulada")}
                      >
                        {ocupado === `sol-${s.id}` ? "…" : "Anular venta"}
                      </button>
                    ) : (
                      <>
                        <button
                          className="boton-secundario" style={{ width: "auto", padding: "6px 10px", fontSize: "0.78rem" }}
                          disabled={ocupado === `sol-${s.id}`} onClick={() => resolverSolicitud(s.id, "Rechazada")}
                        >
                          {reservada ? "Anular pago" : "Rechazar"}
                        </button>
                        {!reservada && (
                          <button
                            className="boton-secundario" style={{ width: "auto", padding: "6px 10px", fontSize: "0.78rem" }}
                            disabled={ocupado === `sol-${s.id}`} onClick={() => resolverSolicitud(s.id, "Reservada")}
                          >
                            Aprobar pago
                          </button>
                        )}
                        <button
                          className="boton" style={{ width: "auto", padding: "6px 10px", fontSize: "0.78rem" }}
                          disabled={ocupado === `sol-${s.id}`} onClick={() => resolverSolicitud(s.id, "Entregada")}
                        >
                          {ocupado === `sol-${s.id}` ? "…" : "Entregar"}
                        </button>
                      </>
                    )}
                  </span>
                </div>
              );
            });
          })()}
        </div>
      )}

      <form
        id="form-nuevo-producto"
        className="tarjeta"
        style={{ display: "flex", flexDirection: "column", gap: 10, marginTop: 10 }}
        action={(fd) => crearProducto(fd)}
      >
        <p className="muted" style={{ margin: 0, fontSize: "0.8rem" }}>Nuevo producto</p>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
          {fotosNuevas.map((foto, i) => (
            <div key={i} style={{ position: "relative" }}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={foto} alt="" style={{ width: 56, height: 56, borderRadius: 8, objectFit: "cover" }} loading="lazy" decoding="async" />
              <button
                type="button" onClick={() => setFotosNuevas((prev) => prev.filter((_, j) => j !== i))}
                style={{
                  position: "absolute", top: -6, right: -6, width: 20, height: 20, borderRadius: "50%",
                  background: "var(--ink)", color: "var(--fondo)", border: "none", cursor: "pointer", fontSize: "0.7rem", lineHeight: 1,
                }}
              >
                ×
              </button>
            </div>
          ))}
          {fotosNuevas.length === 0 && <div style={{ width: 56, height: 56, borderRadius: 8, background: "var(--surface-2)" }} />}
          {fotosNuevas.length < MAX_FOTOS && (
            <>
              <label className="boton-secundario" style={{ display: "inline-block", width: "auto", fontSize: "0.8rem", cursor: "pointer" }}>
                Tomar foto
                <input
                  type="file" accept="image/*" capture="environment" style={{ display: "none" }}
                  onChange={async (e) => { const f = e.target.files?.[0]; if (f) await agregarFotoNueva(f); e.target.value = ""; }}
                />
              </label>
              <label className="boton-secundario" style={{ display: "inline-block", width: "auto", fontSize: "0.8rem", cursor: "pointer" }}>
                Galería
                <input
                  type="file" accept="image/*" style={{ display: "none" }}
                  onChange={async (e) => { const f = e.target.files?.[0]; if (f) await agregarFotoNueva(f); e.target.value = ""; }}
                />
              </label>
            </>
          )}
        </div>
        <div className="campo">
          <label>Nombre</label>
          <input name="nombre" placeholder="Ej: Libro Un Nuevo Tú" required maxLength={80} />
        </div>
        <div className="campo">
          <label>Categoría</label>
          <select name="categoria" value={categoriaNueva} onChange={(e) => setCategoriaNueva(e.target.value)}>
            {CATEGORIAS_MERCH.map((c) => <option key={c} value={c}>{c}</option>)}
          </select>
        </div>
        <div className="campo">
          <label>Descripción (opcional)</label>
          <input name="descripcion" placeholder={placeholderDescripcion(categoriaNueva)} maxLength={200} />
        </div>
        <div style={{ display: "flex", gap: 10 }}>
          <div className="campo" style={{ flex: 1 }}>
            <label>Precio</label>
            <input name="precio" type="number" min={0} step={1} defaultValue={0} required />
          </div>
          {categoriaNueva !== "Vestuario" && (
            <div className="campo" style={{ flex: 1 }}>
              <label>Stock inicial</label>
              <input name="stock" type="number" min={0} step={1} defaultValue={0} />
            </div>
          )}
        </div>

        {/* Vestuario: un precio único arriba, pero el stock se carga por
         * talla+color (José, 29-nov: "un precio por prenda, stock, los
         * colores disponibles... y las tallas disponibles"). */}
        {categoriaNueva === "Vestuario" && (
          <div className="tarjeta" style={{ display: "flex", flexDirection: "column", gap: 8, padding: 10 }}>
            <p className="muted" style={{ margin: 0, fontSize: "0.78rem" }}>Prendas, tallas y colores disponibles</p>
            {variantesNuevas.map((v, i) => (
              <div key={i} className="eco-row">
                <span style={{ fontSize: "0.82rem" }}>{v.tipo} · {v.talla}{v.color ? ` · ${v.color}` : ""}</span>
                <span style={{ display: "flex", gap: 8, alignItems: "center" }}>
                  <span className="eco-badge ok">{v.stock} un.</span>
                  <button
                    type="button" className="muted" style={{ background: "none", border: "none", padding: 0, cursor: "pointer", fontSize: "0.9rem" }}
                    onClick={() => setVariantesNuevas((prev) => prev.filter((_, j) => j !== i))}
                  >
                    ×
                  </button>
                </span>
              </div>
            ))}
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
              <select value={tipoNuevo} onChange={(e) => setTipoNuevo(e.target.value)} className="input-suelto" style={{ width: "auto", fontSize: "0.8rem" }}>
                {TIPOS_PRENDA.map((t) => <option key={t} value={t}>{t}</option>)}
              </select>
              <select value={tallaNueva} onChange={(e) => setTallaNueva(e.target.value)} className="input-suelto" style={{ width: "auto", fontSize: "0.8rem" }}>
                {TALLAS.map((t) => <option key={t} value={t}>{t}</option>)}
              </select>
              <input
                type="text" value={colorNuevo} onChange={(e) => setColorNuevo(e.target.value)}
                placeholder="Color (ej: Negro)" maxLength={40} list="colores-merch"
                className="input-suelto" style={{ width: 120, fontSize: "0.8rem" }}
              />
              <input
                type="number" min={0} value={stockVarianteNueva}
                onChange={(e) => setStockVarianteNueva(Math.max(0, Number(e.target.value) || 0))}
                className="input-suelto" style={{ width: 70, fontSize: "0.8rem" }}
              />
              <button type="button" className="boton-secundario" style={{ width: "auto", padding: "6px 10px", fontSize: "0.78rem" }} onClick={agregarVarianteNueva}>
                + Agregar
              </button>
            </div>
          </div>
        )}
        <button className="boton" type="submit" disabled={creando}>{creando ? "Guardando…" : "Agregar al catálogo"}</button>
      </form>

      <div style={{ display: "flex", flexDirection: "column", gap: 10, marginTop: 10 }}>
        {productos?.map((p) => (
          <ProductoFila
            key={p.id}
            producto={p}
            ocupado={ocupado}
            onAgregarFoto={(f) => agregarFotoProducto(p.id, fotosDe(p), f)}
            onQuitarFoto={(i) => quitarFotoProducto(p.id, fotosDe(p), i)}
            onActivo={(v) => cambiarActivo(p.id, v)}
            onMovimiento={(tipo, cant, metodo, nota, varianteId) => registrarMovimiento(p.id, tipo, cant, metodo, nota, varianteId)}
            onReservar={(cant, solicitante, metodo, nota, telefono, correo, varianteId) =>
              reservarProducto(p.id, cant, solicitante, metodo, nota, telefono, correo, varianteId)}
            onAgregarVariante={(tipo, talla, color, stock) => agregarVarianteExistente(p.id, tipo, talla, color, stock)}
            onEditarProducto={(cambios) => editarProducto(p.id, cambios)}
            onEditarVariante={(varianteId, cambios) => editarVariante(p.id, varianteId, cambios)}
            onEliminarVariante={(varianteId) => eliminarVariante(p.id, varianteId)}
            onEliminarProducto={() => eliminarProducto(p.id)}
          />
        ))}
        {productos?.length === 0 && <p className="muted">Todavía no hay productos en el catálogo.</p>}
      </div>

      <div style={{ marginTop: 14 }}>
        <p className="muted" style={{ margin: "0 0 8px", fontSize: "0.8rem" }}>Informe de ingresos</p>
        <div style={{ display: "flex", gap: 10, flexWrap: "wrap", alignItems: "flex-end" }}>
          <div className="campo" style={{ flex: 1, minWidth: 130 }}>
            <label>Desde</label>
            <input type="date" value={desde} onChange={(e) => setDesde(e.target.value)} />
          </div>
          <div className="campo" style={{ flex: 1, minWidth: 130 }}>
            <label>Hasta</label>
            <input type="date" value={hasta} onChange={(e) => setHasta(e.target.value)} />
          </div>
          <div className="campo" style={{ flex: 1, minWidth: 130 }}>
            <label>Categoría</label>
            <select value={categoriaInforme} onChange={(e) => setCategoriaInforme(e.target.value)}>
              <option value="">Todas</option>
              {CATEGORIAS_MERCH.map((c) => <option key={c} value={c}>{c}</option>)}
            </select>
          </div>
          <button
            type="button" className="boton-secundario" style={{ width: "auto", padding: "0 14px", height: 44 }}
            onClick={generarInforme} disabled={cargandoInforme}
          >
            {cargandoInforme ? "Generando…" : "Generar informe"}
          </button>
        </div>

        {informe && (
          <div style={{ marginTop: 12 }}>
            <p style={{ margin: "0 0 8px", fontSize: "0.85rem" }}>
              <b>{clp(informe.ingresosTotales)}</b> en ingresos · <b>{informe.unidadesTotales}</b> unidades vendidas entre {informe.desde} y {informe.hasta}
              {informe.categoria && <> · categoría <b>{informe.categoria}</b></>}
            </p>
            {/* Desglose por categoría: siempre viene calculado sobre TODAS las
             * ventas del rango (sin filtrar), así que solo tiene sentido
             * mostrarlo cuando se está viendo "Todas" — filtrado por una
             * categoría ya se ve ese detalle en "más vendidos" de abajo. */}
            {!informe.categoria && informe.porCategoria.length > 0 && (
              <div style={{ marginBottom: 12 }}>
                <p className="muted" style={{ margin: "0 0 6px", fontSize: "0.8rem" }}>Por categoría</p>
                {informe.porCategoria.map((c) => (
                  <div key={c.categoria} className="eco-row">
                    <div>
                      <b>{c.categoria}</b>
                      <small>{c.ventas} {c.ventas === 1 ? "venta" : "ventas"}</small>
                    </div>
                    <span className="eco-badge ok">{c.unidades} un. · {clp(c.ingresos)}</span>
                  </div>
                ))}
              </div>
            )}
            {informe.masVendidos.length === 0 && <p className="muted">Sin ventas en ese rango.</p>}
            {informe.masVendidos.map((v) => (
              <div key={v.producto_id} className="eco-row">
                <div>
                  <b>{v.nombre}</b>
                  <small>{v.ventas} {v.ventas === 1 ? "venta" : "ventas"}</small>
                </div>
                <span className="eco-badge ok">{v.unidades} un. · {clp(v.ingresos)}</span>
              </div>
            ))}

            {informe.movimientos.length > 0 && (
              <div style={{ marginTop: 16 }}>
                <p className="muted" style={{ margin: "0 0 8px", fontSize: "0.8rem" }}>
                  Ventas del rango — para anular una por error (cambia el stock y deja de contar en el informe)
                </p>
                <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                  {informe.movimientos.map((v) => (
                    <div key={v.id} className="eco-row" style={{ flexWrap: "wrap", rowGap: 6, opacity: v.anulado ? 0.55 : 1 }}>
                      <div>
                        <b>{v.nombre}</b> × {v.cantidad}
                        <small>
                          {v.fecha}{v.metodo_pago ? ` · ${v.metodo_pago}` : ""}{v.monto != null ? ` · ${clp(v.monto)}` : ""}
                          {v.nota ? ` · ${v.nota}` : ""}
                        </small>
                      </div>
                      {v.anulado ? (
                        <span className="eco-badge bad">Anulada</span>
                      ) : (
                        <button
                          type="button" className="boton-secundario" style={{ width: "auto", padding: "6px 10px", fontSize: "0.78rem" }}
                          disabled={ocupado === `venta-${v.id}`} onClick={() => anularVenta(v.id)}
                        >
                          {ocupado === `venta-${v.id}` ? "…" : "Anular"}
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
    </>
  );
}

function ProductoFila({
  producto, ocupado, onAgregarFoto, onQuitarFoto, onActivo, onMovimiento, onReservar, onAgregarVariante,
  onEditarProducto, onEditarVariante, onEliminarVariante, onEliminarProducto,
}: {
  producto: Producto;
  ocupado: number | string | null;
  onAgregarFoto: (file: File) => void;
  onQuitarFoto: (index: number) => void;
  onActivo: (v: boolean) => void;
  onMovimiento: (tipo: "Entrada" | "Venta", cantidad: number, metodoPago?: MetodoPago, nota?: string, varianteId?: number) => void;
  onReservar: (
    cantidad: number, solicitante: string, metodoPago: "Transferencia" | "Presencial",
    nota?: string, telefono?: string, correo?: string, varianteId?: number
  ) => void;
  onAgregarVariante: (tipo: string, talla: string, color: string, stock: number) => void;
  onEditarProducto: (cambios: { nombre: string; descripcion?: string; precio: number; categoria: string }) => void;
  onEditarVariante: (varianteId: number, cambios: { tipo?: string; talla?: string; color?: string; stock?: number }) => void;
  onEliminarVariante: (varianteId: number) => void;
  onEliminarProducto: () => void;
}) {
  // number | "": permite dejar el campo vacío mientras se escribe (p.ej.
  // borrar "1" para tipear otra cantidad) — forzar a 1 en cada tecla
  // impide borrar para reemplazar el valor. Se usa cantidadValida (>= 1)
  // al cargar stock o registrar la venta.
  const [cantidad, setCantidad] = useState<number | "">(1);
  const cantidadValida = Math.max(1, Number(cantidad) || 1);
  const [metodoPago, setMetodoPago] = useState<MetodoPago>("Efectivo");
  // Nota libre para la venta (p.ej. "Reservado, retira el 5/12") — queda
  // guardada en el movimiento y se ve en el informe; se limpia después de
  // registrar para no arrastrarla a la próxima venta.
  const [nota, setNota] = useState("");
  // Reserva manual (José, 29-nov: "Registrar venta" no dejaba separar un
  // paso de reserva — alguien que se lleva algo sin pagar/retirar todavía).
  // Crea una solicitud "Reservada" de verdad: aparece en "Solicitudes de
  // compra pendientes" con los mismos botones "Anular reserva"/"Entregar".
  const [reservando, setReservando] = useState(false);
  const [nombreReserva, setNombreReserva] = useState("");
  const [metodoPagoReserva, setMetodoPagoReserva] = useState<"Transferencia" | "Presencial">("Presencial");
  const [telefonoReserva, setTelefonoReserva] = useState("");
  const [correoReserva, setCorreoReserva] = useState("");
  const subiendoFoto = ocupado === `foto-${producto.id}`;
  const cambiandoActivo = ocupado === `activo-${producto.id}`;
  const moviendo = ocupado === `mov-${producto.id}`;
  const reservandoAhora = ocupado === `reserva-${producto.id}`;
  const fotos = fotosDe(producto);

  // Vestuario: el stock vive por talla+color, así que Cargar/Vender/Reservar
  // necesitan saber cuál — José, 29-nov: "se escoge el color, la talla,
  // entonces así se va disminuyendo".
  const tieneVariantes = producto.variantes.length > 0;
  const [varianteId, setVarianteId] = useState<number | "">(producto.variantes[0]?.id ?? "");
  const [agregandoVariante, setAgregandoVariante] = useState(false);
  const [tipoVarianteNueva, setTipoVarianteNueva] = useState<string>(TIPOS_PRENDA[0]);
  const [tallaVarianteNueva, setTallaVarianteNueva] = useState<string>(TALLAS[0]);
  const [colorVarianteNueva, setColorVarianteNueva] = useState("");
  const [stockVarianteNueva, setStockVarianteNueva] = useState(0);

  // Editar nombre/descripción/precio/categoría y corregir las tallas/
  // colores ya cargadas (José, 29-nov: "subí las poleras pero tengo que
  // editar") — valores partidos del producto solo al abrir el panel, para
  // no pisar lo que se está escribiendo si llega una recarga mientras tanto.
  const [editando, setEditando] = useState(false);
  const [nombreEdit, setNombreEdit] = useState(producto.nombre);
  const [descripcionEdit, setDescripcionEdit] = useState(producto.descripcion ?? "");
  const [precioEdit, setPrecioEdit] = useState(producto.precio);
  const [categoriaEdit, setCategoriaEdit] = useState(producto.categoria);
  const [variantesEdit, setVariantesEdit] = useState<Record<number, { tipo: string; talla: string; color: string; stock: number }>>({});
  const editandoId = ocupado === `editar-${producto.id}`;
  // Confirmación en dos pasos para borrar el producto completo (distinto de
  // "Ocultar", que es reversible) — José, 10-dic: necesita poder eliminar
  // productos de prueba, no solo ocultarlos.
  const [confirmandoEliminar, setConfirmandoEliminar] = useState(false);
  const eliminandoProducto = ocupado === `eliminar-${producto.id}`;

  function abrirEdicion() {
    setNombreEdit(producto.nombre);
    setDescripcionEdit(producto.descripcion ?? "");
    setPrecioEdit(producto.precio);
    setCategoriaEdit(producto.categoria);
    setVariantesEdit(Object.fromEntries(producto.variantes.map((v) => [v.id, { tipo: v.tipo, talla: v.talla, color: v.color, stock: v.stock }])));
    setEditando(true);
  }

  return (
    <div className="tarjeta" style={{ display: "flex", flexDirection: "column", gap: 8 }}>
      <div style={{ display: "flex", gap: 10, alignItems: "flex-start" }}>
        <div style={{ flex: 1 }}>
          <b>{producto.nombre}</b>{!producto.activo && <span className="muted"> · oculto de la vitrina</span>}
          <div className="muted" style={{ fontSize: "0.78rem" }}>{producto.categoria} · {clp(producto.precio)} · stock {producto.stock}</div>
          {tieneVariantes && (
            <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginTop: 4 }}>
              {producto.variantes.map((v) => (
                <span key={v.id} className="chip" style={{ fontSize: "0.68rem", padding: "2px 8px", minHeight: "auto" }}>
                  {v.tipo} · {v.talla}{v.color ? ` · ${v.color}` : ""}: {v.stock}
                </span>
              ))}
            </div>
          )}
        </div>
        <span style={{ display: "flex", gap: 6, flexShrink: 0 }}>
          <button
            type="button" className="boton-secundario" style={{ width: "auto", padding: "6px 10px", fontSize: "0.76rem" }}
            onClick={() => (editando ? setEditando(false) : abrirEdicion())}
          >
            {editando ? "Cerrar" : "Editar"}
          </button>
          <button
            type="button" className="boton-secundario" style={{ width: "auto", padding: "6px 10px", fontSize: "0.76rem" }}
            disabled={cambiandoActivo} onClick={() => onActivo(!producto.activo)}
          >
            {producto.activo ? "Ocultar" : "Mostrar"}
          </button>
        </span>
      </div>

      {editando && (
        <div className="tarjeta" style={{ display: "flex", flexDirection: "column", gap: 8, padding: 10 }}>
          <div className="campo">
            <label>Nombre</label>
            <input value={nombreEdit} onChange={(e) => setNombreEdit(e.target.value)} maxLength={80} />
          </div>
          <div className="campo">
            <label>Categoría</label>
            <select value={categoriaEdit} onChange={(e) => setCategoriaEdit(e.target.value)}>
              {CATEGORIAS_MERCH.map((c) => <option key={c} value={c}>{c}</option>)}
            </select>
          </div>
          <div className="campo">
            <label>Descripción</label>
            <input value={descripcionEdit} onChange={(e) => setDescripcionEdit(e.target.value)} placeholder={placeholderDescripcion(categoriaEdit)} maxLength={200} />
          </div>
          <div className="campo">
            <label>Precio</label>
            <input type="number" min={0} step={1} value={precioEdit} onChange={(e) => setPrecioEdit(Math.max(0, Number(e.target.value) || 0))} />
          </div>

          {categoriaEdit === "Vestuario" && (
            <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
              <p className="muted" style={{ margin: 0, fontSize: "0.78rem" }}>Prendas, tallas y colores</p>
              {producto.variantes.map((v) => {
                const edit = variantesEdit[v.id] ?? { tipo: v.tipo, talla: v.talla, color: v.color, stock: v.stock };
                const ocupadaVariante = ocupado === `variante-${v.id}`;
                return (
                  <div key={v.id} style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center" }}>
                    <select
                      value={edit.tipo} className="input-suelto" style={{ width: "auto", fontSize: "0.76rem" }}
                      onChange={(e) => setVariantesEdit((prev) => ({ ...prev, [v.id]: { ...edit, tipo: e.target.value } }))}
                    >
                      {TIPOS_PRENDA.map((t) => <option key={t} value={t}>{t}</option>)}
                    </select>
                    <select
                      value={edit.talla} className="input-suelto" style={{ width: "auto", fontSize: "0.76rem" }}
                      onChange={(e) => setVariantesEdit((prev) => ({ ...prev, [v.id]: { ...edit, talla: e.target.value } }))}
                    >
                      {TALLAS.map((t) => <option key={t} value={t}>{t}</option>)}
                    </select>
                    <input
                      type="text" value={edit.color} placeholder="Color" maxLength={40} list="colores-merch"
                      className="input-suelto" style={{ width: 100, fontSize: "0.76rem" }}
                      onChange={(e) => setVariantesEdit((prev) => ({ ...prev, [v.id]: { ...edit, color: e.target.value } }))}
                    />
                    <input
                      type="number" min={0} value={edit.stock}
                      className="input-suelto" style={{ width: 64, fontSize: "0.76rem" }}
                      onChange={(e) => setVariantesEdit((prev) => ({ ...prev, [v.id]: { ...edit, stock: Math.max(0, Number(e.target.value) || 0) } }))}
                    />
                    <button
                      type="button" className="boton-secundario" style={{ width: "auto", padding: "6px 10px", fontSize: "0.74rem" }}
                      disabled={ocupadaVariante}
                      onClick={() => onEditarVariante(v.id, edit)}
                    >
                      {ocupadaVariante ? "…" : "Guardar"}
                    </button>
                    <button
                      type="button" className="muted" style={{ background: "none", border: "none", padding: 0, cursor: "pointer", fontSize: "0.9rem" }}
                      disabled={ocupadaVariante}
                      onClick={() => onEliminarVariante(v.id)}
                    >
                      ×
                    </button>
                  </div>
                );
              })}
              <div style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center" }}>
                <select value={tipoVarianteNueva} onChange={(e) => setTipoVarianteNueva(e.target.value)} className="input-suelto" style={{ width: "auto", fontSize: "0.76rem" }}>
                  {TIPOS_PRENDA.map((t) => <option key={t} value={t}>{t}</option>)}
                </select>
                <select value={tallaVarianteNueva} onChange={(e) => setTallaVarianteNueva(e.target.value)} className="input-suelto" style={{ width: "auto", fontSize: "0.76rem" }}>
                  {TALLAS.map((t) => <option key={t} value={t}>{t}</option>)}
                </select>
                <input
                  type="text" value={colorVarianteNueva} onChange={(e) => setColorVarianteNueva(e.target.value)}
                  placeholder="Color" maxLength={40} list="colores-merch" className="input-suelto" style={{ width: 110, fontSize: "0.76rem" }}
                />
                <input
                  type="number" min={0} value={stockVarianteNueva} placeholder="Stock"
                  className="input-suelto" style={{ width: 64, fontSize: "0.76rem" }}
                  onChange={(e) => setStockVarianteNueva(Math.max(0, Number(e.target.value) || 0))}
                />
                <button
                  type="button" className="boton-secundario" style={{ width: "auto", padding: "6px 10px", fontSize: "0.76rem" }}
                  onClick={() => {
                    onAgregarVariante(tipoVarianteNueva, tallaVarianteNueva, colorVarianteNueva.trim(), stockVarianteNueva);
                    setColorVarianteNueva(""); setStockVarianteNueva(0);
                  }}
                >
                  + Agregar talla/color
                </button>
              </div>
            </div>
          )}

          <div>
            <p className="muted" style={{ margin: "0 0 6px", fontSize: "0.78rem" }}>Fotos</p>
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
              {fotos.map((foto, i) => (
                <div key={i} style={{ position: "relative" }}>
                  {foto.startsWith("data:") ? (
                    // Foto recién elegida, todavía no subida (preview local) —
                    // next/image no optimiza data: URLs, así que se muestra tal cual.
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={foto} alt="" style={{ width: 48, height: 48, borderRadius: 8, objectFit: "cover" }} />
                  ) : (
                    <Image src={foto} alt="" width={48} height={48} style={{ borderRadius: 8, objectFit: "cover" }} />
                  )}
                  <button
                    type="button" disabled={subiendoFoto} onClick={() => onQuitarFoto(i)}
                    aria-label="Borrar esta foto"
                    style={{
                      position: "absolute", top: -8, right: -8, width: 26, height: 26, borderRadius: "50%",
                      background: "var(--danger)", color: "#fff", border: "2px solid var(--fondo)", cursor: "pointer",
                      fontSize: "0.85rem", lineHeight: 1, fontWeight: 700,
                    }}
                  >
                    ×
                  </button>
                </div>
              ))}
              {fotos.length === 0 && <div style={{ width: 48, height: 48, borderRadius: 8, background: "var(--surface-2)" }} />}
              {fotos.length < MAX_FOTOS && (
                <>
                  <label className="boton-secundario" style={{ display: "inline-block", width: "auto", fontSize: "0.76rem", padding: "6px 10px", cursor: "pointer" }}>
                    {subiendoFoto ? "…" : "Cámara"}
                    <input
                      type="file" accept="image/*" capture="environment" disabled={subiendoFoto} style={{ display: "none" }}
                      onChange={(e) => { const f = e.target.files?.[0]; if (f) onAgregarFoto(f); e.target.value = ""; }}
                    />
                  </label>
                  <label className="boton-secundario" style={{ display: "inline-block", width: "auto", fontSize: "0.76rem", padding: "6px 10px", cursor: "pointer" }}>
                    {subiendoFoto ? "…" : "Galería"}
                    <input
                      type="file" accept="image/*" disabled={subiendoFoto} style={{ display: "none" }}
                      onChange={(e) => { const f = e.target.files?.[0]; if (f) onAgregarFoto(f); e.target.value = ""; }}
                    />
                  </label>
                </>
              )}
            </div>
          </div>

          <button
            type="button" className="boton" style={{ width: "auto", padding: "8px 14px", alignSelf: "flex-start" }}
            disabled={editandoId || !nombreEdit.trim()}
            onClick={() => onEditarProducto({ nombre: nombreEdit.trim(), descripcion: descripcionEdit.trim() || undefined, precio: precioEdit, categoria: categoriaEdit })}
          >
            {editandoId ? "Guardando…" : "Guardar cambios"}
          </button>

          <div style={{ borderTop: "1px solid var(--surface-2)", paddingTop: 8, marginTop: 4 }}>
            {!confirmandoEliminar ? (
              <button
                type="button" className="muted"
                style={{ background: "none", border: "none", padding: 0, cursor: "pointer", fontSize: "0.78rem", color: "var(--danger)" }}
                onClick={() => setConfirmandoEliminar(true)}
              >
                Eliminar producto del catálogo
              </button>
            ) : (
              <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
                <span style={{ fontSize: "0.78rem" }}>¿Eliminar &quot;{producto.nombre}&quot; para siempre? No se puede deshacer.</span>
                <button
                  type="button" disabled={eliminandoProducto}
                  style={{ background: "var(--danger)", color: "#fff", border: "none", borderRadius: 8, padding: "6px 10px", fontSize: "0.76rem", cursor: "pointer" }}
                  onClick={onEliminarProducto}
                >
                  {eliminandoProducto ? "Eliminando…" : "Sí, eliminar"}
                </button>
                <button
                  type="button" className="boton-secundario" style={{ width: "auto", padding: "6px 10px", fontSize: "0.76rem" }}
                  disabled={eliminandoProducto}
                  onClick={() => setConfirmandoEliminar(false)}
                >
                  Cancelar
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {tieneVariantes && (
        <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
          <select
            value={varianteId} onChange={(e) => setVarianteId(Number(e.target.value))}
            className="input-suelto" style={{ width: "auto", fontSize: "0.78rem" }}
          >
            {producto.variantes.map((v) => (
              <option key={v.id} value={v.id}>{v.tipo} · {v.talla}{v.color ? ` · ${v.color}` : ""} (quedan {v.stock})</option>
            ))}
          </select>
          <button
            type="button" className="muted" style={{ background: "none", border: "none", padding: 0, fontSize: "0.76rem", textDecoration: "underline", cursor: "pointer" }}
            onClick={() => setAgregandoVariante((v) => !v)}
          >
            {agregandoVariante ? "Cerrar" : "+ Talla/color nueva"}
          </button>
        </div>
      )}
      {agregandoVariante && (
        <div className="tarjeta" style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center", padding: 10 }}>
          <select value={tipoVarianteNueva} onChange={(e) => setTipoVarianteNueva(e.target.value)} className="input-suelto" style={{ width: "auto", fontSize: "0.76rem" }}>
            {TIPOS_PRENDA.map((t) => <option key={t} value={t}>{t}</option>)}
          </select>
          <select value={tallaVarianteNueva} onChange={(e) => setTallaVarianteNueva(e.target.value)} className="input-suelto" style={{ width: "auto", fontSize: "0.76rem" }}>
            {TALLAS.map((t) => <option key={t} value={t}>{t}</option>)}
          </select>
          <input
            type="text" value={colorVarianteNueva} onChange={(e) => setColorVarianteNueva(e.target.value)}
            placeholder="Color" maxLength={40} list="colores-merch" className="input-suelto" style={{ width: 110, fontSize: "0.76rem" }}
          />
          <input
            type="number" min={0} value={stockVarianteNueva} placeholder="Stock"
            className="input-suelto" style={{ width: 64, fontSize: "0.76rem" }}
            onChange={(e) => setStockVarianteNueva(Math.max(0, Number(e.target.value) || 0))}
          />
          <button
            type="button" className="boton-secundario" style={{ width: "auto", padding: "6px 10px", fontSize: "0.76rem" }}
            onClick={() => {
              onAgregarVariante(tipoVarianteNueva, tallaVarianteNueva, colorVarianteNueva.trim(), stockVarianteNueva);
              setColorVarianteNueva(""); setStockVarianteNueva(0); setAgregandoVariante(false);
            }}
          >
            Agregar
          </button>
        </div>
      )}
      <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
        <input
          type="number" min={1} value={cantidad}
          onChange={(e) => setCantidad(e.target.value === "" ? "" : Number(e.target.value))}
          onBlur={() => setCantidad(cantidadValida)}
          className="input-suelto" style={{ width: 70 }}
        />
        <button
          type="button" className="boton-secundario" style={{ width: "auto", padding: "6px 10px", fontSize: "0.76rem" }}
          disabled={moviendo || (tieneVariantes && !varianteId)}
          onClick={() => onMovimiento("Entrada", cantidadValida, undefined, undefined, tieneVariantes ? Number(varianteId) : undefined)}
        >
          + Cargar stock
        </button>
        <select
          value={metodoPago} onChange={(e) => setMetodoPago(e.target.value as MetodoPago)}
          className="input-suelto" style={{ width: "auto", fontSize: "0.76rem" }}
        >
          <option value="Efectivo">Efectivo</option>
          <option value="Transferencia">Transferencia</option>
          <option value="Tarjeta">Tarjeta</option>
        </select>
        <input
          type="text" value={nota} onChange={(e) => setNota(e.target.value)}
          placeholder="Nota (ej: reservado, retira el 5/12)" maxLength={300}
          className="input-suelto" style={{ flex: 1, minWidth: 160, fontSize: "0.76rem" }}
        />
        <button
          type="button" className="boton-secundario" style={{ width: "auto", padding: "6px 10px", fontSize: "0.76rem" }}
          disabled={moviendo || (tieneVariantes && !varianteId)}
          onClick={() => {
            onMovimiento("Venta", cantidadValida, metodoPago, nota.trim() || undefined, tieneVariantes ? Number(varianteId) : undefined);
            setNota("");
          }}
        >
          Registrar venta
        </button>
        <button
          type="button" className="muted" style={{ background: "none", border: "none", padding: 0, fontSize: "0.76rem", textDecoration: "underline", cursor: "pointer" }}
          onClick={() => setReservando((v) => !v)}
        >
          {reservando ? "Cerrar" : "Reservar para alguien ›"}
        </button>
      </div>

      {reservando && (
        <div className="tarjeta" style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center", padding: 10 }}>
          <input
            type="text" value={nombreReserva} onChange={(e) => setNombreReserva(e.target.value)}
            placeholder="Nombre de quien reserva" maxLength={120}
            className="input-suelto" style={{ flex: 1, minWidth: 140, fontSize: "0.76rem" }}
          />
          <select
            value={metodoPagoReserva} onChange={(e) => setMetodoPagoReserva(e.target.value as "Transferencia" | "Presencial")}
            className="input-suelto" style={{ width: "auto", fontSize: "0.76rem" }}
          >
            <option value="Presencial">Paga al retirar</option>
            <option value="Transferencia">Ya transfirió</option>
          </select>
          <input
            type="text" value={telefonoReserva} onChange={(e) => setTelefonoReserva(e.target.value)}
            placeholder="Teléfono (opcional)" maxLength={60}
            className="input-suelto" style={{ width: 140, fontSize: "0.76rem" }}
          />
          <input
            type="email" value={correoReserva} onChange={(e) => setCorreoReserva(e.target.value)}
            placeholder="Correo (opcional, para avisarle)" maxLength={160}
            className="input-suelto" style={{ flex: 1, minWidth: 160, fontSize: "0.76rem" }}
          />
          <button
            type="button" className="boton" style={{ width: "auto", padding: "6px 10px", fontSize: "0.76rem" }}
            disabled={reservandoAhora || !nombreReserva.trim() || (tieneVariantes && !varianteId)}
            onClick={() => {
              onReservar(
                cantidadValida, nombreReserva.trim(), metodoPagoReserva,
                nota.trim() || undefined, telefonoReserva.trim() || undefined, correoReserva.trim() || undefined,
                tieneVariantes ? Number(varianteId) : undefined
              );
              setNombreReserva(""); setNota(""); setTelefonoReserva(""); setCorreoReserva(""); setReservando(false);
            }}
          >
            {reservandoAhora ? "…" : "Reservar"}
          </button>
        </div>
      )}
    </div>
  );
}
