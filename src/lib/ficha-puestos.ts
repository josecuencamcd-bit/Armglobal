import type { Area } from "@/lib/visibilidad-modulos";

/**
 * 15-dic, José (voz, con foto de la ficha real del 20-dic-2026): los
 * puestos de cada bloque de la ficha son FIJOS — lo único que cambia cada
 * semana son los nombres de las personas. Antes el campo "Puesto" en Mi
 * equipo era texto libre (cualquiera escribía "Cafetería", "cafetería",
 * "Café"...), así que esto reemplaza ese input por un catálogo cerrado.
 *
 * Un bloque ≠ un área de la encuesta/permisos: "Auditorio" y "Galería
 * Central" son dos bloques con encabezado propio en la ficha en papel, pero
 * ambos los administra el equipo de Voluntariado (mismo encargado fijo), así
 * que comparten `area: "Voluntariado"` para permisos aunque se muestren
 * como dos recuadros separados — igual que en la foto real.
 *
 * `encargado` queda escrito una sola vez acá (no se asigna semana a semana,
 * confirmado por voz): "el encargado de esa área, de los líderes son
 * Dariana y Carlos [Tweens], Santiago y Dayana [Kids]... siempre va a ser
 * ella la encargada" (Pra. Mariana Varela, Sala de Bebés).
 *
 * Sala de Bebés quedó agrupada bajo área "Kids" (la nursery depende del
 * ministerio de niños) — asunción marcada para confirmar con José; si
 * corresponde a otra área, es un solo cambio de `area` acá.
 */
export type PuestoFicha = {
  puesto: string;
  max: number;
  /** 17-dic, confirmado con DOS fotos reales de la misma planilla (20-dic
   * 9am y 4pm): no todos los puestos agrupan nombres de a 2 por fila.
   * "Acomodadores" repite el puesto en una fila nueva por CADA persona
   * (deja la 2ª columna de esa fila en blanco) aunque haya espacio — las
   * otras filas de Auditorio/Galería sí juntan 2 nombres por fila. Por
   * defecto se agrupa de a 2 (o de a `max` en Kids/Tweens); solo
   * Acomodadores necesita `agrupa: 1`. */
  agrupa?: number;
  /** 18-dic, José (voz): la cantidad de filas/casillas de cada puesto es
   * FIJA en la planilla real — no se achica según cuánta gente hay
   * cargada esa semana, igual que Kids/Tweens ya mostraban sus 4 columnas
   * vacías. Acomodadores SIEMPRE tiene 3 filas (una persona por fila);
   * Kids/Tweens "Voluntarios" SIEMPRE tiene 2 filas de 4 columnas (8
   * casillas). Sin este valor, un puesto normal sigue siendo 1 sola fila. */
  filasFijas?: number;
};
export type BloqueFicha = {
  /** Área real de fichas_servicio/permisos (quién puede editar este bloque). */
  area: Area;
  /** Encabezado de color que se muestra en la ficha (puede repetirse para
   * dos bloques de la misma área, como Auditorio/Galería Central). */
  bloque: string;
  /** Fijo, escrito una sola vez — no se asigna semana a semana. */
  encargado: string;
  /** Mismo color de banda que trae la ficha real en papel/Excel, para que
   * la vista previa de la app se vea igual, no solo tenga los mismos datos. */
  color: string;
  /** 16-dic, confirmado abriendo la hoja de Google Sheets real celda por
   * celda: en AR Kids y AR Tweens las celdas de ENCARGADO y de los nombres
   * van con el MISMO color de fondo que el rótulo (no blancas como en los
   * demás bloques). Sin esto, esos dos recuadros se ven "en blanco"/cortados
   * donde en la hoja real van pintados del mismo color. */
  valorConColor?: boolean;
  puestos: PuestoFicha[];
};

export const BLOQUES_FICHA: BloqueFicha[] = [
  {
    // 16-dic, confirmado abriendo la planilla real de Google Sheets (no
    // solo la foto): TODOS los puestos de Auditorio/Galería tienen 2
    // columnas de nombre por fila (cols 7-16 y 16-27 de la hoja), no 1 —
    // cuando hace falta más gente que eso, se agrega otra fila completa
    // (ya soportado, sin tope duro).
    area: "Voluntariado",
    bloque: "Auditorio",
    encargado: "Min. Jose Cuenca - Min. Ana Gabriela Varela",
    color: "#b6d7a8",
    puestos: [
      { puesto: "Ingreso auditorio 1", max: 2 },
      { puesto: "Ingreso auditorio 2", max: 2 },
      { puesto: "Acomodadores", max: 2, agrupa: 1, filasFijas: 3 },
      { puesto: "Voluntarios Siembra", max: 2 },
    ],
  },
  {
    area: "Voluntariado",
    bloque: "Galería Central",
    encargado: "Min. Jose Cuenca - Min. Ana Gabriela Varela",
    color: "#cfe2f3",
    puestos: [
      { puesto: "Ingreso Galería", max: 2 },
      { puesto: "Letreros", max: 2 },
      { puesto: "Cafetería", max: 2 },
    ],
  },
  {
    // 17-dic, confirmado con DOS fotos reales (20-dic 9am y 4pm): a
    // diferencia de Kids/Tweens (siempre 4 columnas angostas fijas),
    // "Conexión" ajusta el ancho según cuánta gente hay esa semana — con 2
    // personas usa 2 columnas anchas (igual que Auditorio), con 4 usa 4
    // columnas angostas (igual que Kids/Tweens). max:4 es el tope; el
    // ancho real por semana se calcula en el render (ver anchoDinamico en
    // BloqueCatalogo).
    area: "Conexión",
    bloque: "Equipo Conexión",
    encargado: "Min. Cristian Ruiz - Min. Aline Parada",
    color: "#b6d7a8",
    puestos: [{ puesto: "Conexión", max: 4 }],
  },
  {
    // 29-dic, José (voz): confirmado — por ahora Sala de Bebés la cubren
    // voluntarios del equipo de Voluntariado, no Kids/Tweens, así que el
    // área (quién la asigna en Mi equipo) pasa a "Voluntariado". Si más
    // adelante pasa a tener su propio equipo, es un solo cambio acá.
    area: "Voluntariado",
    // 18-dic: exporté la planilla real como PDF directo desde Drive (no
    // una foto) para comparar letra por letra — el título del recuadro es
    // "SALA DE BEBES" (sin diminutivo, sin tilde) y la fila del puesto es
    // "Sala de Bebés" (con B mayúscula y tilde). La suposición anterior
    // ("Salita de Bebés") no coincidía con NINGÚN filtro de renderizado —
    // por eso este bloque entero llevaba días sin aparecer en la app: el
    // filtro en ficha/page.tsx busca exactamente b.bloque === "Sala de
    // Bebés", así que con el texto viejo el .filter() nunca encontraba
    // nada y el bloque se renderizaba vacío, sin que ningún otro chequeo
    // (tsc, build) lo detectara porque no es un error de tipos.
    bloque: "Sala de Bebés",
    encargado: "Pra. Mariana Varela",
    color: "#8cc4c8",
    // 18-dic, confirmado por bordes reales en la planilla con colores (no
    // solo valores): la fila "Sala de Bebés" tiene 4 celdas angostas con
    // borde (igual que Kids/Tweens), no 2 anchas — normalmente solo la
    // primera tiene nombre, pero las 4 casillas existen en la hoja real.
    puestos: [{ puesto: "Sala de Bebés", max: 4 }],
  },
  {
    area: "Kids",
    bloque: "AR Kids",
    encargado: "Santiaga Medina - Dayana Moises",
    color: "#ffe599",
    valorConColor: true,
    puestos: [{ puesto: "Voluntarios", max: 4, filasFijas: 2 }],
  },
  {
    area: "Tweens",
    bloque: "AR Tweens",
    encargado: "Dariana Bonilla - Carlos Gonzalez",
    color: "#6d9eeb",
    valorConColor: true,
    puestos: [{ puesto: "Voluntarios", max: 4, filasFijas: 2 }],
  },
  /**
   * 15-dic, confirmado contra la planilla real (hoja "Fichas DOMINGO 6pm"
   * de Google Sheets, no solo la foto): "Stand Oración" SÍ tiene nombres
   * reales en Vol. 1/Vol. 2 (ej. Luis Chavez, Deiry Chinchilla) — no es
   * decorativo. Va en el pie de la ficha (sin banda de color, como en la
   * planilla), por eso no tiene `color` real — se dibuja aparte, no con
   * BloqueCatalogo. Sin encargado fijo todavía.
   */
  {
    area: "Stand de Oración",
    bloque: "Stand Oración",
    encargado: "",
    color: "#ffffff",
    puestos: [
      { puesto: "Vol. 1", max: 1 },
      { puesto: "Vol. 2", max: 1 },
    ],
  },
];

/** Áreas que ya tienen su catálogo de puestos fijos — las demás (Stand de
 * Oración, Merch, Amor por la Casa, Administración) siguen con puesto de
 * texto libre hasta que José confirme sus listas. */
export const AREAS_CON_PUESTOS_FIJOS = new Set(BLOQUES_FICHA.map((b) => b.area));

export function bloquesDeArea(area: string): BloqueFicha[] {
  return BLOQUES_FICHA.filter((b) => b.area === area);
}
