/**
 * 14-dic, José: "los informes... los está entregando a través de texto...
 * tiene que generar un PDF bien ordenadito" + "que cumpla con los
 * estándares de un informe administrativo o de contabilidad".
 *
 * Antes, la pestaña "Informe" de Fondos/Finanzas solo mostraba un bloque
 * de texto plano (pensado para copiar/compartir por WhatsApp) — eso se
 * mantiene tal cual porque sigue siendo útil para un mensaje rápido, pero
 * ahora además se puede generar un PDF real: encabezado con el campus y
 * el período, un resumen financiero, tablas de detalle con subtotales
 * (aportes/gastos, con su fecha, descripción y monto) y un pie de página
 * con folio y fecha de generación — el formato que se espera de un
 * informe administrativo, no una lista de líneas sueltas.
 *
 * Se dibuja todo a mano con jsPDF (ya estaba en el proyecto, ver
 * reportes-cliente.ts) en vez de sumar jspdf-autotable, siguiendo el
 * mismo criterio de no agregar una librería nueva solo para esto.
 */
import { jsPDF } from "jspdf";

const MARGEN = 42;
const ANCHO_PAGINA = 595.28; // A4 en pt
const ALTO_PAGINA = 841.89;
const ANCHO_UTIL = ANCHO_PAGINA - MARGEN * 2;

const TINTA = "#1a1a1a";
const MUTED = "#6b6b6b";
const DORADO = "#8a6214"; // dorado oscurecido para imprenta — no el dorado vivo de la app
const LINEA = "#d8d2c4";
const VERDE = "#1a7a4f";
const ROJO = "#b3261e";

const fmt = (n: number) => `$${Math.round(n).toLocaleString("es-CL")}`;

type Col = { titulo: string; ancho: number; alinear?: "izq" | "der" };

/** Contexto que se va pasando mientras se arma el PDF: la página actual
 * y la posición Y, para poder paginar cuando una tabla no entra entera. */
type Cursor = { doc: jsPDF; y: number };

function nuevaPagina(doc: jsPDF) {
  doc.addPage();
  return MARGEN;
}

function asegurarEspacio(c: Cursor, alto: number) {
  if (c.y + alto > ALTO_PAGINA - MARGEN - 26) {
    c.y = nuevaPagina(c.doc);
  }
}

function encabezado(doc: jsPDF, opts: { titulo: string; subtitulo: string; periodo: string }) {
  let y = MARGEN;
  doc.setFont("helvetica", "bold");
  doc.setFontSize(16);
  doc.setTextColor(TINTA);
  doc.text("armglobal", MARGEN, y);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(9);
  doc.setTextColor(MUTED);
  doc.text(
    `Generado ${new Date().toLocaleString("es-CL", { dateStyle: "short", timeStyle: "short" })}`,
    ANCHO_PAGINA - MARGEN,
    y,
    { align: "right" },
  );
  y += 22;
  doc.setDrawColor(DORADO);
  doc.setLineWidth(1.4);
  doc.line(MARGEN, y, ANCHO_PAGINA - MARGEN, y);
  y += 20;

  doc.setFont("helvetica", "bold");
  doc.setFontSize(14);
  doc.setTextColor(TINTA);
  doc.text(opts.titulo, MARGEN, y);
  y += 16;
  doc.setFont("helvetica", "normal");
  doc.setFontSize(10.5);
  doc.setTextColor(MUTED);
  doc.text(`${opts.subtitulo} · ${opts.periodo}`, MARGEN, y);
  y += 20;
  return y;
}

/** Tarjetas de resumen (2 columnas, pares etiqueta/valor) — el "a simple
 * vista" de un informe de fondos: saldo, ingresos, gastos, variación. */
function resumen(c: Cursor, filas: { etiqueta: string; valor: string; color?: string }[]) {
  const colAncho = ANCHO_UTIL / 2;
  asegurarEspacio(c, Math.ceil(filas.length / 2) * 34 + 10);
  doc_tituloSeccion(c, "Resumen financiero");
  for (let i = 0; i < filas.length; i += 2) {
    const par = filas.slice(i, i + 2);
    par.forEach((f, idx) => {
      const x = MARGEN + idx * colAncho;
      c.doc.setFont("helvetica", "normal");
      c.doc.setFontSize(8.5);
      c.doc.setTextColor(MUTED);
      c.doc.text(f.etiqueta.toUpperCase(), x, c.y);
      c.doc.setFont("helvetica", "bold");
      c.doc.setFontSize(13);
      c.doc.setTextColor(f.color ?? TINTA);
      c.doc.text(f.valor, x, c.y + 15);
    });
    c.y += 34;
  }
  c.y += 8;
}

function doc_tituloSeccion(c: Cursor, titulo: string) {
  asegurarEspacio(c, 24);
  c.doc.setFont("helvetica", "bold");
  c.doc.setFontSize(10.5);
  c.doc.setTextColor(DORADO);
  c.doc.text(titulo.toUpperCase(), MARGEN, c.y);
  c.y += 6;
  c.doc.setDrawColor(LINEA);
  c.doc.setLineWidth(0.6);
  c.doc.line(MARGEN, c.y, ANCHO_PAGINA - MARGEN, c.y);
  c.y += 14;
}

/** Tabla de detalle con encabezado repetido si pagina, y una fila de
 * total al final (estándar en un informe contable). */
function tabla(c: Cursor, opts: { titulo: string; columnas: Col[]; filas: string[][]; total?: string; vacio: string }) {
  doc_tituloSeccion(c, opts.titulo);
  if (opts.filas.length === 0) {
    c.doc.setFont("helvetica", "italic");
    c.doc.setFontSize(9.5);
    c.doc.setTextColor(MUTED);
    c.doc.text(opts.vacio, MARGEN, c.y);
    c.y += 18;
    return;
  }

  const dibujarCabecera = () => {
    c.doc.setFont("helvetica", "bold");
    c.doc.setFontSize(8.5);
    c.doc.setTextColor(TINTA);
    let x = MARGEN;
    opts.columnas.forEach((col) => {
      c.doc.text(col.titulo.toUpperCase(), col.alinear === "der" ? x + col.ancho : x, c.y, {
        align: col.alinear === "der" ? "right" : "left",
      });
      x += col.ancho;
    });
    c.y += 6;
    c.doc.setDrawColor(LINEA);
    c.doc.setLineWidth(0.5);
    c.doc.line(MARGEN, c.y, ANCHO_PAGINA - MARGEN, c.y);
    c.y += 12;
  };

  dibujarCabecera();
  c.doc.setFont("helvetica", "normal");
  c.doc.setFontSize(9);

  for (const fila of opts.filas) {
    const alturaFila = 16;
    if (c.y + alturaFila > ALTO_PAGINA - MARGEN - 26) {
      c.y = nuevaPagina(c.doc);
      dibujarCabecera();
      c.doc.setFont("helvetica", "normal");
      c.doc.setFontSize(9);
    }
    let x = MARGEN;
    c.doc.setTextColor(TINTA);
    fila.forEach((valor, i) => {
      const col = opts.columnas[i];
      c.doc.text(valor, col.alinear === "der" ? x + col.ancho : x, c.y, {
        align: col.alinear === "der" ? "right" : "left",
        maxWidth: col.ancho - 4,
      });
      x += col.ancho;
    });
    c.y += alturaFila;
    c.doc.setDrawColor("#efece3");
    c.doc.setLineWidth(0.4);
    c.doc.line(MARGEN, c.y - 5, ANCHO_PAGINA - MARGEN, c.y - 5);
  }

  if (opts.total) {
    asegurarEspacio(c, 20);
    c.doc.setFont("helvetica", "bold");
    c.doc.setFontSize(9.5);
    c.doc.setTextColor(TINTA);
    c.doc.text("TOTAL", MARGEN, c.y);
    c.doc.text(opts.total, ANCHO_PAGINA - MARGEN, c.y, { align: "right" });
    c.y += 10;
  }
  c.y += 14;
}

function notaCierre(c: Cursor, cierre: { cerrado: boolean; por: string; cuando: string; auto: boolean }) {
  asegurarEspacio(c, 30);
  doc_tituloSeccion(c, "Estado del período");
  c.doc.setFont("helvetica", "normal");
  c.doc.setFontSize(9.5);
  c.doc.setTextColor(TINTA);
  const texto = cierre.cerrado
    ? `Período cerrado${cierre.auto ? " automáticamente por el sistema" : ` por ${cierre.por}`}${cierre.cuando ? ` el ${cierre.cuando}` : ""}.`
    : "Período aún abierto — pendiente de cierre.";
  c.doc.text(texto, MARGEN, c.y, { maxWidth: ANCHO_UTIL });
  c.y += 20;
}

function piePagina(doc: jsPDF) {
  const total = doc.getNumberOfPages();
  for (let i = 1; i <= total; i++) {
    doc.setPage(i);
    const y = ALTO_PAGINA - MARGEN + 10;
    doc.setDrawColor(LINEA);
    doc.setLineWidth(0.5);
    doc.line(MARGEN, y - 14, ANCHO_PAGINA - MARGEN, y - 14);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(8);
    doc.setTextColor(MUTED);
    doc.text("Documento generado automáticamente por armglobal.", MARGEN, y);
    doc.text(`Página ${i} de ${total}`, ANCHO_PAGINA - MARGEN, y, { align: "right" });
  }
}

/** 14-dic, José: "ya sea para enviar por correo o para descargarlo o
 * compartir" — en vez de armar un envío de correo propio (backend,
 * adjuntos, etc.), se usa el share nativo del teléfono/navegador con el
 * archivo: ahí el usuario elige Mail, Gmail, WhatsApp o lo que tenga
 * instalado. Donde no esté disponible (la mayoría de los navegadores de
 * escritorio), cae a la descarga directa de siempre. */
async function descargar(doc: jsPDF, archivo: string) {
  piePagina(doc);
  const nombre = archivo.endsWith(".pdf") ? archivo : `${archivo}.pdf`;

  if (typeof navigator !== "undefined" && typeof navigator.share === "function" && typeof navigator.canShare === "function") {
    try {
      const blob = doc.output("blob");
      const file = new File([blob], nombre, { type: "application/pdf" });
      if (navigator.canShare({ files: [file] })) {
        await navigator.share({ files: [file], title: nombre });
        return;
      }
    } catch {
      // El usuario canceló el share, o el navegador lo rechazó — cae a
      // la descarga de siempre, no es un error que haya que mostrar.
    }
  }
  doc.save(nombre);
}

// ---------------------------------------------------------------------
// Fondos (un área/equipo específico)
// ---------------------------------------------------------------------
type MovimientoFondo = {
  id: number;
  tipo: "aporte" | "gasto";
  fecha: string;
  monto: number;
  nombre?: string | null;
  comercio?: string | null;
  descripcion?: string | null;
  anulado: boolean;
};
type InformeFondo = {
  area: string;
  campus: string;
  mes: string;
  saldo: number;
  ingresos: number;
  egresos: number;
  cierre: { cerrado: boolean; por: string; cuando: string; auto: boolean };
  comparacion: { actual: number; anterior: number; pct: number };
  historico: number;
};

export async function generarInformeFondosPdf(inf: InformeFondo, movs: MovimientoFondo[] | null, nombreMes: string) {
  const doc = new jsPDF({ unit: "pt", format: "a4" });
  const c: Cursor = { doc, y: encabezado(doc, { titulo: `Informe de fondo — ${inf.area}`, subtitulo: inf.campus, periodo: nombreMes }) };

  const aportes = (movs ?? []).filter((m) => m.tipo === "aporte" && !m.anulado);
  const gastos = (movs ?? []).filter((m) => m.tipo === "gasto" && !m.anulado);
  const anulados = (movs ?? []).filter((m) => m.anulado);

  resumen(c, [
    { etiqueta: "Saldo actual", valor: fmt(inf.saldo) },
    { etiqueta: "Histórico acumulado", valor: fmt(inf.historico) },
    { etiqueta: `Ingresos (${aportes.length})`, valor: fmt(inf.ingresos), color: VERDE },
    { etiqueta: `Gastos (${gastos.length})`, valor: fmt(inf.egresos), color: ROJO },
    {
      etiqueta: "Variación vs. mes anterior",
      valor: `${inf.comparacion.pct >= 0 ? "+" : ""}${inf.comparacion.pct}% (${fmt(inf.comparacion.anterior)})`,
      color: inf.comparacion.pct >= 0 ? VERDE : ROJO,
    },
  ]);

  tabla(c, {
    titulo: "Detalle de aportes",
    columnas: [
      { titulo: "Fecha", ancho: 70 },
      { titulo: "Quién aporta", ancho: ANCHO_UTIL - 70 - 110 },
      { titulo: "Monto", ancho: 110, alinear: "der" },
    ],
    filas: aportes.map((m) => [m.fecha, m.nombre ?? "—", fmt(m.monto)]),
    total: fmt(aportes.reduce((s, m) => s + m.monto, 0)),
    vacio: "Sin aportes registrados este mes.",
  });

  tabla(c, {
    titulo: "Detalle de gastos",
    columnas: [
      { titulo: "Fecha", ancho: 62 },
      { titulo: "Comercio", ancho: 140 },
      { titulo: "Descripción", ancho: ANCHO_UTIL - 62 - 140 - 100 },
      { titulo: "Monto", ancho: 100, alinear: "der" },
    ],
    filas: gastos.map((m) => [m.fecha, m.comercio ?? "—", m.descripcion ?? "", fmt(m.monto)]),
    total: fmt(gastos.reduce((s, m) => s + m.monto, 0)),
    vacio: "Sin gastos registrados este mes.",
  });

  if (anulados.length > 0) {
    tabla(c, {
      titulo: "Movimientos anulados (fuera de los totales)",
      columnas: [
        { titulo: "Fecha", ancho: 70 },
        { titulo: "Detalle", ancho: ANCHO_UTIL - 70 - 110 },
        { titulo: "Monto", ancho: 110, alinear: "der" },
      ],
      filas: anulados.map((m) => [m.fecha, m.tipo === "aporte" ? (m.nombre ?? "—") : (m.comercio ?? "—"), fmt(m.monto)]),
      vacio: "",
    });
  }

  notaCierre(c, inf.cierre);
  await descargar(doc, `fondo-${inf.area}-${inf.mes}`.toLowerCase().replace(/\s+/g, "-"));
}

// ---------------------------------------------------------------------
// Finanzas (informe de campus completo)
// ---------------------------------------------------------------------
type InformeFinanzas = {
  campus: string;
  mes: string;
  ingresos: { total: number; encuentros: number; extraordinarios: number };
  egresos: number;
  porItem: Record<string, number>;
  saldo: number;
  gastos: { id: number; fecha: string; item: string; monto: number; comercio: string | null; descripcion: string; anulado: boolean }[];
  extras: { id: number; fecha: string; nombre: string; monto: number; metodo: string; descripcion: string | null; anulado: boolean }[];
  cierre: { cerrado: boolean; por: string; cuando: string; auto: boolean };
  comparacion: { actual: number; anterior: number; pct: number };
  historico: number;
  fondos: { area: string; ingresos: number; egresos: number; anterior: number; saldo: number }[];
};

export async function generarInformeFinanzasPdf(inf: InformeFinanzas, nombreMes: string) {
  const doc = new jsPDF({ unit: "pt", format: "a4" });
  const c: Cursor = { doc, y: encabezado(doc, { titulo: "Informe de finanzas", subtitulo: inf.campus, periodo: nombreMes }) };

  const gastosActivos = inf.gastos.filter((g) => !g.anulado);
  const extrasActivos = inf.extras.filter((e) => !e.anulado);

  resumen(c, [
    { etiqueta: "Saldo", valor: fmt(inf.saldo) },
    { etiqueta: "Histórico acumulado", valor: fmt(inf.historico) },
    { etiqueta: "Ingresos totales", valor: fmt(inf.ingresos.total), color: VERDE },
    { etiqueta: "Gastos totales", valor: fmt(inf.egresos), color: ROJO },
    { etiqueta: "Ingresos por encuentros", valor: fmt(inf.ingresos.encuentros) },
    { etiqueta: "Ingresos extraordinarios", valor: fmt(inf.ingresos.extraordinarios) },
    {
      etiqueta: "Variación vs. mes anterior",
      valor: `${inf.comparacion.pct >= 0 ? "+" : ""}${inf.comparacion.pct}% (${fmt(inf.comparacion.anterior)})`,
      color: inf.comparacion.pct >= 0 ? VERDE : ROJO,
    },
  ]);

  const itemsGasto = Object.entries(inf.porItem);
  if (itemsGasto.length > 0) {
    tabla(c, {
      titulo: "Gastos por ítem",
      columnas: [
        { titulo: "Ítem", ancho: ANCHO_UTIL - 110 },
        { titulo: "Monto", ancho: 110, alinear: "der" },
      ],
      filas: itemsGasto.map(([item, monto]) => [item, fmt(monto)]),
      total: fmt(itemsGasto.reduce((s, [, m]) => s + m, 0)),
      vacio: "",
    });
  }

  if (inf.fondos.length > 0) {
    tabla(c, {
      titulo: "Fondos de equipo",
      columnas: [
        { titulo: "Equipo", ancho: ANCHO_UTIL - 110 - 110 - 110 },
        { titulo: "Ingresos", ancho: 110, alinear: "der" },
        { titulo: "Gastos", ancho: 110, alinear: "der" },
        { titulo: "Saldo", ancho: 110, alinear: "der" },
      ],
      filas: inf.fondos.map((f) => [f.area, fmt(f.ingresos), fmt(f.egresos), fmt(f.saldo)]),
      vacio: "",
    });
  }

  tabla(c, {
    titulo: "Detalle de ingresos extraordinarios",
    columnas: [
      { titulo: "Fecha", ancho: 62 },
      { titulo: "Nombre", ancho: 150 },
      { titulo: "Método", ancho: 100 },
      { titulo: "Monto", ancho: ANCHO_UTIL - 62 - 150 - 100, alinear: "der" },
    ],
    filas: extrasActivos.map((e) => [e.fecha, e.nombre, e.metodo, fmt(e.monto)]),
    total: fmt(extrasActivos.reduce((s, e) => s + e.monto, 0)),
    vacio: "Sin ingresos extraordinarios este mes.",
  });

  tabla(c, {
    titulo: "Detalle de gastos",
    columnas: [
      { titulo: "Fecha", ancho: 62 },
      { titulo: "Ítem", ancho: 110 },
      { titulo: "Comercio", ancho: 110 },
      { titulo: "Monto", ancho: ANCHO_UTIL - 62 - 110 - 110, alinear: "der" },
    ],
    filas: gastosActivos.map((g) => [g.fecha, g.item, g.comercio ?? "—", fmt(g.monto)]),
    total: fmt(gastosActivos.reduce((s, g) => s + g.monto, 0)),
    vacio: "Sin gastos registrados este mes.",
  });

  notaCierre(c, inf.cierre);
  await descargar(doc, `finanzas-${inf.campus}-${inf.mes}`.toLowerCase().replace(/\s+/g, "-"));
}
