"use client";

import { useEffect, useMemo, useRef, useState, useCallback, Suspense, type ReactNode } from "react";
import { useSearchParams, useRouter } from "next/navigation";
import Link from "next/link";

// 18-dic, confirmado leyendo textFormat.fontFamily celda por celda de la
// planilla real completa (todas las celdas, "JUEVES 8pm"): la fuente real
// es Montserrat (ninguna celda usa otra), con tamaños 9/11/12/13 — el
// código tenía Arial/Helvetica, una fuente completamente distinta.
// Se carga con un <link> de Google Fonts en vez de next/font/google
// porque next/font necesita bajar el archivo de la fuente en el momento
// del build, y el entorno donde se valida este build (tsc + next build)
// no tiene salida a internet — next/font rompía el build local. El
// <link> la carga en el navegador, en runtime, sin tocar el build.
const MONTSERRAT_FONT_FAMILY = "'Montserrat', Arial, Helvetica, sans-serif";
import { proximaFecha } from "@/lib/sesiones";
import { ENCUENTRO_DE_SERVICIO } from "@/lib/disponibilidad";
import { useCampus } from "@/lib/campus-context";
import { BLOQUES_FICHA, AREAS_CON_PUESTOS_FIJOS, type BloqueFicha } from "@/lib/ficha-puestos";

// 18-dic, José (voz): "la ficha sigue angosta... no es la réplica ancha de
// la planilla" — el ancho de 680px era una medida arbitraria pensada para
// el celular, no el ancho real de la planilla. Medido directo de la hoja
// real (columnas C a AA, "JUEVES 8pm"): 1071px de contenido. Con el marco
// (2px de borde) y el margen interior (10px a cada lado, ver "padding:
// 10" más abajo) da 1071 + 4 + 20 = 1095. Se redondea a 1100 — ya no es
// un ancho de celular, es el ancho horizontal real de la planilla; el
// `zoom` (ver ANCHO_FICHA_REAL más abajo) la sigue encogiendo entera a
// pantalla completa igual que antes, solo que ahora las proporciones
// internas son las de la hoja, no las de un diseño angosto inventado.
const ANCHO_FICHA_REAL = 1100;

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
  case_siembra: string | null;
  punto_siembra: string | null;
  case_siembra_vol1: string | null;
  case_siembra_vol2: string | null;
  punto_siembra_vol1: string | null;
  punto_siembra_vol2: string | null;
  // 18-dic, confirmado contra la planilla real con colores (hoja "JUEVES
  // 8pm"): cada fila de Stand APLC tiene una casilla aparte para el
  // nombre de "Vol. N", distinta de la de "Case/Punto de siembra".
  aplc_vol1_nombre: string | null;
  aplc_vol2_nombre: string | null;
  aplc_vol3_nombre: string | null;
  aplc_vol4_nombre: string | null;
  predicador: string | null;
  siembra: string | null;
  encargados_tecnicos: string | null;
  cerrada: boolean;
  cerrada_por: string | null;
} | null;

type DatosCabecera = {
  cabecera: Cabecera;
  administradoresCampus: string[];
  pastoresCampus: string[];
  // Todos los pastores/ministros del campus (José, 15-dic) — base fija de
  // la lista de Predicador/Siembra; se combina con las sugerencias
  // históricas para poder sumar a alguien más que no tenga ese rol.
  predicadores: string[];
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
// 17-dic, José: mandó la foto de referencia de cómo debe verse la ficha
// ("Así se tiene que ver") y ahí "Acomodadores" aparece en 3 filas
// separadas (una persona por fila, repitiendo el rótulo del puesto) cuando
// hay más gente que espacios — igual que la hoja real de Google Sheets.
// Se vuelve a esa forma (se había probado juntar con guión por una
// instrucción de voz anterior, pero la foto real manda).
function pares<T>(arr: T[], n: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < arr.length || out.length === 0; i += n) out.push(arr.slice(i, i + n));
  return out;
}

type BloqueConDatos = Omit<BloqueFicha, "puestos"> & {
  puestos: { puesto: string; max: number; agrupa?: number; filasFijas?: number; nombres: string[] }[];
};

/** Un bloque del catálogo fijo (Auditorio, Galería Central, etc.) — siempre
 * se dibuja completo, con todos sus puestos, vacíos si nadie quedó
 * asignado todavía (igual que la planilla real, que nunca esconde un
 * bloque). Puestos con capacidad ≥4 (Kids, Tweens) van en UNA fila ancha
 * de `max` columnas angostas, igual que en la ficha real; el resto
 * (incluido Conexión, que usa 2 columnas anchas) se empareja de a 2 por
 * fila como siempre. */
function BloqueCatalogo({ b, pegadoArriba }: { b: BloqueConDatos; pegadoArriba?: boolean }) {
  // 16-dic, confirmado celda por celda contra la hoja real: en AR Kids y AR
  // Tweens la celda de ENCARGADO y las celdas de nombres van pintadas del
  // mismo color que el rótulo (no blancas) — por eso antes se veían "en
  // blanco": el texto SÍ estaba ahí, pero quedaba sobre un fondo distinto
  // al de la hoja real y, al copiar el color exacto, el bloque entero se ve
  // uniforme como en la planilla.
  const valorBg = b.valorConColor ? b.color : "#ffffff";
  // 18-dic, José: "mira que los cuadros tienen todos la misma línea,
  // ordenada" — en la hoja real TODAS las filas de TODOS los bloques
  // comparten la misma base de 4 columnas angostas (igual que Kids/Tweens/
  // Conexión); un puesto de 2 columnas simplemente ocupa 2 de esas 4
  // angostas (gridColumn: span 2), no un ancho propio distinto por bloque.
  // Por eso la línea entre rótulo y valores queda siempre en el mismo
  // lugar, sea cual sea el color/bloque. BLOQUE_COLS_BASE es esa base fija,
  // NUNCA por-bloque.
  const BLOQUE_COLS_BASE = 4;
  // 18-dic, confirmado leyendo los bordes REALES celda por celda (no la
  // foto): en TODOS los bloques (Auditorio, Galería, Conexión, Sala de
  // Bebés, Kids, Tweens) el perímetro exterior del recuadro es
  // "SOLID_MEDIUM" (grueso) y las líneas de ADENTRO entre filas/columnas
  // son "SOLID" (delgadas) — exactamente la misma jerarquía de 2 pesos que
  // ya se aplicó al cuadro del pie. Antes cada celda llevaba su propio
  // "border: 1px solid" completo, por lo que el marco exterior pesaba
  // igual que las líneas internas. Ahora el marco grueso (2px) lo pone UN
  // solo div exterior, y cada celda solo aporta sus líneas internas finas
  // (1px) con el lado que la separa del borde exterior en "none".
  let filaIdx = 0;
  const totalFilas =
    1 /* encargado */ +
    b.puestos.reduce((acc, p) => {
      const cols = p.max >= 4 ? p.max : 2;
      const agrupa = p.agrupa ?? cols;
      const filasFijas = p.filasFijas ?? 1;
      if (agrupa < cols) return acc + Math.max(filasFijas, 1);
      if (filasFijas > 1) return acc + filasFijas;
      return acc + 1;
    }, 0);
  filaIdx = 1; // la fila 0 (índice lógico) es ENCARGADO DE ÁREA, ya resuelta arriba
  return (
    // 16-dic, José: entre un recuadro de color y el siguiente debe verse una
    // línea blanca completa de separación, no quedar pegados — cada bloque
    // ahora trae su propio margen y su propio borde superior.
    // 18-dic, confirmado con los bordes reales (filas 35-43 de "JUEVES
    // 8pm"): "Encargados Ministerios Kids & Tweens", AR Kids y AR Tweens
    // van PEGADOS entre sí (sin fila en blanco de separación, a diferencia
    // de Auditorio/Galería/Conexión/Sala de Bebés) — por eso `pegadoArriba`
    // quita el margen y el borde superior propio, para no duplicar la
    // línea que ya pone el bloque de arriba.
    <div style={{ marginTop: pegadoArriba ? 0 : 8, border: "2px solid #1a1a1a", borderTop: pegadoArriba ? "none" : "2px solid #1a1a1a" }}>
      <div style={{ background: b.color, fontWeight: 700, fontSize: 12, textAlign: "center", padding: "4px 10px", textTransform: "uppercase", borderBottom: "1px solid #1a1a1a" }}>
        {b.bloque}
      </div>
      <div style={{ display: "grid", gridTemplateColumns: `1.2fr repeat(${BLOQUE_COLS_BASE}, 1fr)` }}>
        <div style={{ padding: "4px 12px", background: b.color, fontWeight: 700, borderRight: "1px solid #1a1a1a", borderBottom: totalFilas > 1 ? "1px solid #1a1a1a" : "none" }}>
          ENCARGADO DE ÁREA:
        </div>
        <div style={{ gridColumn: "2 / -1", padding: "4px 12px", background: valorBg, fontWeight: 600, textAlign: "center", borderBottom: totalFilas > 1 ? "1px solid #1a1a1a" : "none" }}>
          {b.encargado || "—"}
        </div>
      </div>
      {b.puestos.map((p) => {
        // 18-dic, José (voz): "Conexión debe tener 4 cuadros" — SIEMPRE 4
        // columnas fijas, igual que Kids/Tweens; no se achica según cuánta
        // gente hay cargada esa semana (lo dinámico de antes era un error).
        const cols = p.max >= 4 ? p.max : 2;
        // "agrupa" = cuántos nombres comparten una fila antes de pasar a la
        // siguiente — por defecto igual a `cols`, salvo Acomodadores
        // (agrupa:1), que siempre repite el puesto en una fila nueva por
        // persona dejando la(s) otra(s) columna(s) de esa fila en blanco.
        const agrupa = p.agrupa ?? cols;
        const filasFijas = p.filasFijas ?? 1;
        let filas: (string | undefined)[][];
        if (agrupa < cols) {
          // Acomodadores: 1 nombre por fila, siempre al menos `filasFijas`
          // filas (en blanco si todavía no hay gente cargada esa semana).
          const pad = [...p.nombres];
          while (pad.length < filasFijas) pad.push("");
          filas = pares(pad, agrupa);
        } else if (filasFijas > 1) {
          // Kids/Tweens "Voluntarios": `filasFijas` filas fijas de `cols`
          // columnas cada una (8 casillas), siempre visibles aunque estén
          // vacías — no se juntan nombres de más con guion acá.
          const pad = [...p.nombres];
          while (pad.length < filasFijas * cols) pad.push("");
          filas = pares(pad, cols);
        } else {
          // 18-dic, confirmado contra la foto real del 20-dic 9am:
          // "Letreros" tenía 3 personas en un puesto de 2 columnas y la
          // planilla NO abre una fila nueva — junta los nombres que sobran
          // con " - " dentro de la última celda.
          filas = [
            p.nombres.length <= cols
              ? Array.from({ length: cols }, (_, c) => p.nombres[c])
              : [...p.nombres.slice(0, cols - 1), p.nombres.slice(cols - 1).join(" - ")],
          ];
        }
        // 18-dic: cada celda de valor ocupa `span` columnas angostas de la
        // base fija (4 / cols) para que, sea cual sea `cols`, la línea
        // entre rótulo y valores quede siempre en el mismo lugar.
        const span = BLOQUE_COLS_BASE / cols;
        return filas.map((fila, i) => {
          filaIdx++;
          const esUltima = filaIdx === totalFilas;
          return (
            <div key={`${p.puesto}-${i}`} style={{ display: "grid", gridTemplateColumns: `1.2fr repeat(${BLOQUE_COLS_BASE}, 1fr)` }}>
              <div style={{ padding: "4px 12px", fontWeight: 700, background: b.color, borderRight: "1px solid #1a1a1a", borderBottom: esUltima ? "none" : "1px solid #1a1a1a" }}>
                {p.puesto}
              </div>
              {Array.from({ length: cols }).map((_, c) => (
                <div key={c} style={{ gridColumn: `span ${span}`, padding: "4px 12px", background: valorBg, fontWeight: 600, textAlign: "center", borderRight: c === cols - 1 ? "none" : "1px solid #1a1a1a", borderBottom: esUltima ? "none" : "1px solid #1a1a1a" }}>
                  {fila[c] ?? ""}
                </div>
              ))}
            </div>
          );
        });
      })}
    </div>
  );
}

/** 17-dic, José: "el cuadro de abajo como está construido" — en la
 * planilla real, Predicador/Siembra y Producción no son párrafos de texto
 * sueltos, son una tabla de 2 columnas (rótulo a la izquierda, valor a la
 * derecha) con una línea separando cada fila, igual que el resto de la
 * ficha. */
function TablaEtiquetas({
  filas, anchoEtiqueta = "58%",
}: {
  filas: { etiqueta: string; valor: ReactNode; grisEtiqueta?: boolean }[];
  // 18-dic, José (voz): "en las medidas, cuadro a cuadro, sea perfecto e
  // idéntico" — medí las columnas reales de cada caja del pie en la hoja
  // con colores (no una sola proporción para las tres): Predicador/Siembra
  // (fila 48-49, cols3-6 vs 7-12) da rótulo ≈49%; Producción (fila 52-54,
  // cols3-7 vs 8-12, rótulos más largos) da rótulo ≈63%; Stand AR Merch
  // (fila 51, cols14-15 vs 16-19) da rótulo ≈49%. Antes las tres usaban el
  // mismo 58% aproximado.
  anchoEtiqueta?: string;
}) {
  return (
    <div>
      {filas.map((f, i) => (
        <div
          key={f.etiqueta}
          style={{
            // 17-dic, letra por letra contra la foto real: NO es "rótulo:
            // valor" en una sola línea de ancho variable — es una tabla de
            // 2 columnas de ancho FIJO con una línea vertical entre
            // columnas (por eso antes se veía desalineado: cada fila
            // corría el valor a un punto distinto según el largo del
            // rótulo). Tampoco lleva dos puntos.
            display: "grid", gridTemplateColumns: `minmax(90px, ${anchoEtiqueta}) 1fr`,
            borderTop: i === 0 ? "none" : "1px solid #ddd",
          }}
        >
          {/* 18-dic, José (voz): el cuadro de abajo es blanco con fondos
              grises solo en algunas celdas (los títulos de caja y "Stand AR
              Merch"), igual que la planilla real. */}
          {/* 18-dic: display:"block" explícito — confirmado que con zoom
              fraccionario (el ancho de celular, escala≈0.6) Chromium no
              pintaba el fondo gris de este <b> (que es inline por defecto y
              dependía de la "blockificación" implícita por ser hijo directo
              de un grid) aunque el código ya lo traía desde el commit
              3695be2. Con display:"block" explícito el fondo gris aparece
              también a escala reducida, no solo a tamaño completo. */}
          <b style={{ display: "block", padding: "5px 8px", borderRight: "1px solid #1a1a1a", background: f.grisEtiqueta ? "#efefef" : undefined }}>{f.etiqueta}</b>
          <span style={{ padding: "5px 8px" }}>{f.valor}</span>
        </div>
      ))}
    </div>
  );
}

/** Fila de "Stand APLC": rótulo | nombre (lo llena José desde su perfil,
 * no viene de la encuesta) | etiqueta "Vol. N" fija, igual que la
 * planilla real. */
/** 18-dic: confirmado contra la planilla real con colores (hoja "JUEVES
 * 8pm") — cada fila de Stand APLC tiene DOS casillas de nombre, no una:
 * [rótulo] [nombre de Case/Punto de siembra] [Vol. N] [nombre de Vol. N].
 * Antes faltaba esta última, que es donde José no tenía dónde anotar. Los
 * anchos (28% / 29% / 9% / 34%) son la proporción real de columnas de la
 * hoja (142px / 148px / 45px / 181px de un total de 516px). */
function FilaStandAPLC({ etiqueta, valor, vol, valorVol }: { etiqueta: string; valor: ReactNode; vol: string; valorVol: ReactNode }) {
  return (
    <div style={{ display: "grid", gridTemplateColumns: "28% 29% 9% 34%", alignItems: "center", borderTop: "1px solid #ddd" }}>
      {/* 18-dic, confirmado contra los colores reales: "Case/Punto de
          siembra" y "Vol. N" son rótulos, ambos con fondo gris — solo las
          2 casillas de nombre quedan blancas. */}
      <b style={{ display: "block", padding: "4px 8px", borderRight: "1px solid #1a1a1a", background: "#efefef" }}>{etiqueta}</b>
      <span style={{ padding: "4px 8px", borderRight: "1px solid #1a1a1a" }}>{valor}</span>
      {/* 18-dic, José (voz): "Vol. 1" se partía en dos líneas — con el
          ancho angosto de antes (680px totales) esta celda (9% de la mitad
          del ancho) no alcanzaba para el texto. Con ANCHO_FICHA_REAL ya
          sobra espacio, pero se deja whiteSpace: nowrap para que nunca más
          se corte, pase lo que pase con el ancho de pantalla. */}
      <span style={{ display: "block", fontWeight: 700, fontSize: 10.5, padding: "4px 8px", borderRight: "1px solid #1a1a1a", background: "#efefef", whiteSpace: "nowrap" }}>{vol}</span>
      <span style={{ padding: "4px 8px" }}>{valorVol}</span>
    </div>
  );
}

/** Caja plana del pie (Stand Oración / Stand APLC) — sin banda de color,
 * solo título + borde, igual que esas dos cajas en la planilla real. */
function CajaPie({
  titulo, sinBordeSuperior, children,
}: {
  titulo: string;
  sinBordeSuperior?: boolean;
  children: ReactNode;
}) {
  return (
    <div style={{ borderTop: sinBordeSuperior ? "none" : undefined, flex: 1 }}>
      {/* 18-dic, José (voz): el título de cada caja (Stand Oración, Stand
          APLC) va con fondo gris de borde a borde, igual que la planilla
          real — el resto del cuadro queda blanco. */}
      <div style={{ fontWeight: 700, fontSize: 11, textAlign: "center", padding: "4px 8px", background: "#efefef", borderBottom: "1px solid #1a1a1a" }}>{titulo}</div>
      <div style={{ fontSize: 11.5, padding: "6px 8px" }}>{children}</div>
    </div>
  );
}

/** Área SIN catálogo fijo todavía (Administración, Stand de Oración, Merch,
 * Amor por la Casa) — lista plana, solo aparece si tiene datos cargados.
 * Mismo código que antes, solo movido a componente para reutilizarlo. */
function BloqueLibre({
  entry, idx,
}: {
  entry: { area: string; puestos: { puesto: string; encargado: string; nombres: string[] }[] };
  idx: number;
}) {
  const color = colorDeArea(entry.area, idx);
  const encargadoArea = entry.puestos.find((p) => p.encargado)?.encargado || "—";
  const filas = entry.puestos.flatMap((p) => pares(p.nombres, 2).map((par) => ({ puesto: p.puesto, par })));
  return (
    <div style={{ marginTop: 8 }}>
      <div style={{ background: color, fontWeight: 700, fontSize: 12, textAlign: "center", padding: "4px 10px", textTransform: "uppercase", border: "1px solid #1a1a1a" }}>
        {entry.area}
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "1.2fr 1fr 1fr" }}>
        <div style={{ padding: "4px 12px", background: color, fontWeight: 700, border: "1px solid #1a1a1a", borderTop: "none" }}>
          ENCARGADO DE ÁREA:
        </div>
        <div style={{ gridColumn: "2 / -1", padding: "4px 12px", fontWeight: 600, textAlign: "center", border: "1px solid #1a1a1a", borderTop: "none", borderLeft: "none" }}>
          {encargadoArea}
        </div>
        {filas.length === 0 && (
          <div style={{ gridColumn: "1 / -1", padding: "4px 12px", color: "#777", border: "1px solid #1a1a1a", borderTop: "none" }}>
            — sin puestos cargados —
          </div>
        )}
        {filas.map((f, i) => (
          <div key={`${f.puesto}-${i}`} style={{ display: "contents" }}>
            <div style={{ padding: "4px 12px", fontWeight: 700, background: color, border: "1px solid #1a1a1a", borderTop: "none" }}>
              {f.puesto}
            </div>
            <div style={{ padding: "4px 12px", fontWeight: 600, textAlign: "center", border: "1px solid #1a1a1a", borderTop: "none", borderLeft: "none" }}>{f.par[0] ?? ""}</div>
            <div style={{ padding: "4px 12px", fontWeight: 600, textAlign: "center", border: "1px solid #1a1a1a", borderTop: "none", borderLeft: "none" }}>{f.par[1] ?? ""}</div>
          </div>
        ))}
      </div>
    </div>
  );
}

/** Campos que siguen siendo manuales — Siembra/Producción ya se copian
 * solos desde la planilla técnica (ver /api/ficha-cabecera). Predicador
 * también se copia sola cuando la planilla respondió, pero José (voz,
 * 15-dic) quiere poder rellenarla él mismo desde su perfil cuando no —
 * con un desplegable que se va guardando solo con cada nombre nuevo, en
 * vez de escribirlo a mano cada vez (ver /api/ficha-cabecera/sugerencias).
 * Stand Merch queda manual hasta que ese equipo tenga su propia área con
 * ficha, como ya tiene Voluntariado. "Case de siembra"/"Punto de siembra"
 * (recuadro "Stand APLC" del pie, confirmado contra la hoja real) quedan
 * manuales también — Amor por la Casa es un registro aparte, una vez al
 * año (construcción futura), así que esto no se conecta a esa área. */
const CAMPOS_MANUALES: { key: keyof NonNullable<Cabecera>; label: string }[] = [
  { key: "predicador", label: "Predicador" },
  { key: "siembra", label: "Siembra, Info y Despedida" },
  { key: "lider_voluntariado", label: "Líderes de Voluntarios" },
  { key: "encargados_tecnicos", label: "Encargado(s) técnico(s)" },
  { key: "stand_merch", label: "Stand AR Merch" },
  // 17-dic, José: el recuadro "Stand APLC" de la planilla real tiene 4
  // casillas de nombre (Vol. 1-4), no un campo de texto único — "él las
  // selecciona desde su perfil" y no vienen de la encuesta de
  // disponibilidad, así que quedan manuales igual que Predicador/Siembra.
  { key: "case_siembra_vol1", label: "Case de siembra — Vol. 1" },
  { key: "case_siembra_vol2", label: "Case de siembra — Vol. 2" },
  { key: "punto_siembra_vol1", label: "Punto de siembra — Vol. 3" },
  { key: "punto_siembra_vol2", label: "Punto de siembra — Vol. 4" },
  // 18-dic: casilla aparte del nombre de cada "Vol. N" (distinta de la de
  // Case/Punto de siembra) — confirmado contra la planilla real con colores.
  { key: "aplc_vol1_nombre", label: "Vol. 1 (nombre)" },
  { key: "aplc_vol2_nombre", label: "Vol. 2 (nombre)" },
  { key: "aplc_vol3_nombre", label: "Vol. 3 (nombre)" },
  { key: "aplc_vol4_nombre", label: "Vol. 4 (nombre)" },
];

/** José (15-dic): en "Predicador" y "Siembra, Info y Despedida" la lista
 * parte siempre con todos los pastores/ministros del campus (ver
 * `predicadores` en /api/ficha-cabecera) — el resto de campos solo usa el
 * historial real de lo ya escrito. */
const CAMPOS_CON_PASTORES_MINISTROS = new Set<keyof NonNullable<Cabecera>>(["predicador", "siembra"]);

const MESES = [
  "enero", "febrero", "marzo", "abril", "mayo", "junio",
  "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre",
];
// 16-dic, José (foto de la ficha real): la fecha va con el mes escrito
// ("20-diciembre-2026"), no en formato dd/mm/aaaa.
function fechaLegible(iso: string): string {
  const [y, m, d] = iso.split("-");
  const dia = String(Number(d));
  const mes = MESES[Number(m) - 1] ?? m;
  return `${dia}-${mes}-${y}`;
}

type PerfilRoles = { roles: string[] };
function esPastorOAdmin(p: PerfilRoles): boolean {
  return p.roles.some((r) => r === "Pastor principal" || r === "Pastor de campus" || r === "Pastor" || r === "Admin app");
}

type PersonaDirectorio = { correo: string; nombre: string };
type SemanaAdmin = { semana: string; hasta: string; correos: string[]; nombres: string[] };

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

  // 18-dic, José: todas las capturas que manda vienen cortadas a la mitad
  // (izquierda o derecha) — la ficha se dibuja SIEMPRE a su ancho real (ANCHO_FICHA_REAL) y
  // antes había que hacer scroll horizontal para verla completa, pero
  // nunca la scrollea del todo y por eso cada vez parece "desordenada" o
  // "distinta a la foto", cuando en realidad solo está viendo un pedazo.
  // Ahora se encoge automáticamente (con `zoom`, que si achica también el
  // alto, no como `transform: scale`) para que quepa entera en la
  // pantalla sin scroll, y al exportar la imagen se vuelve a su tamaño
  // real (ANCHO_FICHA_REAL) por un instante para que la descarga no salga borrosa.
  const envolturaRef = useRef<HTMLDivElement>(null);
  const [escala, setEscala] = useState(1);
  useEffect(() => {
    function recalcular() {
      const ancho = envolturaRef.current?.offsetWidth ?? ANCHO_FICHA_REAL;
      setEscala(Math.min(1, ancho / ANCHO_FICHA_REAL));
    }
    recalcular();
    window.addEventListener("resize", recalcular);
    return () => window.removeEventListener("resize", recalcular);
  }, []);

  // 15-dic, José (voz): el selector de "Administradores de Campus" de la
  // semana va ACÁ (donde se llena la ficha), no en "Mi perfil" — lo llena
  // normalmente el Pastor, y José (Admin app) como respaldo si el Pastor no
  // lo hizo. Debajo queda la imagen lista para compartir.
  const [puedeAdmins, setPuedeAdmins] = useState(false);
  const [personasAdmin, setPersonasAdmin] = useState<PersonaDirectorio[]>([]);
  const [semanaAdmin, setSemanaAdmin] = useState<SemanaAdmin | null>(null);
  const [seleccionAdmin, setSeleccionAdmin] = useState<string[]>([]);
  const [guardandoAdmin, setGuardandoAdmin] = useState(false);
  const [generandoImagenAdmin, setGenerandoImagenAdmin] = useState(false);
  const visorAdminRef = useRef<HTMLDivElement>(null);
  // 18-dic, José (voz): el botón para rellenar los campos pendientes
  // (Predicador, Siembra, Producción, Stands) solo debe verlo él, en su
  // propio perfil de Admin app — un líder de área (ej. Cristian) ve la
  // ficha completa pero SIN ese botón, y solo llena su propia área desde
  // /equipos. Antes no tenía ningún filtro de rol.
  const [esAdminApp, setEsAdminApp] = useState(false);

  useEffect(() => {
    fetch("/api/perfil").then((r) => r.json()).then((j) => {
      if (j.ok) {
        setPuedeAdmins(esPastorOAdmin(j.data));
        setEsAdminApp((j.data.roles ?? []).includes("Admin app"));
      }
    });
  }, []);

  const cargarAdministradores = useCallback(async (f: string, c: string) => {
    const mes = f.slice(0, 7);
    const res = await fetch(`/api/administracion-semanal?mes=${mes}&campus=${encodeURIComponent(c)}`);
    const json = await res.json();
    if (!json.ok) return;
    setPersonasAdmin(json.data.personas);
    const s = (json.data.semanas as SemanaAdmin[]).find((s) => f >= s.semana && f <= s.hasta) ?? null;
    setSemanaAdmin(s);
    setSeleccionAdmin(s?.correos ?? []);
  }, []);

  useEffect(() => {
    if (puedeAdmins) cargarAdministradores(fecha, campus);
  }, [puedeAdmins, fecha, campus, cargarAdministradores]);

  function toggleAdmin(correo: string) {
    setSeleccionAdmin((s) => (s.includes(correo) ? s.filter((c) => c !== correo) : [...s, correo]));
  }

  async function guardarAdministradores() {
    if (!semanaAdmin) return;
    setGuardandoAdmin(true);
    const res = await fetch("/api/administracion-semanal", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ semana: semanaAdmin.semana, campus, correos: seleccionAdmin }),
    });
    const json = await res.json();
    setGuardandoAdmin(false);
    if (!json.ok) { setError(json.error); return; }
    await cargarAdministradores(fecha, campus);
    await cargarFicha(servicio, fecha, campus);
  }

  async function descargarImagenAdmin() {
    if (!visorAdminRef.current) return;
    setGenerandoImagenAdmin(true);
    setError(null);
    try {
      const { default: html2canvas } = await import("html2canvas");
      const canvas = await html2canvas(visorAdminRef.current, { scale: 2, backgroundColor: "#ffffff", useCORS: true });
      const blob: Blob | null = await new Promise((resolve) => canvas.toBlob(resolve, "image/png"));
      if (!blob) throw new Error("sin blob");
      const nombreArchivo = `Administradores ${campus} - ${fecha}.png`.replace(/\//g, "-");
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
      setGenerandoImagenAdmin(false);
    }
  }

  const cargarFicha = useCallback(async (serv: string, f: string, c: string) => {
    setCargando(true);
    const [resFicha, resCab] = await Promise.all([
      fetch(`/api/fichas-servicio?servicio=${encodeURIComponent(serv)}&fecha=${encodeURIComponent(f)}`, { cache: "no-store" }),
      fetch(`/api/ficha-cabecera?servicio=${encodeURIComponent(serv)}&fecha=${encodeURIComponent(f)}&campus=${encodeURIComponent(c)}`, { cache: "no-store" }),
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
      siembra: c2.siembra ?? "",
      lider_voluntariado: c2.lider_voluntariado ?? "",
      encargados_tecnicos: c2.encargados_tecnicos ?? "",
      stand_merch: c2.stand_merch ?? "",
      case_siembra_vol1: c2.case_siembra_vol1 ?? "",
      case_siembra_vol2: c2.case_siembra_vol2 ?? "",
      punto_siembra_vol1: c2.punto_siembra_vol1 ?? "",
      punto_siembra_vol2: c2.punto_siembra_vol2 ?? "",
      aplc_vol1_nombre: c2.aplc_vol1_nombre ?? "",
      aplc_vol2_nombre: c2.aplc_vol2_nombre ?? "",
      aplc_vol3_nombre: c2.aplc_vol3_nombre ?? "",
      aplc_vol4_nombre: c2.aplc_vol4_nombre ?? "",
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

  // 15-dic, José: la ficha completa debe verse EXACTAMENTE igual a la
  // planilla real — eso significa mostrar siempre los bloques y puestos
  // fijos del catálogo (Auditorio, Galería Central, Equipo Conexión, Sala
  // de Bebés, AR Kids, AR Tweens), vacíos si todavía nadie quedó asignado,
  // en vez de solo los puestos que YA tienen alguien cargado en
  // fichas_servicio (que es lo que hacía `porArea` de arriba, y por eso un
  // bloque entero desaparecía si nadie había respondido disponible todavía
  // para ese encuentro). Mismo criterio que ya usa la vista previa por área
  // en /equipos.
  const bloquesCatalogo = useMemo(() => {
    const porPuesto = new Map<string, string[]>();
    for (const f of ficha ?? []) {
      const clave = `${f.area}|${f.puesto.trim()}`;
      if (!porPuesto.has(clave)) porPuesto.set(clave, []);
      if (f.nombre?.trim()) porPuesto.get(clave)!.push(f.nombre.trim());
    }
    return BLOQUES_FICHA.map((b) => ({
      ...b,
      puestos: b.puestos.map((p) => ({ ...p, nombres: porPuesto.get(`${b.area}|${p.puesto}`) ?? [] })),
    }));
  }, [ficha]);

  // Áreas que NO tienen catálogo fijo todavía (Administración, Stand de
  // Oración, Merch, Amor por la Casa, y Técnica/Worship si quedó algo viejo
  // cargado) — siguen con la lista plana de siempre, solo si tienen datos.
  const areasLibres = useMemo(
    () => porArea.filter(({ area }) => !AREAS_CON_PUESTOS_FIJOS.has(area as BloqueFicha["area"])),
    [porArea]
  );
  const areaLibre = useCallback(
    (nombre: string) => areasLibres.find((x) => x.area === nombre),
    [areasLibres]
  );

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
      // vuelve a su tamaño real (ANCHO_FICHA_REAL) antes de capturar — si no, la
      // imagen descargada saldría encogida/borrosa por el zoom de pantalla
      setEscala(1);
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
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
      const ancho = envolturaRef.current?.offsetWidth ?? ANCHO_FICHA_REAL;
      setEscala(Math.min(1, ancho / ANCHO_FICHA_REAL));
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

    for (const b of bloquesCatalogo) {
      if (b.bloque === "Stand Oración") continue; // va en el pie, abajo
      lineas.push("");
      lineas.push(`*${b.bloque.toUpperCase()}*`);
      lineas.push(`Encargado: ${b.encargado}`);
      for (const p of b.puestos) {
        lineas.push(`- ${p.puesto}: ${p.nombres.length > 0 ? p.nombres.join(", ") : "— sin asignar —"}`);
      }
    }
    for (const entry of areasLibres) {
      lineas.push("");
      lineas.push(`*${entry.area.toUpperCase()}*`);
      for (const p of entry.puestos) {
        lineas.push(`- ${p.puesto}: ${p.nombres.length > 0 ? p.nombres.join(", ") : "— sin asignar —"}`);
      }
    }

    lineas.push("");
    lineas.push(`*Predicador:* ${val(c?.predicador)}`);
    lineas.push(`*Siembra, Info y Despedida:* ${val(c?.siembra)} / ${val(c?.despedida)}`);
    const standOracion = bloquesCatalogo.find((b) => b.bloque === "Stand Oración");
    if (standOracion) {
      lineas.push(`*Stand Oración:* ${standOracion.puestos.map((p) => p.nombres[0]).filter(Boolean).join(" y ") || "— sin asignar —"}`);
    }
    lineas.push(`*Producción*`);
    lineas.push(`Productor General: ${val(c?.productorGeneral)}`);
    lineas.push(`Encargados Técnicos de Campus: ${val(c?.encargadosTecnicos)}`);
    lineas.push(`Productor Responsable del Encuentro: ${val(c?.productorEncuentro)}`);
    lineas.push(`Stand AR Merch: ${val(c?.cabecera?.stand_merch)}`);
    lineas.push(`*Stand APLC*`);
    lineas.push(`Case de siembra Vol. 1: ${val(c?.cabecera?.case_siembra_vol1)} — Vol. 1: ${val(c?.cabecera?.aplc_vol1_nombre)}`);
    lineas.push(`Case de siembra Vol. 2: ${val(c?.cabecera?.case_siembra_vol2)} — Vol. 2: ${val(c?.cabecera?.aplc_vol2_nombre)}`);
    lineas.push(`Punto de siembra Vol. 3: ${val(c?.cabecera?.punto_siembra_vol1)} — Vol. 3: ${val(c?.cabecera?.aplc_vol3_nombre)}`);
    lineas.push(`Punto de siembra Vol. 4: ${val(c?.cabecera?.punto_siembra_vol2)} — Vol. 4: ${val(c?.cabecera?.aplc_vol4_nombre)}`);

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

      {!cargando && (
        <>
          {/* 18-dic: la ficha se dibuja SIEMPRE a su ancho real (ANCHO_FICHA_REAL, el
              mismo que la imagen que se descarga/comparte) pero se encoge
              a pantalla completa con `zoom` (no `transform`, para que
              también achique el alto) — así siempre se ve entera, sin
              scroll horizontal ni cortes. Al exportar la imagen vuelve a
              ANCHO_FICHA_REAL reales por un instante para que no salga borrosa. */}
          {/* 18-dic: carga Montserrat (la fuente real de la planilla) desde
              Google Fonts en el navegador — next/font/google no se puede
              usar acá porque necesita bajar el archivo de la fuente durante
              el build, y el build de validación (tsc + next build) corre
              sin salida a internet. */}
          <link rel="preconnect" href="https://fonts.googleapis.com" />
          <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
          <link
            rel="stylesheet"
            href="https://fonts.googleapis.com/css2?family=Montserrat:wght@400;500;600;700;800&display=swap"
          />
          <div ref={envolturaRef} style={{ width: "100%", overflow: "hidden" }}>
          <div style={{ zoom: escala }}>
          <div
            ref={visorRef}
            style={{
              background: "#ffffff", color: "#1a1a1a", width: ANCHO_FICHA_REAL, minWidth: ANCHO_FICHA_REAL,
              fontFamily: MONTSERRAT_FONT_FAMILY, fontSize: 12,
              // 18-dic: confirmado leyendo los bordes reales celda por celda
              // — el marco que envuelve TODA la ficha es "SOLID_THICK" (el
              // más grueso de los 3 niveles reales: SOLID 1px / SOLID_MEDIUM
              // 2px / SOLID_THICK 3px), más grueso que el marco de cada
              // bloque individual (Auditorio, Producción, etc., que es
              // SOLID_MEDIUM = 2px). Antes ambos niveles pesaban 2px igual.
              // La hoja real no tiene esquinas redondeadas.
              border: "3px solid #1a1a1a", overflow: "hidden",
            }}
          >
          {/* 17-dic, José: "los marcos" — en la planilla real el marco
              exterior tiene un margen blanco antes de que empiece la tabla
              de colores, no queda todo pegado al borde. */}
          <div style={{ padding: 10 }}>
            {/* 17-dic, José: mandó la foto real ("Así se tiene que ver") —
                el bloque de campos (Fecha/Horario, Pastores, Administradores
                de Campus/Líderes de Voluntarios) va CENTRADO como un bloque
                compacto, no pegado al borde izquierdo. Administradores y
                Líderes van en la MISMA fila (Pastores queda solo en la suya).
                18-dic, José (voz): el membrete NO es un gris continuo — lo
                confirmé leyendo backgroundColor celda por celda directo de
                la planilla real (filas 2-4 y 8 de "JUEVES 8pm"): gris
                (título+logo), blanco (Fecha/Horario/Pastores/Administradores/
                Líderes), y una franja gris DELGADA de cierre (fila 8, 16px
                de alto real vs. ~21-25px de las filas de datos). Por eso son
                3 tramos apilados, no un solo div gris. */}
            <div style={{ borderBottom: "2px solid #1a1a1a" }}>
              <div style={{ background: "#efefef", padding: "6px 16px 8px" }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start" }}>
                  <div>
                    <div style={{ fontSize: 13, fontWeight: 700, letterSpacing: 0.2 }}>
                      VOLUNTARIOS CAMPUS {campus.toUpperCase()}
                    </div>
                    <div style={{ fontSize: 11, color: "#444", marginTop: 1 }}>Campus {campus}</div>
                  </div>
                  {/* 18-dic, José: "la parte superior ahora es totalmente
                      distinta" — comparando en vivo con la planilla real
                      (scroll a las columnas del logo), confirmé que ahí NO
                      hay texto "arm global" en ninguna celda (val vacío en
                      todas las celdas de esa zona en el JSON de la API) —
                      es una IMAGEN insertada con el wordmark real de la
                      marca, mucho más grande y con la tipografía propia
                      redondeada de ARM Global, no texto en negrita suelto.
                      Se extrajo ese wordmark exacto del ícono de la propia
                      app (public/icon-512.png, que ya lo trae en blanco
                      sobre negro) invirtiendo a negro sobre transparente. */}
                  <img
                    src="/arm-global-wordmark.png"
                    alt="arm global"
                    style={{ height: 22, width: "auto", display: "block" }}
                  />
                </div>
              </div>
              {/* 18-dic, José (voz): "líder voluntario está centrado en la
                  página... debe estar más a un lado" — confirmado contra
                  los merges reales (fila 6-7 de "JUEVES 8pm"): Líderes de
                  Voluntarios NO está en la misma fila que Administradores,
                  va en una columna aparte a la derecha (cols Q-AA, 38%),
                  centrada verticalmente junto a las filas de Pastores +
                  Administradores (cols C-Q, 62%) — la MISMA línea P/Q que
                  divide el cuadro de abajo. Fecha/Horario, Pastores y
                  Administradores quedan apilados en la columna izquierda,
                  ya no en un único grid centrado de 4 columnas. */}
              {/* 18-dic, José: "sigue estando mal, igual que el de abajo" —
                  leyendo la API celda por celda (fila 5-7 de "JUEVES 8pm")
                  confirmé que esto NO es una lista compacta "Rótulo: valor"
                  en una sola línea — cada campo es ROTULO (alineado a la
                  derecha) + CASILLA centrada CON SUBRAYADO (borde inferior),
                  como un formulario para llenar a mano, con texto en negrita
                  los dos (rótulo y valor). Fecha/Horario van en la MISMA
                  fila, cada uno con su propio rótulo+casilla (proporción real
                  6:8:6:5 columnas = Fecha rótulo / Fecha casilla / Horario
                  rótulo / Horario casilla). Pastores y Administradores van
                  cada uno en su fila, rótulo 6 / casilla 8. */}
              <div style={{ background: "#fff", padding: "6px 16px", display: "grid", gridTemplateColumns: "62% 38%" }}>
                <div style={{ display: "flex", flexDirection: "column", gap: 6, fontSize: 11.5 }}>
                  <div style={{ display: "grid", gridTemplateColumns: "6fr 8fr 6fr 5fr", alignItems: "end", columnGap: 6 }}>
                    <b style={{ textAlign: "right" }}>Fecha:</b>
                    <span style={{ textAlign: "center", borderBottom: "1px solid #1a1a1a", fontWeight: 700 }}>{fechaLegible(fecha)}</span>
                    <b style={{ textAlign: "right" }}>Horario:</b>
                    <span style={{ textAlign: "center", borderBottom: "1px solid #1a1a1a", fontWeight: 700 }}>{c?.horario || "—"}</span>
                  </div>
                  <div style={{ display: "grid", gridTemplateColumns: "6fr 8fr", alignItems: "end", columnGap: 6 }}>
                    <b style={{ textAlign: "right" }}>Pastores:</b>
                    <span style={{ textAlign: "center", borderBottom: "1px solid #1a1a1a", fontWeight: 700 }}>
                      {c && c.pastoresCampus.length > 0 ? c.pastoresCampus.join(" y ") : "—"}
                    </span>
                  </div>
                  <div style={{ display: "grid", gridTemplateColumns: "6fr 8fr", alignItems: "end", columnGap: 6 }}>
                    <b style={{ textAlign: "right" }}>Administradores de Campus:</b>
                    <span style={{ textAlign: "center", borderBottom: "1px solid #1a1a1a", fontWeight: 700 }}>
                      {c && c.administradoresCampus.length > 0 ? c.administradoresCampus.join(" - ") : "—"}
                    </span>
                  </div>
                </div>
                <div style={{ display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", textAlign: "center", fontSize: 11.5, borderLeft: "1px solid #ddd", paddingLeft: 10 }}>
                  <b>Líderes de Voluntarios:</b>
                  <span>{vacio(c?.cabecera?.lider_voluntariado)}</span>
                </div>
              </div>
              <div style={{ background: "#efefef", height: 7 }} />
            </div>

            {c?.cabecera?.cerrada && (
              <div style={{ fontSize: 11, fontWeight: 700, color: "#b91c1c", textAlign: "center", padding: "4px 0", borderBottom: "1px solid #1a1a1a" }}>
                🔒 CERRADA{c.cabecera.cerrada_por ? ` · ${c.cabecera.cerrada_por}` : ""}
              </div>
            )}
            {c && !c.deTecnica && (
              <div style={{ fontSize: 11, color: "#b45309", padding: "6px 12px", borderBottom: "1px solid #1a1a1a" }}>
                No se pudo leer la planilla técnica — Predicador/Siembra/Producción quedan en lo último guardado manual.
              </div>
            )}

            {/* Áreas — banda de color + tabla de puestos, igual que la ficha en papel.
                Los bloques con catálogo fijo (Auditorio, Galería Central, Equipo
                Conexión, Sala de Bebés, AR Kids, AR Tweens) se muestran SIEMPRE,
                vacíos si todavía nadie quedó asignado — igual que la planilla real,
                que nunca "esconde" un bloque. Las áreas sin catálogo (Administración,
                Stand de Oración, Merch, Amor por la Casa) siguen con la lista plana,
                y solo aparecen si tienen datos cargados. */}
            {areaLibre("Administración") && (
              <BloqueLibre entry={areaLibre("Administración")!} idx={0} />
            )}
            {bloquesCatalogo.filter((b) => b.area === "Voluntariado").map((b) => (
              <BloqueCatalogo key={b.bloque} b={b} />
            ))}
            {bloquesCatalogo.filter((b) => b.area === "Conexión").map((b) => (
              <BloqueCatalogo key={b.bloque} b={b} />
            ))}
            {bloquesCatalogo.filter((b) => b.bloque === "Sala de Bebés").map((b) => (
              <BloqueCatalogo key={b.bloque} b={b} />
            ))}
            {/* 18-dic, confirmado con los bordes reales (fila 35): esta
                banda lleva marco propio completo (arriba/abajo/lados) de
                2px, igual peso que el marco de cada bloque — antes era
                1px, igual que las líneas internas. */}
            <div style={{ background: "#d9d2e9", fontWeight: 700, fontSize: 11, textAlign: "center", padding: "4px 10px", border: "2px solid #1a1a1a", marginTop: 8 }}>
              Encargados Ministerios Kids &amp; Tweens:
            </div>
            {bloquesCatalogo.filter((b) => b.bloque === "AR Kids" || b.bloque === "AR Tweens").map((b) => (
              <BloqueCatalogo key={b.bloque} b={b} pegadoArriba />
            ))}
            {areasLibres
              .filter((x) => x.area !== "Administración")
              .map((entry, i) => (
                <BloqueLibre key={entry.area} entry={entry} idx={i + 2} />
              ))}

            {/* Pie — predicador/siembra y Stand Oración, luego Producción y
                Stand AR Merch/APLC, lado a lado como en la ficha en papel
                (confirmado contra la hoja real "Fichas DOMINGO 6pm", no
                solo la foto: Vol. 1/Vol. 2 de Stand Oración SÍ llevan
                nombre real; los "Vol. N" de Stand APLC son solo un rótulo,
                siempre vacíos en la planilla real). */}
            {/* 18-dic, José (voz, con foto de la planilla real): el cuadro
                de abajo va dentro de UN marco exterior grueso y oscuro que
                envuelve los 4 recuadros juntos (Predicador/Siembra, Stand
                Oración, Producción, Stand AR Merch/APLC); las líneas DE
                ADENTRO (entre celdas) son finas y claras. Antes el marco
                exterior y las líneas internas pesaban igual (1px) — se
                sube el marco exterior a 2px para que se note la jerarquía
                visual que tiene la hoja real. */}
            <div style={{ border: "2px solid #1a1a1a", marginTop: 10 }}>
            {/* 18-dic, José (voz): "la línea donde termina Administradores
                de Campus... coincide cuando termina P e inicia Q" — medido
                en los merges reales de "JUEVES 8pm": el valor de
                Administradores de Campus ocupa cols H-Q (668px de los
                1071px totales de C a AA = 62%), y Líderes de Voluntarios
                ocupa cols Q-AA (403px = 38%). Esa misma línea P/Q es la que
                divide el cuadro de abajo (Predicador/Producción a la
                izquierda, Stand Oración/Merch+APLC a la derecha) — por eso
                el split pasa de "1fr 1fr" (50/50) a "62% 38%", para que
                quede UNA sola vertical continua desde el membrete hasta el
                final de la ficha. */}
            <div style={{ display: "grid", gridTemplateColumns: "62% 38%" }}>
              <div style={{ borderRight: "1px solid #1a1a1a" }}>
                <TablaEtiquetas
                  // 18-dic, medido en la hoja real (fila 48-49, cols3-6
                  // rótulo = 233px vs cols7-12 valor = 241px, de un total
                  // de 474px): rótulo ≈49%, casi mitad y mitad — no 58%.
                  anchoEtiqueta="49%"
                  filas={[
                    // 18-dic, confirmado contra los colores reales de la
                    // planilla (fila 48-49): el rótulo de Predicador y de
                    // Siembra también lleva fondo gris, igual que los demás
                    // rótulos del pie — antes solo Stand AR Merch lo tenía.
                    { etiqueta: "Predicador", valor: vacio(c?.predicador), grisEtiqueta: true },
                    { etiqueta: "Siembra, Info & Despedida", valor: `${vacio(c?.siembra)} / ${vacio(c?.despedida)}`, grisEtiqueta: true },
                  ]}
                />
              </div>
              <CajaPie titulo="Stand Oración">
                {/* 18-dic, José (voz): "ahí deberían haber 2 casillas" —
                    Vol. 1 y Vol. 2 van en celdas con borde, en una sola
                    fila, no como texto suelto. */}
                <div style={{ display: "grid", gridTemplateColumns: "auto 1fr auto 1fr", margin: "-6px -8px" }}>
                  {(bloquesCatalogo.find((b) => b.bloque === "Stand Oración")?.puestos ?? []).map((p, i) => (
                    <div key={p.puesto} style={{ display: "contents" }}>
                      {/* 18-dic, confirmado contra los colores reales: "Vol.
                          1"/"Vol. 2" también llevan fondo gris, como el
                          resto de los rótulos del pie. */}
                      <b style={{ display: "block", padding: "4px 8px", borderRight: "1px solid #1a1a1a", borderLeft: i === 0 ? "none" : "1px solid #1a1a1a", background: "#efefef" }}>{p.puesto}</b>
                      <span style={{ padding: "4px 8px", textAlign: "center" }}>{p.nombres[0] || "—"}</span>
                    </div>
                  ))}
                </div>
              </CajaPie>
            </div>
            <div style={{ display: "grid", gridTemplateColumns: "62% 38%", borderTop: "1px solid #1a1a1a" }}>
              <div>
                <div style={{ fontWeight: 700, fontSize: 11, textAlign: "center", padding: "4px 0", background: "#efefef", borderBottom: "1px solid #1a1a1a" }}>Producción</div>
                <TablaEtiquetas
                  // 18-dic, medido en la hoja real (fila 52-54, cols3-7
                  // rótulo = 297px vs cols8-12 valor = 177px, de 474px):
                  // rótulo ≈63% — más ancho que Predicador/Siembra porque
                  // acá los rótulos son más largos ("Productor Responsable
                  // del Encuentro").
                  anchoEtiqueta="63%"
                  filas={[
                    // 18-dic, confirmado contra los colores reales: las 3
                    // filas de Producción también llevan el rótulo gris.
                    { etiqueta: "Productor General", valor: vacio(c?.productorGeneral), grisEtiqueta: true },
                    { etiqueta: "Encargados Técnicos de Campus", valor: vacio(c?.encargadosTecnicos), grisEtiqueta: true },
                    { etiqueta: "Productor Responsable del Encuentro", valor: vacio(c?.productorEncuentro), grisEtiqueta: true },
                    // 18-dic, José: "sigue estando mal el cuadro de bajo" —
                    // revisando de nuevo la foto real exportada de la hoja
                    // con colores, "Producción" SÍ tiene una 4ª fila con
                    // borde completo (rótulo gris vacío + casilla blanca
                    // vacía), igual de alta que las 4 filas de "Stand APLC".
                    // La corrección anterior (quitar esta fila, comentario de
                    // arriba) estaba mal — se basó en una lectura apurada de
                    // la foto, no en la hoja con colores real. Se repone.
                    { etiqueta: "", valor: "", grisEtiqueta: true },
                  ]}
                />
              </div>
              <div style={{ display: "flex", flexDirection: "column", borderLeft: "1px solid #1a1a1a" }}>
                {/* 18-dic, José (voz): "no lo veo en el mismo orden" — en la
                    hoja real con colores (fila 51), "Stand AR Merch" y el
                    título "Stand APLC" NO van apilados (uno completo arriba
                    del otro); van EN LA MISMA FILA, lado a lado — Merch
                    ocupa la parte izquierda (cols14-19 ≈56%) y el título de
                    APLC la derecha (cols20-25 ≈44%). Recién debajo de esa
                    fila compartida empiezan las 4 filas de datos de Stand
                    APLC, esas sí a todo el ancho. Antes Merch tenía su
                    propia fila completa arriba y APLC su título completo
                    debajo — dos bloques apilados en vez de uno compartido. */}
                <div style={{ display: "grid", gridTemplateColumns: "56% 44%", borderBottom: "1px solid #1a1a1a" }}>
                  <div style={{ borderRight: "1px solid #1a1a1a" }}>
                    <TablaEtiquetas
                      // 18-dic, medido (fila 51, cols14-15 rótulo=142px vs
                      // cols16-19 valor=148px, de 290px): ≈49%.
                      anchoEtiqueta="49%"
                      filas={[{ etiqueta: "Stand AR Merch", valor: vacio(c?.cabecera?.stand_merch), grisEtiqueta: true }]}
                    />
                  </div>
                  <div style={{ fontWeight: 700, fontSize: 11, textAlign: "center", padding: "4px 8px", background: "#efefef" }}>Stand APLC</div>
                </div>
                <div>
                  <FilaStandAPLC etiqueta="Case de siembra" valor={vacio(c?.cabecera?.case_siembra_vol1)} vol="Vol. 1" valorVol={vacio(c?.cabecera?.aplc_vol1_nombre)} />
                  <FilaStandAPLC etiqueta="Case de siembra" valor={vacio(c?.cabecera?.case_siembra_vol2)} vol="Vol. 2" valorVol={vacio(c?.cabecera?.aplc_vol2_nombre)} />
                  <FilaStandAPLC etiqueta="Punto de siembra" valor={vacio(c?.cabecera?.punto_siembra_vol1)} vol="Vol. 3" valorVol={vacio(c?.cabecera?.aplc_vol3_nombre)} />
                  <FilaStandAPLC etiqueta="Punto de siembra" valor={vacio(c?.cabecera?.punto_siembra_vol2)} vol="Vol. 4" valorVol={vacio(c?.cabecera?.aplc_vol4_nombre)} />
                </div>
              </div>
            </div>
            </div>

            <div style={{ fontSize: 10, color: "#aaa", textAlign: "center", padding: "8px 0", borderTop: "1px solid #1a1a1a" }}>
              Generado desde la app · {new Date().toLocaleDateString("es-CL")}
            </div>
          </div>
          </div>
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
            {esAdminApp && (
              <button
                type="button"
                className="boton-secundario"
                style={{ width: "auto", padding: "0 14px" }}
                onClick={() => setEditando((v) => !v)}
              >
                {editando ? "Cerrar edición" : "Editar predicador / líder / stands"}
              </button>
            )}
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

          {puedeAdmins && semanaAdmin && (
            <section className="tarjeta stack" style={{ marginTop: 14 }}>
              <p style={{ fontWeight: 600, margin: 0 }}>Administradores de Campus de esta semana</p>
              <p className="muted" style={{ margin: 0, fontSize: "0.82rem" }}>
                Normalmente la llena el Pastor de Campus; si no lo hizo, tú (Admin app) puedes hacerlo de respaldo
                acá mismo. Semana del {fechaLegible(semanaAdmin.semana)} al {fechaLegible(semanaAdmin.hasta)}.
              </p>
              <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                {personasAdmin.map((p) => (
                  <button
                    key={p.correo}
                    type="button"
                    className="chip"
                    aria-pressed={seleccionAdmin.includes(p.correo)}
                    onClick={() => toggleAdmin(p.correo)}
                  >
                    {p.nombre}
                  </button>
                ))}
              </div>
              <button type="button" className="boton" onClick={guardarAdministradores} disabled={guardandoAdmin}>
                {guardandoAdmin ? "Guardando…" : "Guardar administradores"}
              </button>

              <div
                ref={visorAdminRef}
                style={{
                  background: "#ffffff", color: "#1a1a1a", maxWidth: 360, marginTop: 10,
                  fontFamily: MONTSERRAT_FONT_FAMILY, fontSize: 12,
                  border: "1px solid #e2e2e2", borderRadius: 8, padding: "14px 16px",
                }}
              >
                <div style={{ fontWeight: 700, fontSize: 13, textAlign: "center", borderBottom: "2px solid #1a1a1a", paddingBottom: 8, marginBottom: 8 }}>
                  ADMINISTRADORES DE CAMPUS
                </div>
                <div style={{ fontSize: 11, color: "#555", textAlign: "center", marginBottom: 8 }}>
                  {campus} · Semana del {fechaLegible(semanaAdmin.semana)} al {fechaLegible(semanaAdmin.hasta)}
                </div>
                <div style={{ fontSize: 13, fontWeight: 600, textAlign: "center" }}>
                  {personasAdmin.filter((p) => seleccionAdmin.includes(p.correo)).map((p) => p.nombre).join(" y ") || "— sin asignar —"}
                </div>
              </div>
              <button
                type="button"
                className="boton-secundario"
                style={{ width: "auto", padding: "0 14px", marginTop: 8 }}
                onClick={descargarImagenAdmin}
                disabled={generandoImagenAdmin}
              >
                {generandoImagenAdmin ? "Generando…" : "Descargar / compartir imagen"}
              </button>
            </section>
          )}

          {editando && esAdminApp && (
            <section className="tarjeta stack" style={{ marginTop: 14 }}>
              <p className="muted" style={{ margin: 0, fontSize: "0.82rem" }}>
                Siembra y Producción ya se copian solos desde la planilla técnica. Predicador se copia sola cuando la
                planilla respondió — si no, la rellenas tú acá. El resto queda manual. En Predicador y Siembra el
                desplegable parte con todos los pastores y ministros del campus; en los demás campos, con los
                nombres que ya usaste antes. En cualquiera puedes escribir uno nuevo — queda guardado para la
                próxima vez.
              </p>
              {CAMPOS_MANUALES.map((campo) => {
                const listId = `sugerencias-${campo.key}`;
                const basePastoresMinistros = CAMPOS_CON_PASTORES_MINISTROS.has(campo.key) ? (datosCabecera?.predicadores ?? []) : [];
                const opciones = Array.from(new Set([...basePastoresMinistros, ...(sugerencias[campo.key] ?? [])]));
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
                      placeholder={
                        campo.key === "lider_voluntariado" || campo.key === "siembra" || campo.key === "encargados_tecnicos"
                          ? "Nombre y nombre (si son dos, sepáralos con un guión: Nombre - Nombre)"
                          : undefined
                      }
                    />
                    <datalist id={listId}>
                      {opciones.map((n) => <option key={n} value={n} />)}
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
