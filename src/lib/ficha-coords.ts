/**
 * 18-dic, José: "cambiemos el método" — en vez de reconstruir la ficha a
 * mano en HTML/CSS (donde siempre queda algo corrido/distinto), la app usa
 * ahora la IMAGEN REAL de la planilla (exportada directo de Google Drive
 * como PDF -> PNG, no una captura de pantalla) como fondo fijo — esa imagen
 * tiene el logo real, los colores reales, los 3 niveles de borde reales y
 * Montserrat real, porque es literalmente la hoja de cálculo dibujada por
 * Google. La app sólo escribe los DATOS encima, en la posición exacta de
 * cada casillero.
 *
 * Estas constantes (alturas de fila / anchos de columna en "pixeles de
 * Google Sheets") son las mismas que devuelve la API de Sheets
 * (rowMetadata/columnMetadata.pixelSize) para "JUEVES 8pm" — se usan para
 * calcular, para cualquier rango de filas/columnas, el % exacto (top/left/
 * width/height) donde cae ese casillero dentro de la imagen de fondo
 * (public/ficha-plantilla.png), sin importar a qué tamaño se achique la
 * imagen en pantalla (todo es porcentaje, no píxeles fijos).
 *
 * ROW_START/ROW_END/COL_START/COL_END: el rango de filas/columnas que
 * efectivamente quedó dentro de la imagen exportada (se verificó contra
 * las líneas de borde reales detectadas en la imagen, con <0.2% de error
 * promedio en 48 líneas horizontales y 7 verticales — no es un número
 * inventado).
 */

// 27-dic, José (voz): "cambia toda la imagen, desde el Drive" — se
// reemplazó la imagen de fondo por UNA SOLA plantilla compartida para
// los 3 servicios (antes solo existía la de "JUEVES 8pm"), construida
// exportando la hoja "DOMINGO 6pm" con sus celdas dinámicas vaciadas
// (vía Sheets API, en una copia temporal — nunca se tocó la hoja en
// vivo) para que la imagen quede 100% en blanco, sin parches ni
// recortes manuales. Estas constantes son ahora las de "DOMINGO 6pm"
// (confirmadas con la API de Sheets), usadas para los 3 servicios por
// igual — Jueves 8pm, Domingo 11am y Domingo 6pm comparten la misma
// plantilla e ingresan sus datos en las mismas posiciones.
// 27-dic: alturas de fila (pixelSize) leídas directo de la API de Sheets
// para "DOMINGO 6pm" en el Drive correcto (17jzEjM6OozTMiZHBabVLzJWNe3WFPly67JNIggOTCfo),
// 58 filas reales, no 60 — las dos entradas finales de la tabla anterior (17,17)
// no existen en la hoja real. La fila 19 (índice 18) estaba mal: decía 16,
// el valor real es 25 — ese solo error corría todo lo de abajo de la ficha.
const ROWS_PX = [
  24, 24, 20, 30, 25, 21, 21, 24, 16, 17, 24, 24, 24, 24, 24, 24, 24, 26, 25,
  24, 24, 24, 24, 24, 24, 22, 22, 24, 24, 22, 21, 24, 21, 20, 24, 24, 24, 24,
  24, 24, 24, 24, 24, 20, 20, 20, 24, 24, 24, 19, 24, 24, 24, 24, 24, 24, 24,
  17,
];
const COLS_PX = [
  28, 28, 32, 32, 32, 32, 134, 66, 28, 28, 28, 52, 58, 28, 50, 95, 35, 28,
  22, 42, 32, 17, 52, 28, 28, 50, 38, 28,
];
const ROW_START = 1;
const ROW_END = 58;
const COL_START = 1;
const COL_END = 28;
/** 27-dic, José (voz): en AR Kids/AR Tweens "al final no se cierra el
 * cuadro" — el borde derecho que se dibuja con DOM (ver LineaV en
 * ficha/page.tsx) usaba `ENCARGADO_COLS[1]` (27) como borde EXTERIOR,
 * pero 27 es solo el límite de la celda de valor, no el borde real de
 * la hoja: el borde físico (confirmado sumando COLS_PX) está en la
 * columna 28, ~50px más a la derecha en la imagen real — por eso con
 * fondo de color (Kids/Tweens) se veía una tira sin cerrar entre la
 * línea nueva y el borde de la imagen. Estos son los bordes
 * EXTERIORES reales de la planilla exportada, para usar en las líneas
 * de borde, no en las celdas de dato. */
export const BORDE_COLS: [number, number] = [COL_START, COL_END];
export const BORDE_ROWS: [number, number] = [ROW_START, ROW_END];

const sum = (arr: number[], a: number, b: number) =>
  arr.slice(a, b).reduce((s, v) => s + v, 0);

/** Ancho/alto reales (en "píxeles de Google Sheets") del recorte que
 * quedó en la imagen de fondo — usado para expresar los tamaños de letra
 * en unidades relativas al ancho del contenedor (cqw), para que el texto
 * sobrepuesto escale igual que la imagen sin importar el tamaño de
 * pantalla, sin necesitar `zoom` (que en Chromium tiene el bug de fondos
 * invisibles ya documentado en TablaEtiquetas/FilaStandAPLC del código
 * anterior). */
export const TOTAL_H = sum(ROWS_PX, ROW_START, ROW_END);
export const TOTAL_W = sum(COLS_PX, COL_START, COL_END);
const BASE_TOP = sum(ROWS_PX, 0, ROW_START);
const BASE_LEFT = sum(COLS_PX, 0, COL_START);

export type PctBox = { top: number; left: number; width: number; height: number };

/** r1/r2, c1/c2: índices de fila/columna 0-indexados, estilo Sheets API
 * (r2/c2 exclusivos) — ej. la fila 11 (0-indexed) es la fila 12 de la hoja. */
export function pctBox(r1: number, r2: number, c1: number, c2: number): PctBox {
  const top = ((sum(ROWS_PX, 0, r1) - BASE_TOP) / TOTAL_H) * 100;
  const height = (sum(ROWS_PX, r1, r2) / TOTAL_H) * 100;
  const left = ((sum(COLS_PX, 0, c1) - BASE_LEFT) / TOTAL_W) * 100;
  const width = (sum(COLS_PX, c1, c2) / TOTAL_W) * 100;
  return { top, left, width, height };
}

/** Las dos variantes reales de columnas para los valores de un puesto:
 * anchas (2 casillas, Auditorio/Galería) o angostas (4 casillas, Kids/
 * Tweens/Sala de Bebés), confirmado contra los merges reales. */
export const COLS_WIDE2: [number, number][] = [
  [7, 16],
  [16, 27],
];
export const COLS_NARROW4: [number, number][] = [
  [7, 12],
  [12, 16],
  [16, 22],
  [22, 27],
];

export const ENCARGADO_COLS: [number, number] = [7, 27];
export const LABEL_COLS: [number, number] = [2, 7];

/** Fila (0-indexed, estilo Sheets) donde arranca cada bloque fijo de la
 * ficha real "JUEVES 8pm" — confirmado celda por celda con la API de
 * Sheets (texto exacto leído en esa fila). encargadoRow = headerRow+1;
 * primerPuestoRow = headerRow+2. */
export const BLOQUE_ROWS: Record<string, { header: number }> = {
  Auditorio: { header: 10 },
  "Galería Central": { header: 19 },
  "Equipo Conexión": { header: 25 },
  "Sala de Bebés": { header: 29 },
  "AR Kids": { header: 35 },
  "AR Tweens": { header: 39 },
};

/** 27-dic, José: después de 6 vueltas sobre "el encargado no está
 * centrado / está pegado a la línea de arriba" en AR Kids/AR Tweens, se
 * encontró la causa real: el acumulado de ROWS_PX (que viene de la API
 * de Sheets, fila por fila) arrastra un corrimiento que CRECE con cada
 * fila — a partir de Auditorio es de ~6-15px (casi invisible), pero
 * entre la fila 32 y 33 (el espacio en blanco antes de "Encargados
 * Ministerios Kids & Tweens:") hay un salto de ~34px que NO está en los
 * valores de la API — probablemente un margen de la exportación a PDF
 * que Sheets no reporta como alto de fila. Resultado: todo lo calculado
 * con pctBox() para Sala de Bebés en adelante queda sistemáticamente
 * más arriba de lo que debería.
 *
 * Se midió PIXEL POR PIXEL (líneas de borde reales detectadas en
 * ficha-plantilla-v4.png, 2192px de alto) el tope y el piso exactos de
 * la fila ENCARGADO DE ÁREA de los 6 bloques. El primer intento quedó
 * UNA fila corrida (usó el límite de la fila siguiente — "Ingreso
 * auditorio 1"/"Voluntarios" — en vez de la fila de "ENCARGADO DE
 * ÁREA:" misma); se verificó cada bloque recortando la imagen real y
 * mirando directamente qué fila cae en cada rango de píxeles, no solo
 * contando líneas. Valores ya confirmados así, uno por uno. */
// 27-dic, José: el segundo intento corrió los 6 bloques por igual un
// "paso" hacia arriba — eso arregló AR Kids/AR Tweens pero rompió
// Auditorio/Galería/Equipo Conexión/Sala de Bebés (quedaron pisando el
// título). El corrimiento NO es parejo en toda la ficha (crece
// gradualmente y dentro de todo era chico hasta Sala de Bebés — por
// eso esos 4 bloques ya estaban bien con el valor original). Se
// revierte Auditorio/Galería/Conexión/Sala de Bebés al valor que medía
// bien, y se deja el corregido SOLO en Kids/Tweens, que es donde
// estaba el salto grande.
export const ENCARGADO_ROW_PCT: Record<string, { top: number; bottom: number }> = {
  Auditorio: { top: 17.2217, bottom: 19.0693 },
  "Galería Central": { top: 34.0557, bottom: 35.9033 },
  "Equipo Conexión": { top: 44.9589, bottom: 46.6697 },
  "Sala de Bebés": { top: 52.0301, bottom: 53.7181 },
  "AR Kids": { top: 62.4088, bottom: 64.2564 },
  "AR Tweens": { top: 69.7765, bottom: 71.6013 },
};

// 27-dic, José: "centra los nombres sin tocar lo que ya está bien" — el
// mismo corrimiento de pctBox() que afectaba la fila de ENCARGADO (ver
// arriba) también corre las filas de NOMBRES que van justo debajo, en
// Equipo Conexión/Sala de Bebés/AR Kids/AR Tweens. Medido igual que arriba:
// líneas de borde reales detectadas directo en ficha-plantilla-v4.png
// (gradiente de color entre filas, no solo pixeles oscuros — en Kids/Tweens
// la fila va pintada de color, así que un borde blanco/negro no sirve, hace
// falta el cambio de color real).
//
// 28-dic, José (voz, "los nombres están tocando todas las líneas de
// arriba"): la suposición anterior de que "Auditorio y Galería miden bien
// con pctBox" era FALSA — el mismo corrimiento existe ahí también, solo que
// es más chico (~7-9px de 2192px de alto, "casi invisible" en píxeles pero
// suficiente para que el texto centrado toque la línea de arriba de su
// fila). Se agregan sus 6 filas (Auditorio) y 3 filas (Galería Central),
// medidas igual: línea real en el PNG, no a ojo. Orden = mismo orden en que
// BloqueOverlay recorre los puestos del catálogo (ver filaIdx en
// page.tsx): Auditorio = [Ingreso auditorio 1, Ingreso auditorio 2,
// Acomodadores×3, Voluntarios Siembra]; Galería Central = [Ingreso
// Galería, Letreros, Cafetería].
export const PUESTO_ROW_PCT: Record<string, { top: number; bottom: number }[]> = {
  Auditorio: [
    { top: 19.0693, bottom: 20.8942 },
    { top: 20.8942, bottom: 22.719 },
    { top: 22.719, bottom: 24.5894 },
    { top: 24.5894, bottom: 26.4142 },
    { top: 26.4142, bottom: 28.239 },
    { top: 28.239, bottom: 30.2463 },
  ],
  "Galería Central": [
    { top: 35.9034, bottom: 37.7281 },
    { top: 37.7281, bottom: 39.5529 },
    { top: 39.5529, bottom: 41.3777 },
  ],
  "Equipo Conexión": [{ top: 46.6469, bottom: 48.4717 }],
  "Sala de Bebés": [{ top: 53.7181, bottom: 55.5429 }],
  "AR Kids": [
    { top: 64.2336, bottom: 66.0812 },
    { top: 66.0812, bottom: 67.8832 },
  ],
  "AR Tweens": [
    { top: 71.6013, bottom: 73.4489 },
    { top: 73.4489, bottom: 75.2509 },
  ],
};

// 28-dic, José: "los nombres de Predicador/Siembra están encima de la
// línea". Primera medición (más abajo en el historial de este archivo)
// quedó CORRIDA UNA FILA COMPLETA hacia arriba: se tomó la línea del
// BORDE SUPERIOR del recuadro (y≈1751) como si fuera el techo de
// "Predicador", cuando en realidad esa es solo el margen en blanco antes
// de la tabla — "Predicador" empieza recién en y≈1791. Ese mismo
// corrimiento de una fila se arrastró a TODO el resto del pie
// (Producción, Stand AR Merch, Stand APLC), por eso "no se arreglaba
// nunca": cada campo mostraba el valor que le correspondía a la fila de
// ARRIBA (ej. Siembra aparecía pegado a la etiqueta "Predicador").
// Re-medido de cero, con las filas visualmente marcadas y comparadas una
// por una contra las etiquetas impresas en la imagen real
// (ficha-plantilla-v4.png, 2192px de alto):
//   1791→1832 Predicador | 1832→1872 Siembra | (hueco 1872-1904) |
//   1904→1945 Producción (+ Stand AR Merch + título Stand APLC) |
//   1945→1985 Productor General | 1985→2025 Encargados Técnicos |
//   2025→2066 Productor Responsable | 2066→2106 (última fila, vol4).
export const PIE_ROW_PCT: Record<
  "predicador" | "siembra" | "produccionHeader" | "productorGeneral" | "encargadosTecnicos" | "productorResponsable" | "vol4",
  { top: number; bottom: number }
> = {
  predicador: { top: 81.7062, bottom: 83.5766 },
  siembra: { top: 83.5766, bottom: 85.4015 },
  produccionHeader: { top: 86.8613, bottom: 88.7318 },
  productorGeneral: { top: 88.7318, bottom: 90.5566 },
  encargadosTecnicos: { top: 90.5566, bottom: 92.3814 },
  productorResponsable: { top: 92.3814, bottom: 94.2518 },
  vol4: { top: 94.2518, bottom: 96.0766 },
};

/** 18-dic, re-confirmado celda por celda con la API de Sheets (merges +
 * valores, no a ojo) para la cabecera (filas 1-8) y el pie (filas 48-56)
 * de "JUEVES 8pm". Todo 0-indexed estilo Sheets. */

// Cabecera: franja gris título+logo = filas 1-4; franja blanca de datos =
// filas 5-7 (Líderes de Voluntarios ocupa las filas 6-7 juntas, a la
// derecha de Pastores+Administradores que SÍ van en filas separadas);
// franja gris delgada de cierre = fila 8.
export const CABECERA = {
  tituloRows: [1, 4] as [number, number],
  fechaRow: 5,
  pastoresRow: 6,
  administradoresRow: 7,
  cierreRow: 8,
  // columnas: izquierda (Fecha/Pastores/Administradores) cols 2-16;
  // derecha (Horario arriba, Líderes abajo) cols 16-27.
  labelIzqCols: [2, 8] as [number, number],
  valorIzqCols: [8, 16] as [number, number],
  horarioLabelCols: [16, 22] as [number, number],
  horarioValorCols: [22, 27] as [number, number],
  // 28-dic, José (auditoría pedida): "Líderes de Voluntarios:" es una
  // etiqueta más larga que "Horario:" y en la imagen real se extiende
  // hasta la col 24 (medido pixel por pixel contra ficha-plantilla-v4.png:
  // el texto de la etiqueta termina en x≈1700 de 1944, que cae en el
  // borde de la col 24, no de la col 22 como asumía el grid parejo).
  // Con el valor arrancando en col 22 (igual que Horario), el cuadro de
  // "Mario Villegas - Nicol Oyarzo" pisaba la cola de la propia etiqueta
  // y se recortaba contra el borde derecho de la ficha. Se corre el
  // inicio del valor a la col 24 (más angosto pero sin pisar la
  // etiqueta); el auto-ajuste de letra ya existente hace el resto.
  lideresLabelCols: [16, 22] as [number, number],
  // 29-dic, José (voz + fotos, varias rondas): se había estirado el
  // final del valor a la col 28 para ganar ancho (ver historial), pero
  // la col 28 es el borde EXTERIOR de toda la imagen, no el borde de la
  // celda impresa de este campo. La celda impresa de "Líderes de
  // Voluntarios" (igual que la de Horario arriba) termina en la col 27:
  // hay una línea vertical propia de la ficha en esa columna. Al usar
  // la 28, el texto quedaba dentro del borde exterior pero CRUZANDO esa
  // línea interior de la celda — eso es lo que José veía como "se sale
  // del cuadro" en cada foto, aunque matemáticamente no tocaba el borde
  // real. Se vuelve a 27 (la celda impresa real, igual ancho que
  // Horario); el auto-ajuste de letra existente reduce la letra lo que
  // haga falta para entrar ahí, sin tocar nada más.
  //
  // 30-dic: José pidió controlar la distancia exacta desde los ":" de
  // la etiqueta (quería el valor más cerca, alineado con el patrón de
  // Horario). Se remidió pixel por pixel ficha-plantilla-v4.png (no a
  // ojo): el texto real de "Líderes de Voluntarios:" termina en
  // x≈1546 de 1944 — el comentario del 28-dic que decía "x≈1700" medía
  // otra cosa (la línea de subrayado de Horario, no el texto de esta
  // etiqueta). El borde de la col 22 cae en x≈1556, 10px después del
  // texto real: sí hay espacio de sobra para empezar en la col 22,
  // igual que Horario, sin pisar la etiqueta. Se corre el inicio de 24
  // a 22 — acerca el valor a los ":" como pidió José.
  lideresValorCols: [22, 27] as [number, number],
};

// Pie: Predicador/Siembra + Stand Oración (filas 48-49), Producción +
// Stand AR Merch + Stand APLC (filas 51-55), franja de cierre fila 56.
export const PIE = {
  predicadorRow: 47,
  siembraRow: 48,
  produccionHeaderRow: 50,
  productorGeneralRow: 51,
  encargadosTecnicosRow: 52,
  productorResponsableRow: 53,
  vol4Row: 54,
  cierreRow: 55,
  // Predicador/Siembra/Producción (columna izquierda del pie)
  labelIzqCols: [3, 8] as [number, number],
  // Predicador/Siembra usan un valor más ancho (sin "Case/Punto de
  // siembra" al lado); Producción en cambio reparte label 3-8 / valor 8-13
  // en sus 3 sub-filas.
  valorAnchoCols: [7, 13] as [number, number],
  valorCols: [8, 13] as [number, number],
  produccionLabelCols: [3, 13] as [number, number],
  // Stand Oración: header ancho (fila 48, cols 14-26); fila 49 tiene
  // "Vol. 1" en una sola celda (col14) + valor (15-18) + "Vol. 2" (18-20)
  // + valor (20-26).
  standOracionHeaderCols: [14, 26] as [number, number],
  vol1LabelCol: 14,
  vol1ValorCols: [15, 18] as [number, number],
  vol2LabelCols: [18, 20] as [number, number],
  vol2ValorCols: [20, 26] as [number, number],
  // Stand AR Merch (cols 14-20) y Stand APLC (cols 20-26), cada uno con
  // su propio label(14-16)/valor(16-20) o label(20-22)/valor(22-26).
  merchHeaderCols: [14, 16] as [number, number],
  merchLabelCols: [14, 16] as [number, number],
  merchValorCols: [16, 20] as [number, number],
  aplcHeaderCols: [20, 26] as [number, number],
  aplcLabelCols: [20, 22] as [number, number],
  aplcValorCols: [22, 26] as [number, number],
};

// 28-dic, José: "el problema está en el mapeo y el CSS... configura la
// cuadrícula del pie con una estructura fija obligatoria, usando CSS
// Grid o Flexbox para que todas las etiquetas se rendericen siempre".
// OJO — nota de 18-dic más arriba en este archivo: José ya había pedido
// ANTES abandonar precisamente la reconstrucción a mano en HTML/CSS
// ("siempre queda algo corrido") a favor de la imagen real + texto
// encima — por eso las ETIQUETAS (Predicador, Producción, Stand APLC,
// etc.) siguen siendo parte de la imagen de fondo: así SIEMPRE se
// renderizan, sin depender de ningún dato ni de ningún CSS, sean cuales
// sean los datos en la base.
//
// Lo que SÍ estaba suelto (y causó el bug de hoy) es la posición de
// cada VALOR: antes cada campo calculaba su propio top/bottom por
// separado (pctBox/pieBox independientes), así que un error de
// medición en un campo no afectaba a los demás — lo cual permitió que
// predicador/siembra/producción quedaran, cada uno, corridos una fila
// sin que nada lo impidiera. Esto SÍ se cambia: todos los valores del
// pie ahora comparten una sola grilla CSS Grid (PIE_GRID) con filas y
// columnas fijas — un valor ya no puede quedar en la fila de otro,
// porque todos son celdas de la MISMA grilla, no cálculos sueltos.
export const PIE_GRID_ROWS = [
  PIE_ROW_PCT.predicador.bottom - PIE_ROW_PCT.predicador.top, // Predicador
  PIE_ROW_PCT.siembra.bottom - PIE_ROW_PCT.siembra.top, // Siembra
  PIE_ROW_PCT.produccionHeader.top - PIE_ROW_PCT.siembra.bottom, // hueco
  PIE_ROW_PCT.produccionHeader.bottom - PIE_ROW_PCT.produccionHeader.top, // Producción (header)
  PIE_ROW_PCT.productorGeneral.bottom - PIE_ROW_PCT.productorGeneral.top, // Productor General
  PIE_ROW_PCT.encargadosTecnicos.bottom - PIE_ROW_PCT.encargadosTecnicos.top, // Encargados Técnicos
  PIE_ROW_PCT.productorResponsable.bottom - PIE_ROW_PCT.productorResponsable.top, // Productor Responsable
  PIE_ROW_PCT.vol4.bottom - PIE_ROW_PCT.vol4.top, // última fila (vol4)
];
// Índices de fila (1-indexed, como grid-row de CSS) dentro de PIE_GRID_ROWS.
export const PIE_GRID_ROW = {
  predicador: 1,
  siembra: 2,
  produccionHeader: 4,
  productorGeneral: 5,
  encargadosTecnicos: 6,
  productorResponsable: 7,
  vol4: 8,
};
// Columnas de la hoja real, una por track — bloque izquierdo (cols 3-12)
// y bloque derecho (cols 14-25), cada una con su ancho real (COLS_PX).
export const PIE_GRID_COLS_IZQ = COLS_PX.slice(3, 13); // cols 3..12 (10 tracks)
export const PIE_GRID_COLS_DER = COLS_PX.slice(14, 26); // cols 14..25 (12 tracks)
// Caja (top/left/width/height, %) de cada bloque completo de la grilla,
// para posicionar el <div> contenedor — el alto cubre predicador..vol4,
// el ancho cubre exactamente las columnas de cada bloque.
export function pieGridBoxIzq(): PctBox {
  const cols = pctBox(PIE.predicadorRow, PIE.predicadorRow + 1, 3, 13);
  return { top: PIE_ROW_PCT.predicador.top, height: PIE_ROW_PCT.vol4.bottom - PIE_ROW_PCT.predicador.top, left: cols.left, width: cols.width };
}
export function pieGridBoxDer(): PctBox {
  const cols = pctBox(PIE.predicadorRow, PIE.predicadorRow + 1, 14, 26);
  return { top: PIE_ROW_PCT.predicador.top, height: PIE_ROW_PCT.vol4.bottom - PIE_ROW_PCT.predicador.top, left: cols.left, width: cols.width };
}
// Columna (1-indexed, grid-column) de cada track dentro del bloque
// izquierdo/derecho — ej. la columna real "7" es el track 5 del bloque
// izquierdo (3,4,5,6,7 -> tracks 1,2,3,4,5).
export function trackIzq(colReal: number): number {
  return colReal - 3 + 1;
}
export function trackDer(colReal: number): number {
  return colReal - 14 + 1;
}
