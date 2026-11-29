import { createClient } from "@/lib/supabase/server";
import { ok, fail, fromSupabaseError } from "@/lib/api-helpers";
import { CAMPUS, CATEGORIAS_MERCH } from "@/lib/sesiones";

/**
 * Informe del catálogo general de Merch: stock actual + ventas (ingresos,
 * unidades, más vendido) en el rango de fechas pedido. precio_unitario/monto
 * ya quedaron congelados al momento de cada venta (ver
 * merch_producto_registrar_movimiento), así que el ingreso del informe no
 * cambia aunque después se edite el precio del producto.
 */
export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const campus = CAMPUS.find((c) => c === searchParams.get("campus"));
  if (!campus) return fail("Falta el campus.", 400);
  const desde = searchParams.get("desde") || undefined;
  const hasta = searchParams.get("hasta") || undefined;
  // "categoria" es opcional — sin ella (o "Todas") el informe junta todo,
  // pero igual arma "porCategoria" para el desglose (José, 29-nov: "ver el
  // informe si es general o por categoría").
  const categoriaParam = searchParams.get("categoria");
  const categoria = CATEGORIAS_MERCH.find((c) => c === categoriaParam);

  const supabase = await createClient();

  const { data: todosLosProductos, error: errProd } = await supabase
    .from("merch_productos")
    .select("*")
    .eq("campus", campus);
  if (errProd) return fromSupabaseError(errProd);

  const productos = categoria
    ? (todosLosProductos ?? []).filter((p) => p.categoria === categoria)
    : (todosLosProductos ?? []);
  const infoPorId = new Map((todosLosProductos ?? []).map((p) => [p.id, { nombre: p.nombre, categoria: p.categoria }]));
  const idsEnCategoria = categoria ? new Set(productos.map((p) => p.id)) : null;

  let movQuery = supabase
    .from("merch_producto_movimientos")
    .select("*")
    .eq("campus", campus)
    .eq("tipo_mov", "Venta")
    .order("fecha", { ascending: false });
  if (desde) movQuery = movQuery.gte("fecha", desde);
  if (hasta) movQuery = movQuery.lte("fecha", hasta);

  const { data: ventasTodas, error: errMov } = await movQuery;
  if (errMov) return fromSupabaseError(errMov);

  // Si hay filtro de categoría, el detalle y los totales solo consideran
  // ventas de productos de esa categoría — pero "porCategoria" siempre se
  // calcula sobre TODAS las ventas del rango, sin filtrar, para que el
  // desglose general no dependa de qué categoría esté seleccionada.
  const ventas = idsEnCategoria ? (ventasTodas ?? []).filter((v) => idsEnCategoria.has(v.producto_id)) : (ventasTodas ?? []);

  // Una venta anulada (ver /api/merch/productos/movimientos/[id]/anular)
  // sigue en la lista de "detalle" para poder verla (marcada), pero deja
  // de contar en los totales, el ranking de más vendidos y el desglose.
  const porProducto = new Map<number, { producto_id: number; nombre: string; unidades: number; ingresos: number; ventas: number }>();
  const porCategoria = new Map<string, { categoria: string; unidades: number; ingresos: number; ventas: number }>();
  let ingresosTotales = 0;
  let unidadesTotales = 0;
  for (const v of ventas) {
    if (v.anulado) continue;
    ingresosTotales += v.monto ?? 0;
    unidadesTotales += v.cantidad;
    const info = infoPorId.get(v.producto_id);
    const actual = porProducto.get(v.producto_id) ?? {
      producto_id: v.producto_id,
      nombre: info?.nombre ?? "(producto eliminado)",
      unidades: 0,
      ingresos: 0,
      ventas: 0,
    };
    actual.unidades += v.cantidad;
    actual.ingresos += v.monto ?? 0;
    actual.ventas += 1;
    porProducto.set(v.producto_id, actual);
  }
  for (const v of ventasTodas ?? []) {
    if (v.anulado) continue;
    const cat = infoPorId.get(v.producto_id)?.categoria ?? "Otros";
    const actual = porCategoria.get(cat) ?? { categoria: cat, unidades: 0, ingresos: 0, ventas: 0 };
    actual.unidades += v.cantidad;
    actual.ingresos += v.monto ?? 0;
    actual.ventas += 1;
    porCategoria.set(cat, actual);
  }

  const detalle = ventas.map((v) => ({ ...v, nombre: infoPorId.get(v.producto_id)?.nombre ?? "(producto eliminado)" }));

  return ok({
    stock: productos,
    masVendidos: [...porProducto.values()].sort((a, b) => b.unidades - a.unidades),
    porCategoria: [...porCategoria.values()].sort((a, b) => b.ingresos - a.ingresos),
    ingresosTotales,
    unidadesTotales,
    movimientos: detalle,
    categoria: categoria ?? null,
    desde: desde ?? null,
    hasta: hasta ?? null,
  });
}
