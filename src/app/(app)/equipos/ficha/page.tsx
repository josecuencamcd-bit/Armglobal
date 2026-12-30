"use client";

import { useEffect, useLayoutEffect, useMemo, useRef, useState, useCallback, useContext, createContext, useId, Suspense, type ReactNode, type CSSProperties } from "react";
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
import { esSoloLiderDeAreasSinVisualizacionFicha } from "@/lib/visibilidad-modulos";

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
  // 29-dic, José (voz): "Productor General" y "Productor Responsable del
  // Encuentro" quedaban pendientes sin forma de rellenarlos a mano — la
  // columna ya existía en la tabla y en el POST (ver /api/ficha-cabecera),
  // solo faltaba acá en el tipo del frontend para poder editarlos igual
  // que Predicador/Siembra/Encargados técnicos.
  productor_general: string | null;
  productor_responsable: string | null;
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
// 18-dic, José (voz): "no se toca solo la imagen, la eliminas... arma una
// nueva desde cero, tomando en consideración lo que te dije que tienes
// que hacer al principio: replicar la que está en el Drive." — se borró
// por completo el clon hecho a mano en HTML/CSS (bloque por bloque,
// adivinando proporciones) y se reemplaza por este método: la IMAGEN REAL
// de la planilla (exportada directo de Google Drive, PDF→PNG, no una
// captura de pantalla ni un dibujo) se usa como fondo fijo — ella trae el
// logo real, los colores reales, los 3 niveles de borde reales, la
// tipografía real y TODAS las etiquetas/rótulos fijos de la hoja, porque
// es literalmente la hoja de cálculo dibujada por Google. La app solo
// escribe ENCIMA los datos que cambian semana a semana (fecha, nombres),
// en la posición exacta de cada casillero — posición calculada con
// `pctBox`, verificada celda por celda contra la API de Sheets (merges +
// valores reales), no a ojo. Ver src/lib/ficha-coords.ts.
import {
  pctBox,
  COLS_WIDE2,
  COLS_NARROW4,
  ENCARGADO_COLS,
  LABEL_COLS,
  BLOQUE_ROWS,
  ENCARGADO_ROW_PCT,
  PUESTO_ROW_PCT,
  PIE_ROW_PCT,
  CABECERA,
  PIE,
  TOTAL_W,
  BORDE_COLS,
  PIE_GRID_ROWS,
  PIE_GRID_ROW,
  PIE_GRID_COLS_IZQ,
  PIE_GRID_COLS_DER,
  pieGridBoxIzq,
  pieGridBoxDer,
  trackIzq,
  trackDer,
  type PctBox,
} from "@/lib/ficha-coords";

const FICHA_IMG = "/ficha-plantilla-v4.png";

/** 19-dic, José: "no me deja hacer scroll" en el celular. La primera
 * sospecha (los textos sobrepuestos tapando el toque) ya se corrigió con
 * `pointerEvents:"none"`, pero por si el problema real era el costo de
 * recalcular `container-type: inline-size` + `cqw` en decenas de celdas a
 * la vez en un celular modesto (un feature más nuevo y más pesado que no
 * hace falta), se cambia a algo más simple y más compatible: medir una
 * sola vez (con ResizeObserver) el ancho real en píxeles con el que se
 * está dibujando la imagen, y repartir ese número a cada celda por
 * contexto — un cálculo de JS liviano, en vez de cientos de unidades
 * `cqw` recalculándose solas. */
const EscalaCtx = createContext(1);
/** Sube cuando hay que re-medir todos los `Campo` con datos ya
 * definitivos: cuando Montserrat termina de cargar, y cuando la imagen
 * de fondo termina de cargar y el contenedor ya tiene su alto real (ver
 * comentario 27-dic). */
const RemedirCtx = createContext(0);
// 27-dic, 4to aviso de José el mismo día: reforzar con DOM la grilla
// COMPLETA de cada bloque duplicaba el borde que la imagen real ya
// trae (líneas "de más"/dobladas) en todo lo que la imagen ya dibuja
// bien. Ahora LineaH/LineaV se usan solo puntualmente (ver
// BloqueOverlay/CABECERA) para los 2-3 bordes puntuales confirmados
// como débiles en la imagen real — por eso quedan siempre encendidas,
// sin umbral de ancho: no hay nada que puedan "duplicar".
const LineasDomCtx = createContext(true);

/** 27-dic, 3er aviso de José el mismo día (voz): "tiene que haber una
 * letra estándar... no se tiene que ver un cuadro con letra más chica y
 * un cuadro con letra más grande" — el auto-ajuste por celda (cada
 * `Campo` se achica SOLO lo que necesita) hacía que un nombre corto se
 * viera grande/negrita y uno largo se viera chico, en la MISMA fila de
 * puestos — inconsistente aunque ningún nombre individual se cortara.
 * Se cambia a un ajuste GLOBAL: cada `Campo` sigue midiendo cuánto
 * necesitaría achicarse él solo, pero en vez de aplicar su propio
 * número, lo reporta acá — y una sola pasada (en el nivel de la ficha
 * completa, después de que TODOS los `Campo` ya midieron, en el mismo
 * commit de React) calcula el mínimo de todos y se lo aplica a TODOS
 * por igual, así ningún cuadro queda con una letra visualmente distinta
 * a los demás. */
type FactorRegistrado = { span: HTMLSpanElement; fontSizeBase: number; factor: number };
const RegistroFactorCtx = createContext<{
  registrar: (id: string, entry: FactorRegistrado) => void;
  quitar: (id: string) => void;
}>({ registrar: () => {}, quitar: () => {} });

function usePx(pxEnAnchoReal: number): number {
  const escala = useContext(EscalaCtx);
  return pxEnAnchoReal * escala;
}

/** Una celda de VALOR (dato que cambia cada semana) sobrepuesta en la
 * posición exacta de la imagen real. Los RÓTULOS (Fecha:, Horario:,
 * ENCARGADO DE ÁREA:, los títulos de cada bloque, etc.) no se dibujan acá
 * — ya están pintados en la imagen de fondo, porque son fijos en la
 * planilla real. */
function Campo({
  box,
  gridArea,
  children,
  align = "center",
  size = 11,
  wrap = false,
  independiente = false,
}: {
  // Uno de los dos: `box` (posición absoluta en % — el resto de la
  // ficha) o `gridArea` (celda de una grilla CSS Grid compartida — el
  // pie, ver PIE_GRID_*). Nunca los dos a la vez.
  box?: PctBox;
  gridArea?: { col: string; row: string };
  children: ReactNode;
  align?: "left" | "center" | "right";
  size?: number;
  // 28-dic, José (auditoría): "Líderes de Voluntarios" junta 2 nombres
  // ("Mario Villegas - Nicol Oyarzo") en una celda angosta que en la
  // ficha real solo alcanza para una palabra corta ("06:00 pm" en
  // Horario) — ni al tamaño mínimo (factor 0.5) entraba una sola línea
  // sin cortarse contra el borde. La fila SÍ tiene alto de sobra para 2
  // líneas. Con wrap=true el texto quiebra en el salto de línea ("\n")
  // que le pase el llamador, en vez de recortarse en una sola línea.
  wrap?: boolean;
  // 29-dic, José (voz): "Líderes de Voluntarios" en una sola línea
  // (revertido el quiebre del 28-dic) hacía que ESTE campo necesitara
  // achicarse mucho más que el resto — y como el factor de "letra
  // estándar" es el MÍNIMO de todos los campos, arrastraba para abajo
  // también a Pastores/Horario/etc., que José reportó "muy pequeña".
  // Con `independiente` este campo mide y aplica SU PROPIO factor (sin
  // piso 0.5, sin reportarlo al registro compartido), así se achica lo
  // que haga falta sin afectar el tamaño estándar del resto de la ficha.
  independiente?: boolean;
}) {
  const escala = useContext(EscalaCtx);
  const remedirTick = useContext(RemedirCtx);
  const { registrar, quitar } = useContext(RegistroFactorCtx);
  const fontSize = usePx(size);
  const padX = usePx(2);
  // 30-dic, José (texto): "que no quede pegado al margen derecho...
  // respire sin tocar el borde ni cortarse". Con wrap+independiente
  // (hoy solo Líderes de Voluntarios) el `maxWidth:100%` del <span>
  // permite usar TODO el ancho disponible antes de quebrar línea, así
  // que el texto podía terminar a 1px del borde en cualquiera de los 2
  // lados. Se reserva un respiro extra (en el mismo sistema de escala
  // que el resto de la ficha, no px fijos) solo para estos campos,
  // sumado al padding normal — así siempre queda un margen visible,
  // sin afectar ningún otro campo de la ficha.
  const respiroWrap = usePx(3);
  // 30-dic, José (texto): aun en una sola línea, pidió "asegúrate de
  // que el contenedor tenga suficiente espacio o un margen derecho
  // adecuado para que quepa todo el texto... sin tocar el borde
  // derecho" — el respiro extra ya no depende de `wrap` (se sacó),
  // depende solo de `independiente` (hoy, únicamente este campo).
  const padXEfectivo = independiente ? padX + respiroWrap : padX;
  const contenedorRef = useRef<HTMLDivElement>(null);
  const textoRef = useRef<HTMLSpanElement>(null);
  const id = useId();
  // 27-dic, José: probé un corrimiento hacia abajo (biasDown) pensando
  // que el contraste del color del título engañaba al ojo — José mandó
  // la foto de la ficha REAL (Google Drive) como referencia: ahí el
  // encargado va centrado parejo, igual arriba que abajo, sin ningún
  // corrimiento. Se saca el bias por completo; centrado matemático
  // simple (como ya estaba antes del bias) es lo correcto.
  // "las letras son muy grandes no se lee todo" — nombres
  // largos (dos pastores juntos, "Pra Fulana B. / Pastora de Campus",
  // etc.) no entraban en su recuadro con un tamaño fijo y se cortaban.
  // En vez de un tamaño fijo para todos, se mide el ancho real del texto
  // y se achica SOLO si no entra — igual que el auto-ajuste de Google
  // Sheets — para que un nombre corto se vea grande y uno largo se vea
  // chico pero completo, nunca cortado.
  //
  // Mismo día, José mandó foto de "Equipo Conexión": el nombre del
  // encargado se veía "pisado" contra el título de arriba, como si le
  // faltara la línea de separación. No era la imagen (se revisó pixel a
  // pixel, la línea está ahí) ni el ancho — era el ALTO: en una fila bien
  // angosta, el texto (tamaño fijo en sheet-units) terminaba más alto que
  // su propia fila una vez convertido a píxeles de pantalla, y aunque el
  // recuadro lo recorta (overflow:hidden), un texto que casi no entra se
  // ve pegado/encimado con la fila de arriba. Se agrega el mismo ajuste
  // mirando el ALTO disponible, no solo el ancho.
  //
  // 3er aviso, mismo día (voz): "tiene que haber una letra estándar" —
  // este efecto YA NO aplica su propio factor: mide cuánto necesitaría
  // achicarse ESTE campo y lo REPORTA (ver RegistroFactorCtx); quien
  // aplica el tamaño final a todos por igual es la pasada global en el
  // nivel de la ficha completa, más abajo.
  useLayoutEffect(() => {
    const cont = contenedorRef.current;
    const texto = textoRef.current;
    if (!cont || !texto) return;
    // 27-dic (2do bug del mismo día): este efecto se repite varias veces
    // (remedirTick sube con Montserrat, con el resize del contenedor, con
    // la carga de la imagen...). La 2da vez que corre, el <span> ya está
    // pintado con el fontSize ACHICADO de la vez anterior — medir
    // scrollWidth ahí da un ancho más chico que el real, "entra" de
    // sobra, factorAjuste vuelve a 1, y el texto se recorta de nuevo. Hay
    // que medir siempre contra el tamaño NATURAL (sin achicar), nunca
    // contra lo que esté pintado en ese momento.
    texto.style.fontSize = `${fontSize}px`;
    const anchoDisponible = cont.clientWidth - padXEfectivo * 2;
    const anchoNecesario = texto.scrollWidth;
    // 27-dic: en filas angostas (Encargado de Área, Predicador/Siembra) el
    // texto quedaba pegado al borde de la fila de arriba o abajo —
    // matemáticamente la caja cae bien, pero sin margen interno el glifo
    // roza la línea divisoria de la imagen y se ve como una tachadura. Se
    // reserva 1px arriba y 1px abajo (padY) para que nunca toque el borde.
    const padY = 1;
    const altoDisponible = cont.clientHeight - padY * 2;
    const altoNecesario = texto.scrollHeight;
    // 29-dic, 3er aviso (José, con foto marcada: "entre las dos líneas
    // rojas"): con 0.90 quedó un espacio visible de sobra (más de lo
    // necesario) antes del borde real de la ficha — José pidió usar ese
    // espacio para que la letra crezca más, mirándolo visualmente en la
    // imagen (no solo el margen matemático). Se sube a 0.94: sigue
    // dejando un espacio visible real (no vuelve al 0.97 que quedaba
    // pegado al borde), pero más angosto, para una letra más grande. El
    // resto de la ficha (registro compartido) sigue con 0.97 sin cambios.
    const margenSeguridad = independiente ? 0.94 : 0.97;
    let factor = 1;
    if (anchoDisponible > 0 && anchoNecesario > anchoDisponible) {
      factor = Math.min(factor, (anchoDisponible / anchoNecesario) * margenSeguridad);
    }
    if (altoDisponible > 0 && altoNecesario > altoDisponible) {
      factor = Math.min(factor, (altoDisponible / altoNecesario) * margenSeguridad);
    }
    if (independiente) {
      // No pasa por el registro compartido: se aplica acá mismo, sin el
      // piso de 0.5 de la "letra estándar", para no arrastrar a los demás
      // campos. Alto sobra (fila de 2 filas de la planilla), así que el
      // único límite real es el ancho.
      // 29-dic, José (voz, con foto): se probó un `minPx` que forzaba un
      // tamaño mínimo aunque no entrara, dejando que el texto se saliera
      // del cuadro (overflow:visible) — en la pantalla angosta real de
      // José esto se salía del marco de la ficha y se veía cortado a la
      // mitad ("Nicol O..."). José pidió la regla contraria y más
      // segura: "cuando el nombre exceda el espacio, se ajuste la
      // letra" — que se achique solo lo que haga falta para SIEMPRE
      // entrar en el cuadro, nunca que se salga. Por eso no hay piso acá:
      // el único límite es `factor` (cuánto entra), sin forzar un mínimo.
      texto.style.fontSize = `${fontSize * factor}px`;
    } else {
      registrar(id, { span: texto, fontSizeBase: fontSize, factor });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, registrar, independiente, children, fontSize, padXEfectivo, box?.width, box?.height, gridArea?.col, gridArea?.row, escala, remedirTick]);
  useEffect(() => () => { if (!independiente) quitar(id); }, [id, quitar, independiente]);
  // 28-dic, José: "configura la cuadrícula del pie con una estructura
  // fija obligatoria, usando CSS Grid" — cuando el llamador pasa
  // `gridArea` (en vez de `box`), este Campo deja de ser una caja con
  // top/left/width/height en % calculados por separado (como el resto
  // de la ficha) y pasa a ser una celda de la grilla CSS compartida del
  // pie (ver PIE_GRID_* en ficha-coords.ts): su posición la fija
  // únicamente el índice de fila/columna de esa grilla, nunca un
  // cálculo propio — así una fila del pie no puede volver a quedar
  // "corrida" respecto a las demás.
  const posStyle: CSSProperties = gridArea
    ? { position: "static", gridColumn: gridArea.col, gridRow: gridArea.row }
    : { position: "absolute", top: `${box!.top}%`, left: `${box!.left}%`, width: `${box!.width}%`, height: `${box!.height}%` };
  return (
    <div
      ref={contenedorRef}
      style={{
        ...posStyle,
        display: "flex",
        alignItems: "center",
        justifyContent: align === "left" ? "flex-start" : align === "right" ? "flex-end" : "center",
        padding: `1px ${padXEfectivo}px`,
        // 19-dic, José: en el celular no se podía hacer scroll sobre la
        // ficha — estos textos sobrepuestos (hay decenas, cubriendo toda
        // la imagen) tapaban el toque. Son solo texto, nunca se tocan, así
        // que se dejan pasar los gestos a la página de abajo.
        pointerEvents: "none",
        // 29-dic, José (voz, con foto): se probó un overflow:visible para
        // un tamaño mínimo forzado — en su pantalla real el texto se
        // salía del marco de la ficha y quedaba cortado. José pidió la
        // regla seria: el texto SIEMPRE se achica lo necesario para
        // entrar en su cuadro, nunca se sale — por eso overflow:hidden
        // para todos los campos, sin excepción.
        overflow: "hidden",
      }}
    >
      <span
        ref={textoRef}
        style={{
          fontWeight: 700,
          color: "#1a1a1a",
          fontSize: `${fontSize}px`,
          lineHeight: 1.1,
          whiteSpace: wrap ? "pre-line" : "nowrap",
          // 29-dic, José (voz, instrucción textual): "ajuste de texto
          // (word-wrap: break-word) y mantén un margen interno para que
          // nunca toque los bordes, sin importar el largo del nombre".
          // `pre-line` ya quiebra solo en los espacios cuando no entra en
          // el ancho; `break-word` además corta una palabra/apellido
          // suelto que por sí solo sea más ancho que el cuadro.
          // `maxWidth:100%` es necesario para que el <span>, al ser hijo
          // de un flex, de verdad se vea forzado a envolver en vez de
          // seguir creciendo de ancho.
          overflowWrap: wrap ? "break-word" : undefined,
          wordBreak: wrap ? "break-word" : undefined,
          maxWidth: wrap ? "100%" : undefined,
          textAlign: wrap ? (align === "left" ? "left" : align === "right" ? "right" : "center") : undefined,
          // 28-dic, José (voz, desde el celular): "Pra Mariana / Pastores
          // de Campus", "Min. Jennifer Rubio", "Min. Ana Varela" y
          // "Mario Villegas - Nicol Oyarzo" salían cortados en el
          // celular, aunque en el navegador de escritorio se veían
          // perfectos — mismo %, mismo código. Causa real (confirmado
          // midiendo en viewport 375px con user-agent móvil): a estos
          // tamaños de letra tan chicos (bajo ~7-8px), Chrome/Android
          // aplica "font boosting" — infla el texto para que se lea,
          // IGNORANDO el fontSize en px que ya calculamos para que
          // calzara exacto en su caja. textSizeAdjust:"100%" apaga ese
          // inflado solo en este <span> — el fontSize calculado (medido,
          // con auto-achique) vuelve a ser el que realmente se pinta.
          WebkitTextSizeAdjust: "100%",
          textSizeAdjust: "100%",
        } as CSSProperties}
      >
        {children}
      </span>
    </div>
  );
}

// 27-dic, José: "hay vario lugares que no estan las lineas completadas"
// — varias líneas internas de la grilla (entre "Ingreso auditorio 1" y
// "2", entre los puestos de cada área, etc.) SÍ están en la imagen real
// a resolución completa (se revisó pixel a pixel), pero al achicar la
// imagen para que entre completa en una pantalla de celular, esas
// líneas de 1-2px quedan demasiado finas para el navegador y
// desaparecen — un problema de la imagen RASTER al achicarse, no de los
// datos. Engrosarlas más en la imagen no alcanza sin also engrosar la
// letra (ya se probó y José lo rechazó, 19-dic). La solución robusta:
// dibujar esas líneas con DOM (no con la imagen), en la posición exacta
// ya calculada con pctBox — un div nunca pierde su grosor al achicarse,
// a diferencia de un pixel de una imagen.
function LineaH({ row, c1, c2 }: { row: number; c1: number; c2: number }) {
  const mostrar = useContext(LineasDomCtx);
  const box = pctBox(row, row, c1, c2);
  if (!mostrar) return null;
  return (
    <div
      style={{
        position: "absolute",
        top: `${box.top}%`,
        left: `${box.left}%`,
        width: `${box.width}%`,
        height: 0,
        borderTop: "1.5px solid #1a1a1a",
        pointerEvents: "none",
      }}
    />
  );
}
// 29-dic, José (voz, con captura + comparación directa contra AR Kids): se
// había diagnosticado mal esto como "falta la línea divisoria en la
// imagen" y se llegó a agregar un LineaV por DOM entre los 2 nombres
// anchos de Auditorio/Galería. Revisando el DOM en vivo (no solo la
// captura) se confirmó que el problema real era otro: esas filas estaban
// cayendo por error en las 4 columnas angostas (ver el fix de `cols` más
// abajo, en el "else" de BloqueOverlay) en vez de las 2 anchas, así que
// los nombres quedaban lejos de donde la imagen sí trae la línea
// divisoria real. Con el ancho correcto, la línea de la imagen queda
// exactamente entre los 2 nombres — no hizo falta ningún LineaV nuevo, y
// se sacó otra vez para no duplicar la línea real (mismo criterio del
// 27-dic para el resto de la grilla).

// 28-dic, José: el pie ya no usa cajas calculadas campo por campo
// (pieBox, antes acá) — ver PIE_GRID_* en ficha-coords.ts y su uso más
// abajo (gridArea en vez de box): todos los valores del pie comparten
// ahora una sola grilla CSS Grid con filas/columnas fijas.

/** Los nombres de un puesto, sobrepuestos en la fila `row` — 2 columnas
 * anchas o 4 angostas, igual que la planilla real (ver COLS_WIDE2 /
 * COLS_NARROW4 en ficha-coords.ts). */
function FilaNombres({
  row,
  cols,
  nombres,
  filaPct,
}: {
  row: number;
  cols: [number, number][];
  nombres: string[];
  /** 27-dic, José: "centra los nombres sin tocar lo que ya está bien" —
   * igual que ENCARGADO_ROW_PCT, para Conexión/Sala de Bebés/Kids/Tweens
   * el top/height de la fila de NOMBRES tampoco sale de pctBox (mismo
   * corrimiento que ya se corrigió para su encargado) — sale medido
   * directo del PNG real. Auditorio/Galería no mandan esto, así que
   * siguen con pctBox tal cual, sin tocarlos. */
  filaPct?: { top: number; bottom: number };
}) {
  return (
    <>
      {cols.map((c, i) => {
        const colBox = pctBox(row, row + 1, c[0], c[1]);
        const box: PctBox = filaPct
          ? { top: filaPct.top, height: filaPct.bottom - filaPct.top, left: colBox.left, width: colBox.width }
          : colBox;
        return (
          // 28-dic, José: revertido a 14 — la parte de arriba (Auditorio,
          // Galería, Conexión, Sala de Bebés, Kids, Tweens) ya estaba
          // perfecta y no debía tocarse; el 13 solo aplicaba al pie
          // (Predicador/Siembra), que se corrige aparte abajo en vez de
          // acá.
          <Campo key={i} box={box} size={14}>
            {nombres[i] ?? ""}
          </Campo>
        );
      })}
      {/* 29-dic: se saca el LineaV que se había agregado acá mismo, un rato
          antes, por un diagnóstico equivocado — el "cuadro pegado sin
          línea" que José reportaba en Auditorio/Galería no era por falta
          de línea en la imagen: era porque esas filas estaban usando por
          error las 4 columnas angostas (ver el fix de `cols` más abajo,
          en el "else" de BloqueOverlay) en vez de las 2 anchas, así que
          los nombres quedaban corridos lejos de donde sí está la línea
          divisoria real de la imagen. Arreglado el ancho, la línea real
          de la imagen queda exactamente donde corresponde entre los 2
          nombres — no hace falta duplicarla por DOM (mismo criterio ya
          confirmado el 27-dic para el resto de la grilla). */}
    </>
  );
}

type PuestoConNombres = { puesto: string; max: number; agrupa?: number; filasFijas?: number; nombres: string[] };

/** Dibuja todos los valores (encargado + nombres de cada puesto) de UN
 * bloque fijo (Auditorio, Galería Central, Equipo Conexión, Sala de
 * Bebés, AR Kids o AR Tweens), fila por fila, en el mismo orden y
 * cantidad de filas que trae la hoja real (confirmado celda por celda,
 * no a ojo: ver BLOQUE_ROWS). */
function BloqueOverlay({ bloqueNombre, encargado, puestos }: { bloqueNombre: keyof typeof BLOQUE_ROWS; encargado: string; puestos: PuestoConNombres[] }) {
  const header = BLOQUE_ROWS[bloqueNombre].header;
  let row = header + 2;
  // 27-dic, José: el top/height de esta fila ya NO sale de pctBox()
  // (acumulado de ROWS_PX, que arrastra el corrimiento documentado en
  // ENCARGADO_ROW_PCT) — sale medido directo del PNG real. El left/width
  // sigue de pctBox porque las columnas nunca tuvieron ese problema.
  const colBox = pctBox(header + 1, header + 2, ENCARGADO_COLS[0], ENCARGADO_COLS[1]);
  const encargadoPct = ENCARGADO_ROW_PCT[bloqueNombre];
  const encargadoBox: PctBox = {
    top: encargadoPct.top,
    height: encargadoPct.bottom - encargadoPct.top,
    left: colBox.left,
    width: colBox.width,
  };
  const elems: ReactNode[] = [
    // 27-dic, José: en la ficha real (Google Sheets) esta fila usa letra
    // tamaño 12 — se iguala directamente a ese valor.
    <Campo key="encargado" box={encargadoBox} align="center" size={12}>
      {encargado}
    </Campo>,
  ];
  // 27-dic, José: mismo corrimiento del encargado (ver ENCARGADO_ROW_PCT)
  // en las filas de NOMBRES de Conexión/Sala de Bebés/Kids/Tweens — se mide
  // directo del PNG real (PUESTO_ROW_PCT).
  // 28-dic (voz, "los nombres están tocando todas las líneas de arriba"):
  // Auditorio/Galería tienen el mismo corrimiento (más chico, pero
  // suficiente para tocar la línea) — se agregan también, con un índice
  // secuencial `filaIdx` que avanza fila por fila en el mismo orden del
  // catálogo (ver comentario junto a PUESTO_ROW_PCT), en vez del `[0]` fijo
  // que bastaba cuando solo Conexión/Sala de Bebés (un solo puesto "else"
  // por bloque) lo usaban.
  const filaPctBloque = PUESTO_ROW_PCT[bloqueNombre];
  let filaIdx = 0;
  for (const p of puestos) {
    if (p.agrupa === 1) {
      // Acomodadores: una fila por persona, nombre solo en la 1ª columna
      // ancha (la 2ª queda en blanco, igual que en la hoja real). Se usa
      // FilaNombres (en vez de un Campo suelto) para que también dibuje
      // el divisor entre las dos columnas anchas, igual que las demás filas.
      const filas = p.filasFijas ?? 1;
      for (let i = 0; i < filas; i++) {
        elems.push(
          <FilaNombres
            key={`${p.puesto}-${i}`}
            row={row}
            cols={COLS_WIDE2}
            nombres={[p.nombres[i] ?? ""]}
            filaPct={filaPctBloque?.[filaIdx]}
          />
        );
        row += 1;
        filaIdx += 1;
      }
    } else if ((p.filasFijas ?? 1) > 1) {
      // AR Kids / AR Tweens "Voluntarios": bloque de `filasFijas` filas x
      // 4 columnas angostas (rótulo fusionado, ya pintado en la imagen).
      const filas = p.filasFijas!;
      for (let i = 0; i < filas; i++) {
        elems.push(
          <FilaNombres
            key={`${p.puesto}-${i}`}
            row={row + i}
            cols={COLS_NARROW4}
            nombres={p.nombres.slice(i * COLS_NARROW4.length, (i + 1) * COLS_NARROW4.length)}
            filaPct={filaPctBloque?.[i]}
          />
        );
      }
      row += filas;
    } else {
      // Conexión ajusta su ancho según cuánta gente hay esa semana (2
      // columnas anchas con 2 o menos; 4 angostas con más), confirmado
      // contra dos fotos reales de semanas distintas. 27-dic: el chequeo
      // "p.max === 4" estaba MAL — `max` es el tope fijo del catálogo
      // (siempre 4 para Conexión, sea cual sea la cantidad real de esta
      // semana), así que esa condición daba SIEMPRE verdadero y Conexión
      // quedaba en 4 columnas angostas aunque hubiera solo 2 personas
      // (se veían los nombres pegados a la izquierda, sin usar el ancho
      // real de su fila). Sala de Bebés SÍ debe ser siempre angosta (lo
      // dice su propio catálogo), por eso se distingue por bloque, no
      // por `max`.
      // 29-dic (voz, José insistió varias veces viendo "Ingreso auditorio 1"
      // y "Voluntarios Siembra"): el chequeo anterior limitaba las 2
      // columnas anchas SOLO a "Equipo Conexión", así que Auditorio/Galería
      // (cuyos puestos son siempre max:2, ver nota del 16-dic arriba en
      // BLOQUES_FICHA — "cols 7-16 y 16-27") caían siempre en las 4
      // angostas por el "else". Eso corría los 2 nombres a las columnas
      // angostas 0 y 1 (cols 7-12 y 12-16), lejos de la línea divisoria
      // real que trae la imagen en el borde de las 2 columnas anchas
      // (col 16) — por eso se veían "pegados", sin línea entre ellos: la
      // línea existe, pero no donde quedaban los nombres.
      // Primer intento (abajo) fue poner esto en base a nombres.length<=2
      // para TODO este "else" — rompió "Sala de Bebés" (1 sola persona,
      // "María", quedó movida a la 2ª columna ancha en vez de la 1ª
      // angosta) porque esa fila SIEMPRE es de 4 angostas, tenga 1 nombre
      // o 4 (igual que Kids/Tweens — ver nota del 18-dic en
      // BLOQUES_FICHA). José además confirmó por voz, de nuevo, que
      // "Conexión" también es SIEMPRE 4 cuadros angostos, igual que Kids/
      // Tweens/Sala de Bebés — no ajusta el ancho según la cantidad de
      // gente (eso corregía la nota del 17-dic, que había quedado mal
      // interpretada). Así que el único bloque de este "else" con 2
      // columnas anchas es Auditorio/Galería; todo el resto (Conexión,
      // Sala de Bebés) va siempre con las 4 angostas.
      const cols =
        bloqueNombre === "Auditorio" || bloqueNombre === "Galería Central"
          ? COLS_WIDE2
          : COLS_NARROW4;
      elems.push(<FilaNombres key={p.puesto} row={row} cols={cols} nombres={p.nombres} filaPct={filaPctBloque?.[filaIdx]} />);
      row += 1;
      filaIdx += 1;
    }
  }
  // 27-dic, 8vo aviso (voz, muy insistente — "cada cuadro debe tener
  // sus líneas completas", "en muchos cuadros colocaste doble línea"):
  // se midió PIXEL POR PIXEL (script sobre ficha-plantilla.png, no a
  // ojo) la franja vertical a la derecha de los 6 bloques — el borde
  // derecho real de la imagen YA está presente y completo en el 100%
  // de las filas de los 6 bloques (y de la cabecera). El diagnóstico
  // del 6to aviso ("falta en todo el documento") fue un error: la
  // línea v-der que se agregó ahí duplicaba un borde que la imagen
  // siempre tuvo. Se saca esa línea; el borde derecho queda 100% a
  // cargo de la imagen, igual que el resto de la grilla. Solo se
  // mantiene el divisor horizontal entre "ENCARGADO DE ÁREA" y el
  // primer puesto (esa sí es una línea real y débil en la imagen,
  // confirmada por el mismo método).
  // 27-dic: se saca el LineaH duplicado de aquí — la imagen real YA trae
  // esa línea divisoria (confirmado arriba); dibujarla también por DOM
  // la hacía chocar visualmente con el texto de "ENCARGADO DE ÁREA" en
  // filas angostas (parecía una tachadura).
  return <>{elems}</>;
}
const CAMPOS_MANUALES: { key: keyof NonNullable<Cabecera>; label: string }[] = [
  { key: "predicador", label: "Predicador" },
  { key: "siembra", label: "Siembra, Info y Despedida" },
  { key: "lider_voluntariado", label: "Líderes de Voluntarios" },
  // 29-dic, José (voz): "Productor General" y "Productor del Encuentro"
  // quedaban pendientes sin forma de rellenarlos a mano cuando la planilla
  // técnica no traía el dato — la columna (productor_general,
  // productor_responsable) y el guardado en la API ya existían, solo
  // faltaba agregarlos acá para poder escribirlos igual que Predicador/
  // Siembra.
  { key: "productor_general", label: "Productor General" },
  { key: "productor_responsable", label: "Productor Responsable del Encuentro" },
  { key: "encargados_tecnicos", label: "Encargado(s) técnico(s)" },
  { key: "stand_merch", label: "Stand AR Merch" },
  { key: "case_siembra_vol1", label: "Case de siembra — Vol. 1" },
  { key: "case_siembra_vol2", label: "Case de siembra — Vol. 2" },
  { key: "punto_siembra_vol1", label: "Punto de siembra — Vol. 3" },
  { key: "punto_siembra_vol2", label: "Punto de siembra — Vol. 4" },
  { key: "aplc_vol1_nombre", label: "Vol. 1 (nombre)" },
  { key: "aplc_vol2_nombre", label: "Vol. 2 (nombre)" },
  { key: "aplc_vol3_nombre", label: "Vol. 3 (nombre)" },
  { key: "aplc_vol4_nombre", label: "Vol. 4 (nombre)" },
];

const CAMPOS_CON_PASTORES_MINISTROS = new Set<keyof NonNullable<Cabecera>>(["predicador", "siembra"]);

const MESES = [
  "enero", "febrero", "marzo", "abril", "mayo", "junio",
  "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre",
];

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
  const [error, setError] = useState<string | null>(null);
  const [editando, setEditando] = useState(false);
  const [form, setForm] = useState<Record<string, string>>({});
  const [guardando, setGuardando] = useState(false);
  // 15-dic: desplegable que se va guardando solo — nombres ya usados antes
  // en cada campo manual, para no escribirlos de nuevo cada semana.
  const [sugerencias, setSugerencias] = useState<Record<string, string[]>>({});
  const [cerrando, setCerrando] = useState(false);
  // 19-dic, José: "no me deja hacer scroll" en el celular. Se cambió de
  // `container-type: inline-size` + `cqw` (que recalcula solo cientos de
  // unidades y en un celular modesto puede dejar la página pesada/trabada)
  // a medir UNA vez el ancho real en px con ResizeObserver y repartirlo a
  // cada celda por contexto (ver EscalaCtx) — mismo resultado visual, con
  // mucho menos trabajo para el navegador.
  // 27-dic: el auto-ajuste de cada nombre mide el ancho/alto real del
  // texto apenas se pinta — pero si Montserrat (Google Fonts) todavía no
  // cargó en ese instante, mide con la tipografía de reemplazo del
  // navegador (otro ancho) y el cálculo queda mal. Además, el recuadro de
  // CADA celda es un % de alto del contenedor, cuya altura real la pone la
  // imagen de fondo recién cuando termina de cargar — antes de eso el
  // contenedor mide 0 de alto, el chequeo de alto se salta (ver Campo) y
  // el tamaño queda sin achicar aunque la fila real sea angosta (así se
  // vio "Conexión" pisado contra la línea de arriba). Se vuelve a medir
  // todo cuando (a) la tipografía real ya cargó y (b) la imagen de fondo
  // ya cargó y el contenedor tiene su alto final.
  const [remedirTick, setRemedirTick] = useState(0);
  useEffect(() => {
    if (typeof document === "undefined" || !("fonts" in document)) return;
    document.fonts.ready.then(() => setRemedirTick((n) => n + 1));
  }, []);
  // 28-dic, José (probando desde el celular real): "Pra Mariana / Pastores
  // de Campus", "Min. Jennifer Rubio", "Min. Ana Varela" y "Mario Villegas
  // - Nicol Oyarzo" salían cortados SOLO en el celular — en el navegador
  // de escritorio se veían perfectos. Causa real (confirmado con un log
  // temporal en producción, window.__DEBUG_ANCHO_FICHA quedaba siempre en
  // 1100 — el valor por defecto — incluso tras redimensionar la ventana):
  // este `div` (ref={fichaWrapRef}) solo existe en el DOM cuando
  // `!cargando` (más abajo, "{!cargando && (...)}") — en el primer render
  // (cargando=true) el div todavía NO existe, así que cuando este efecto
  // corrió (una sola vez, dependencias "[]") `fichaWrapRef.current` era
  // null, y se salió sin hacer nada (`if (!el) return`). Cuando
  // `cargando` pasa a false y el div real se monta, este efecto NUNCA
  // vuelve a correr (array de dependencias vacío = "una vez al montar EL
  // COMPONENTE", no "cuando aparece el elemento") — `anchoFichaPx` se
  // queda para siempre en su valor inicial, ANCHO_FICHA_REAL=1100, sin
  // importar el ancho real de pantalla. En una ventana de escritorio
  // ancha (celular sobre todo) el contenedor real suele medir >=1100px
  // de todos modos (tope de `maxWidth`), así que el error quedaba
  // oculto — por eso "en el navegador se ve perfecto". En el celular el
  // contenedor real mide ~340px, muchísimo menos que el 1100 asumido, así
  // que el tamaño de letra calculado (pensado para una caja 3x más
  // ancha) no entra en su casillero real y se corta. Arreglo: un
  // callback ref (en vez de useRef + useEffect con deps vacías) — éste SÍ
  // se dispara cada vez que React adjunta el nodo real al DOM, sea en el
  // primer render o, como acá, varios renders después.
  const anchoObserverRef = useRef<ResizeObserver | null>(null);
  const [anchoFichaPx, setAnchoFichaPx] = useState(ANCHO_FICHA_REAL);
  // 29-dic, José (voz): además del callback ref de arriba (que mide el
  // ancho), se guarda el nodo acá en un ref normal para poder capturarlo
  // como imagen (ver compartirImagenFicha, más abajo) — un callback ref
  // no se puede leer con `.current` fuera de sí mismo.
  const fichaElRef = useRef<HTMLDivElement | null>(null);
  const fichaWrapRef = useCallback((el: HTMLDivElement | null) => {
    fichaElRef.current = el;
    anchoObserverRef.current?.disconnect();
    anchoObserverRef.current = null;
    if (!el) return;
    const medir = () => {
      setAnchoFichaPx(el.offsetWidth || ANCHO_FICHA_REAL);
      // el ResizeObserver también dispara cuando cambia el ALTO del
      // contenedor (p.ej. cuando la imagen de fondo termina de cargar y
      // deja de medir 0) — se aprovecha para forzar que cada Campo
      // re-mida su propio alto disponible (ver RemedirCtx).
      setRemedirTick((n) => n + 1);
    };
    medir();
    const obs = new ResizeObserver(medir);
    obs.observe(el);
    anchoObserverRef.current = obs;
  }, []);
  // 27-dic, 3er aviso (voz): "letra estándar" — cada `Campo` reporta acá
  // (sin aplicar nada él mismo) cuánto necesitaría achicarse; esta pasada
  // corre DESPUÉS de todos ellos en el mismo commit de React (los efectos
  // de los hijos siempre corren antes que los del padre), así que cuando
  // llega acá ya están TODOS los reportes de esta vuelta — calcula el
  // mínimo y lo aplica, el mismo número, a cada uno. Sin lista de
  // dependencias: corre después de cada render, para no perderse ningún
  // reporte nuevo (nombre que cambió, campus distinto, etc.).
  const mapaFactoresRef = useRef(new Map<string, FactorRegistrado>());
  const registrarFactor = useCallback((id: string, entry: FactorRegistrado) => {
    mapaFactoresRef.current.set(id, entry);
  }, []);
  const quitarFactor = useCallback((id: string) => {
    mapaFactoresRef.current.delete(id);
  }, []);
  useLayoutEffect(() => {
    const entradas = Array.from(mapaFactoresRef.current.values());
    if (entradas.length === 0) return;
    const factorEstandar = Math.max(0.5, Math.min(...entradas.map((e) => e.factor)));
    for (const e of entradas) {
      e.span.style.fontSize = `${e.fontSizeBase * factorEstandar}px`;
    }
    // Sin lista de dependencias a propósito: debe correr después de
    // CADA render, no solo al montar.
  });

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
  // 29-dic, José (voz): "no me la comparte como imagen" — el 18-dic había
  // pedido sacar la exportación a imagen de la ficha completa y dejar solo
  // el texto plano por WhatsApp; hoy pidió que vuelva la opción de
  // compartir como imagen (además del texto). Mismo mecanismo que ya usa
  // "Administradores de Campus" (html2canvas + navigator.share con
  // archivo, con fallback a descarga).
  const [generandoImagenFicha, setGenerandoImagenFicha] = useState(false);
  const visorAdminRef = useRef<HTMLDivElement>(null);
  // 18-dic, José (voz): el botón para rellenar los campos pendientes
  // (Predicador, Siembra, Producción, Stands) solo debe verlo él, en su
  // propio perfil de Admin app — un líder de área (ej. Cristian) ve la
  // ficha completa pero SIN ese botón, y solo llena su propia área desde
  // /equipos. Antes no tenía ningún filtro de rol.
  const [esAdminApp, setEsAdminApp] = useState(false);
  // 29-dic, José (voz): "el botón de confirmar la ficha no lo debe tener
  // más nadie sino yo nada más" — antes lo veía cualquiera que abriera
  // esta página, sin ningún chequeo. Ahora depende del permiso puntual
  // puede_publicar_fichas (perfiles), no de un rol.
  const [puedePublicarFicha, setPuedePublicarFicha] = useState(false);
  const [sinVisualizacionFicha, setSinVisualizacionFicha] = useState(false);

  useEffect(() => {
    fetch("/api/perfil").then((r) => r.json()).then((j) => {
      if (j.ok) {
        setPuedeAdmins(esPastorOAdmin(j.data));
        setEsAdminApp((j.data.roles ?? []).includes("Admin app"));
        setPuedePublicarFicha(!!j.data.puede_publicar_fichas);
        setSinVisualizacionFicha(esSoloLiderDeAreasSinVisualizacionFicha(j.data));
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
      productor_general: c2.productor_general ?? "",
      productor_responsable: c2.productor_responsable ?? "",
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

  /** 18-dic, José (voz): "elimina la maldita imagen" — saca la exportación
      a imagen PNG (botón "Descargar/compartir imagen") de la ficha
      completa. Se mantiene "Compartir por WhatsApp" (texto plano, no usa
      esta función) y la vista en pantalla tal cual.
      29-dic, José (voz): pidió que vuelva — "compartir por WhatsApp" le
      mandaba texto y él esperaba una imagen. Se agrega de nuevo como
      botón aparte ("Compartir imagen"), sin tocar el de texto. */
  async function compartirImagenFicha() {
    if (!fichaElRef.current) return;
    setGenerandoImagenFicha(true);
    setError(null);
    try {
      const { default: html2canvas } = await import("html2canvas");
      // 29-dic, José (voz, con foto): "se despixela mucho cuando uno le
      // hace zoom" — con `scale` fijo en 2, en un celular angosto (la
      // ficha se ve a ~350-450px de ancho en pantalla) la imagen salía
      // de ~700-900px, muy poco para un documento con letra chica y
      // mucho detalle. Se calcula el scale para que el canvas capturado
      // siempre salga al ancho NATIVO real de la plantilla de fondo
      // (public/ficha-plantilla-v4.png, 1944px — ver ficha-coords.ts),
      // sin importar qué tan angosta se vea la ficha en el celular de
      // turno; así el texto (que SÍ se recalcula nítido a cualquier
      // escala, por ser DOM, no una captura de pantalla) sale siempre a
      // la máxima resolución real de la plantilla, no a la resolución
      // de pantalla del celular. Con piso 2 y techo 5 para no generar
      // un archivo absurdamente pesado en una pantalla muy angosta ni
      // quedar por debajo de lo anterior en una ancha.
      //
      // 30-dic, José (texto): "configura una mayor resolución... duplicando
      // la escala (scale: 2 o devicePixelRatio) para que no se vea borrosa".
      // El techo de 5 (puesto el 29-dic) se quedaba CORTO contra la
      // resolución nativa de la plantilla (1944px) en cualquier celular con
      // la ficha a menos de 1944/5=389px de ancho en pantalla — o sea, en la
      // inmensa mayoría de los celulares reales (~350-420px): el canvas
      // exportado salía por debajo de 1944px, con la imagen de fondo
      // reescalada hacia ABAJO y luego hacia arriba otra vez al verla con
      // zoom — ahí es donde se veía borrosa. No es cuestión de
      // devicePixelRatio (eso ajusta nitidez de pantalla, no resolución de
      // diseño): el objetivo correcto sigue siendo iguaLar SIEMPRE el ancho
      // nativo real de la plantilla, sin importar cuán angosto esté el
      // celular — por eso se duplica el TECHO (5 → 10, tal como pidió:
      // "duplicando la escala") en vez de fijar un número estático. Con el
      // techo en 10, cualquier celular de 194px de ancho para arriba (todos,
      // en la práctica) exporta el canvas exactamente a 1944px nativos, sin
      // reescalar hacia abajo.
      const ANCHO_NATIVO_PLANTILLA = 1944;
      const anchoActual = fichaElRef.current.clientWidth || ANCHO_NATIVO_PLANTILLA / 2;
      const scale = Math.min(10, Math.max(2, ANCHO_NATIVO_PLANTILLA / anchoActual));
      const canvas = await html2canvas(fichaElRef.current, { scale, backgroundColor: "#ffffff", useCORS: true });
      const blob: Blob | null = await new Promise((resolve) => canvas.toBlob(resolve, "image/png"));
      if (!blob) throw new Error("sin blob");
      const nombreArchivo = `Ficha ${servicio} ${campus} - ${fecha}.png`.replace(/\//g, "-");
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
      setError("No se pudo generar la imagen de la ficha.");
    } finally {
      setGenerandoImagenFicha(false);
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
  // 29-dic, José (voz): "ni Twin ni Kit pueden ver [la ficha]... conexión sí
  // ve la ficha, pero solo visualización" — NO es "nadie más que yo ve la
  // ficha": solo quien lidera ÚNICAMENTE Kids y/o Tweens queda sin acceso
  // mientras no esté publicada (confirma su gente desde Mi equipo). Un
  // líder de cualquier otra área, un Pastor/Admin app o quien puede
  // publicar ven la ficha completa en cualquier momento. Una vez publicada
  // (cerrada), cualquiera puede verla — es la misma pantalla que usa "Ver
  // tu ficha" desde Inicio.
  const puedeVerFichaCompleta = !sinVisualizacionFicha || puedePublicarFicha || !!c?.cabecera?.cerrada;
  const vacio = (v: string | null | undefined) => (v && v.trim() ? v : "—");
  // 28-dic, José: "separa la estructura fija de los datos dinámicos... si no hay
  // datos de Drive, la celda debe quedar VACÍA pero con su tamaño y borde
  // intactos". A diferencia de `vacio()` (usado en la cabecera superior y en el
  // mensaje de WhatsApp, donde "—" sigue siendo útil), en el PIE la celda ya
  // tiene tamaño fijo (celda de PIE_GRID) y borde propio (parte de la imagen de
  // fondo) sin depender del contenido — así que acá no mostramos ningún
  // placeholder: si no hay dato, el <span> queda vacío y la celda no se nota.
  const vacioPie = (v: string | null | undefined) => (v && v.trim() ? v : "");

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

      {!cargando && !puedeVerFichaCompleta && (
        <div className="tarjeta" style={{ textAlign: "center" }}>
          <p style={{ fontWeight: 600, margin: "0 0 6px" }}>Esta ficha todavía no está publicada.</p>
          <p className="muted" style={{ fontSize: "0.85rem", margin: 0 }}>
            Confirma a tu gente desde{" "}
            <Link href="/equipos" style={{ color: "var(--accent)" }}>
              Mi equipo
            </Link>
            . Vas a poder ver la ficha completa cuando se publique.
          </p>
        </div>
      )}

      {!cargando && puedeVerFichaCompleta && (
        <>
          {/* Montserrat (la fuente real de la planilla) para que el texto
              sobrepuesto combine con el de la imagen de fondo. */}
          <link rel="preconnect" href="https://fonts.googleapis.com" />
          <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
          <link
            rel="stylesheet"
            href="https://fonts.googleapis.com/css2?family=Montserrat:wght@400;500;600;700;800&display=swap"
          />

          {c?.cabecera?.cerrada && (
            <div style={{ fontSize: 11, fontWeight: 700, color: "#b91c1c", textAlign: "center", padding: "6px 0" }}>
              🔒 CERRADA{c.cabecera.cerrada_por ? ` · ${c.cabecera.cerrada_por}` : ""}
            </div>
          )}
          {c && !c.deTecnica && (
            <div style={{ fontSize: 11, color: "#b45309", padding: "6px 0" }}>
              No se pudo leer la planilla técnica — Predicador/Siembra/Producción quedan en lo último guardado manual.
            </div>
          )}

          <div
            ref={fichaWrapRef}
            style={{
              position: "relative",
              width: "100%",
              maxWidth: ANCHO_FICHA_REAL,
              margin: "0 auto",
              fontFamily: MONTSERRAT_FONT_FAMILY,
            }}
          >
            <img
              src="/ficha-plantilla-v4.png"
              alt="Ficha de voluntarios — planilla real"
              style={{ width: "100%", display: "block" }}
              onLoad={() => setRemedirTick((n) => n + 1)}
            />
            <EscalaCtx.Provider value={anchoFichaPx / TOTAL_W}>
            <RemedirCtx.Provider value={remedirTick}>
            <LineasDomCtx.Provider value={true}>
            <RegistroFactorCtx.Provider value={{ registrar: registrarFactor, quitar: quitarFactor }}>

            {/* ── Cabecera: Fecha / Horario / Pastores / Administradores / Líderes ── */}
            {/* 30-dic, José (texto): "Aumenta el tamaño de fuente en los
                campos de nombres para que sean más legibles" — los 5 campos
                de esta cabecera (Fecha, Horario, Pastores, Administradores,
                Líderes) compartían el tamaño por defecto (11). Se midió en
                vivo: ninguno estaba recortándose (factor=1 en los 5, el más
                ajustado — Administradores — con ~26% de margen de sobra), así
                que subir el tamaño no iba a achicar nada más en el resto de
                la ficha (puestos/encargado/pie no comparten este registro con
                Administradores salvo por el mismo factor estándar global, y
                éste solo baja de 1 si algún campo deja de entrar). Se sube a
                13 (+18%): se volvió a medir después del cambio y los 5 siguen
                con factor=1, sin achicarse — letra más grande, mismo
                "estándar" parejo entre los 5, sin tocar nada fuera de la
                cabecera. */}
            <Campo box={pctBox(CABECERA.fechaRow, CABECERA.fechaRow + 1, CABECERA.valorIzqCols[0], CABECERA.valorIzqCols[1])} size={13}>
              {fechaLegible(fecha)}
            </Campo>
            <Campo box={pctBox(CABECERA.fechaRow, CABECERA.fechaRow + 1, CABECERA.horarioValorCols[0], CABECERA.horarioValorCols[1])} size={13}>
              {c?.horario || "—"}
            </Campo>
            <Campo box={pctBox(CABECERA.pastoresRow, CABECERA.pastoresRow + 1, CABECERA.valorIzqCols[0], CABECERA.valorIzqCols[1])} size={13}>
              {c && c.pastoresCampus.length > 0 ? c.pastoresCampus.join(" y ") : "—"}
            </Campo>
            <Campo box={pctBox(CABECERA.administradoresRow, CABECERA.administradoresRow + 1, CABECERA.valorIzqCols[0], CABECERA.valorIzqCols[1])} size={13}>
              {c && c.administradoresCampus.length > 0 ? c.administradoresCampus.join(" - ") : "—"}
            </Campo>
            <Campo
              box={pctBox(CABECERA.pastoresRow, CABECERA.administradoresRow + 1, CABECERA.lideresValorCols[0], CABECERA.lideresValorCols[1])}
              independiente
              align="left"
              size={13}
              // 30-dic, José (texto): "Configura el contenedor para
              // alinear el texto a la izquierda usando justify-content:
              // flex-start o text-align: left, y agrégale un margen
              // izquierdo para que quede alineado con las etiquetas de la
              // izquierda" — `align="left"` ya hace justifyContent:
              // flex-start en el contenedor; el margen izquierdo es el
              // padding (`padXEfectivo`) que ya tenía este campo.
              // 30-dic, José (foto de la hoja real de Drive): "la imagen
              // que te envié es como se ve en la planilla del Drive... te
              // estoy pidiendo que la dejes acá, pero lo que has hecho es
              // que la has colocado en doble línea y es en una sola
              // línea" — se saca `wrap`: vuelve a una sola línea, igual
              // que la hoja real, dejando que el auto-achique por ancho
              // reduzca la letra lo que haga falta para entrar sin
              // cortarse (nunca se sale del cuadro).
              // 29-dic, José (voz, instrucción textual, revertido 30-dic
              // arriba): se había probado "ajuste de texto (word-wrap:
              // break-word)" en 2 líneas — José vio el resultado y pidió
              // volver a 1 línea como la hoja real.
              // José pidió primero que arrancara pegado a la izquierda,
              // luego aclaró (voz): "la idea es que tiene que estar
              // centrado" — se deja el `align` por defecto ("center"),
              // sin forzar nada acá.
              // 29-dic, José (voz, con foto): se probó forzar un tamaño
              // mínimo (5.6px, igual al resto de los nombres de la ficha)
              // aunque no entrara, dejando desbordar el cuadro — en la
              // pantalla angosta real de José esto se salía del marco de
              // la ficha y el nombre quedaba cortado a la mitad ("Nicol
              // O..."). José pidió la regla segura: "cuando el nombre
              // exceda el espacio, se ajuste la letra" — se achica sola,
              // nunca se sale del cuadro. Por eso ya no hay piso mínimo
              // acá: solo el ancho ampliado de `lideresValorCols` (hasta
              // el borde real de la imagen) como mejora segura.
            >
              {/* 29-dic, José (voz): en una sola línea ("lineal"), igual
                  que Pastores/Administradores de Campus. Primero se probó
                  dejándola sumarse a la "letra estándar" compartida, pero
                  José reportó que esto achicaba TODO el resto de la ficha
                  (Pastores se veía "muy pequeña"). Con `independiente` este
                  campo se achica solo lo que necesite, sin afectar el
                  tamaño del resto. */}
              {vacio(c?.cabecera?.lider_voluntariado)}
            </Campo>
            {/* 27-dic, José: "en horario tienes una línea de más" — esta
                LineaH se había agregado antes asumiendo que la imagen
                tenía esa línea "débil"; medido pixel por pixel contra
                ficha-plantilla-v4.png (la imagen correcta, reconstruida
                este mismo día desde el Drive real): esa franja está
                blanca, sin nada — no existe tal línea en la hoja real.
                Era un agregado de más, no un refuerzo. Se saca. */}

            {/* "Administración" y cualquier otra área sin catálogo fijo
                (areasLibres) NO tienen una fila confirmada en la hoja real
                "JUEVES 8pm" (no aparecen en el rango de filas 1-56 leído
                celda por celda) — queda pendiente ubicarlas contra la hoja
                real antes de dibujarlas encima de la imagen, para no
                inventar una posición. Sus datos siguen intactos (se
                comparten igual por WhatsApp, más abajo). */}

            {/* ── Los 6 bloques fijos con catálogo (Auditorio, Galería Central,
                Equipo Conexión, Sala de Bebés, AR Kids, AR Tweens) ── */}
            {bloquesCatalogo
              .filter((b) => b.bloque in BLOQUE_ROWS)
              .map((b) => (
                <BloqueOverlay
                  key={b.bloque}
                  bloqueNombre={b.bloque as keyof typeof BLOQUE_ROWS}
                  encargado={b.encargado}
                  puestos={b.puestos}
                />
              ))}

            {/* ── Pie: Predicador / Siembra+Despedida / Producción / Stands ── */}
            {/* 28-dic, José: "configura la cuadrícula del pie con una estructura fija
                obligatoria, usando CSS Grid... para que todas las etiquetas estáticas
                se rendericen siempre". Las ETIQUETAS (Predicador, Producción, Stand
                APLC, etc.) ya son parte de la imagen de fondo — por eso YA se
                renderizan siempre, sin depender de ningún dato (ver nota en
                ficha-coords.ts, 18-dic: se abandonó a propósito reconstruir eso a
                mano porque "siempre queda algo corrido"). Lo que SÍ se cambia acá:
                cada VALOR del pie dejó de calcular su propio top/bottom por separado
                (lo que permitió que una fila quedara corrida sin que nada lo avisara)
                y pasa a ser una celda de una ÚNICA grilla CSS Grid compartida
                (PIE_GRID_ROWS/COLS en ficha-coords.ts) — todos los valores de una
                misma fila comparten el mismo índice de fila, así que ya no pueden
                desalinearse entre sí. */}
            <div
              style={{
                position: "absolute",
                top: `${pieGridBoxIzq().top}%`,
                left: `${pieGridBoxIzq().left}%`,
                width: `${pieGridBoxIzq().width}%`,
                height: `${pieGridBoxIzq().height}%`,
                display: "grid",
                gridTemplateColumns: PIE_GRID_COLS_IZQ.map((w) => `${w}fr`).join(" "),
                gridTemplateRows: PIE_GRID_ROWS.map((h) => `${h}fr`).join(" "),
                pointerEvents: "none",
              }}
            >
              <Campo gridArea={{ col: `${trackIzq(PIE.valorAnchoCols[0])} / ${trackIzq(PIE.valorAnchoCols[1])}`, row: `${PIE_GRID_ROW.predicador}` }} size={10}>
                {vacioPie(c?.predicador)}
              </Campo>
              <Campo gridArea={{ col: `${trackIzq(PIE.valorAnchoCols[0])} / ${trackIzq(PIE.valorAnchoCols[1])}`, row: `${PIE_GRID_ROW.siembra}` }} size={10}>
                {vacioPie(c?.siembra)} / {vacioPie(c?.despedida)}
              </Campo>
              <Campo gridArea={{ col: `${trackIzq(PIE.valorCols[0])} / ${trackIzq(PIE.valorCols[1])}`, row: `${PIE_GRID_ROW.productorGeneral}` }} size={10}>
                {vacioPie(c?.productorGeneral)}
              </Campo>
              <Campo gridArea={{ col: `${trackIzq(PIE.valorCols[0])} / ${trackIzq(PIE.valorCols[1])}`, row: `${PIE_GRID_ROW.encargadosTecnicos}` }} size={10}>
                {vacioPie(c?.encargadosTecnicos)}
              </Campo>
              <Campo gridArea={{ col: `${trackIzq(PIE.valorCols[0])} / ${trackIzq(PIE.valorCols[1])}`, row: `${PIE_GRID_ROW.productorResponsable}` }} size={10}>
                {vacioPie(c?.productorEncuentro)}
              </Campo>
            </div>
            <div
              style={{
                position: "absolute",
                top: `${pieGridBoxDer().top}%`,
                left: `${pieGridBoxDer().left}%`,
                width: `${pieGridBoxDer().width}%`,
                height: `${pieGridBoxDer().height}%`,
                display: "grid",
                gridTemplateColumns: PIE_GRID_COLS_DER.map((w) => `${w}fr`).join(" "),
                gridTemplateRows: PIE_GRID_ROWS.map((h) => `${h}fr`).join(" "),
                pointerEvents: "none",
              }}
            >
              {/* 28-dic, José (confirmado recortando el PNG de fondo pixel a
                  pixel): a diferencia de "Predicador"/"Producción"/"Stand
                  APLC" (que SÍ están en la imagen), estas etiquetas del
                  bloque derecho NUNCA estuvieron en el PNG — "Stand Oración",
                  "Vol. 1"/"Vol. 2"/"Vol. 3"/"Vol. 4", "Stand AR Merch",
                  "Case de siembra" y "Punto de siembra" simplemente no
                  existen ahí (recuadros en blanco). Por eso no se veían
                  nunca, con o sin dato asignado. Van como texto fijo (nunca
                  cambian, no dependen de ningún campo de la base) en la
                  misma PIE_GRID, igual que los valores. */}
              <Campo gridArea={{ col: `${trackDer(PIE.standOracionHeaderCols[0])} / ${trackDer(PIE.standOracionHeaderCols[1])}`, row: `${PIE_GRID_ROW.predicador}` }} size={10}>
                Stand Oración
              </Campo>
              <Campo gridArea={{ col: `${trackDer(PIE.vol1LabelCol)} / ${trackDer(PIE.vol1LabelCol + 1)}`, row: `${PIE_GRID_ROW.siembra}` }} size={10}>
                Vol. 1
              </Campo>
              <Campo gridArea={{ col: `${trackDer(PIE.vol2LabelCols[0])} / ${trackDer(PIE.vol2LabelCols[1])}`, row: `${PIE_GRID_ROW.siembra}` }} size={10}>
                Vol. 2
              </Campo>
              <Campo gridArea={{ col: `${trackDer(PIE.merchLabelCols[0])} / ${trackDer(PIE.merchLabelCols[1])}`, row: `${PIE_GRID_ROW.produccionHeader}` }} size={10} align="left">
                Stand AR Merch
              </Campo>
              <Campo gridArea={{ col: `${trackDer(PIE.merchLabelCols[0])} / ${trackDer(PIE.merchLabelCols[1])}`, row: `${PIE_GRID_ROW.productorGeneral}` }} size={10} align="left">
                Case de siembra
              </Campo>
              <Campo gridArea={{ col: `${trackDer(PIE.merchLabelCols[0])} / ${trackDer(PIE.merchLabelCols[1])}`, row: `${PIE_GRID_ROW.encargadosTecnicos}` }} size={10} align="left">
                Case de siembra
              </Campo>
              <Campo gridArea={{ col: `${trackDer(PIE.merchLabelCols[0])} / ${trackDer(PIE.merchLabelCols[1])}`, row: `${PIE_GRID_ROW.productorResponsable}` }} size={10} align="left">
                Punto de siembra
              </Campo>
              <Campo gridArea={{ col: `${trackDer(PIE.merchLabelCols[0])} / ${trackDer(PIE.merchLabelCols[1])}`, row: `${PIE_GRID_ROW.vol4}` }} size={10} align="left">
                Punto de siembra
              </Campo>
              <Campo gridArea={{ col: `${trackDer(PIE.aplcLabelCols[0])} / ${trackDer(PIE.aplcLabelCols[1])}`, row: `${PIE_GRID_ROW.productorGeneral}` }} size={10}>
                Vol. 1
              </Campo>
              <Campo gridArea={{ col: `${trackDer(PIE.aplcLabelCols[0])} / ${trackDer(PIE.aplcLabelCols[1])}`, row: `${PIE_GRID_ROW.encargadosTecnicos}` }} size={10}>
                Vol. 2
              </Campo>
              <Campo gridArea={{ col: `${trackDer(PIE.aplcLabelCols[0])} / ${trackDer(PIE.aplcLabelCols[1])}`, row: `${PIE_GRID_ROW.productorResponsable}` }} size={10}>
                Vol. 3
              </Campo>
              <Campo gridArea={{ col: `${trackDer(PIE.aplcLabelCols[0])} / ${trackDer(PIE.aplcLabelCols[1])}`, row: `${PIE_GRID_ROW.vol4}` }} size={10}>
                Vol. 4
              </Campo>

              {/* ── Stand Oración ── */}
              {(bloquesCatalogo.find((b) => b.bloque === "Stand Oración")?.puestos ?? []).map((p, i) => (
                <Campo
                  key={p.puesto}
                  gridArea={{
                    col: i === 0
                      ? `${trackDer(PIE.vol1ValorCols[0])} / ${trackDer(PIE.vol1ValorCols[1])}`
                      : `${trackDer(PIE.vol2ValorCols[0])} / ${trackDer(PIE.vol2ValorCols[1])}`,
                    row: `${PIE_GRID_ROW.siembra}`,
                  }}
                  size={10}
                >
                  {p.nombres[0] || ""}
                </Campo>
              ))}

              {/* ── Stand AR Merch ── */}
              <Campo gridArea={{ col: `${trackDer(PIE.merchValorCols[0])} / ${trackDer(PIE.merchValorCols[1])}`, row: `${PIE_GRID_ROW.produccionHeader}` }} size={10}>
                {vacioPie(c?.cabecera?.stand_merch)}
              </Campo>

              {/* ── Stand APLC (Case/Punto de siembra reutilizan la columna de Stand AR Merch, fila por fila) ── */}
              <Campo gridArea={{ col: `${trackDer(PIE.merchValorCols[0])} / ${trackDer(PIE.merchValorCols[1])}`, row: `${PIE_GRID_ROW.productorGeneral}` }} size={10}>
                {vacioPie(c?.cabecera?.case_siembra_vol1)}
              </Campo>
              <Campo gridArea={{ col: `${trackDer(PIE.merchValorCols[0])} / ${trackDer(PIE.merchValorCols[1])}`, row: `${PIE_GRID_ROW.encargadosTecnicos}` }} size={10}>
                {vacioPie(c?.cabecera?.case_siembra_vol2)}
              </Campo>
              <Campo gridArea={{ col: `${trackDer(PIE.merchValorCols[0])} / ${trackDer(PIE.merchValorCols[1])}`, row: `${PIE_GRID_ROW.productorResponsable}` }} size={10}>
                {vacioPie(c?.cabecera?.punto_siembra_vol1)}
              </Campo>
              <Campo gridArea={{ col: `${trackDer(PIE.merchValorCols[0])} / ${trackDer(PIE.merchValorCols[1])}`, row: `${PIE_GRID_ROW.vol4}` }} size={10}>
                {vacioPie(c?.cabecera?.punto_siembra_vol2)}
              </Campo>
              <Campo gridArea={{ col: `${trackDer(PIE.aplcValorCols[0])} / ${trackDer(PIE.aplcValorCols[1])}`, row: `${PIE_GRID_ROW.productorGeneral}` }} size={10}>
                {vacioPie(c?.cabecera?.aplc_vol1_nombre)}
              </Campo>
              <Campo gridArea={{ col: `${trackDer(PIE.aplcValorCols[0])} / ${trackDer(PIE.aplcValorCols[1])}`, row: `${PIE_GRID_ROW.encargadosTecnicos}` }} size={10}>
                {vacioPie(c?.cabecera?.aplc_vol2_nombre)}
              </Campo>
              <Campo gridArea={{ col: `${trackDer(PIE.aplcValorCols[0])} / ${trackDer(PIE.aplcValorCols[1])}`, row: `${PIE_GRID_ROW.productorResponsable}` }} size={10}>
                {vacioPie(c?.cabecera?.aplc_vol3_nombre)}
              </Campo>
              <Campo gridArea={{ col: `${trackDer(PIE.aplcValorCols[0])} / ${trackDer(PIE.aplcValorCols[1])}`, row: `${PIE_GRID_ROW.vol4}` }} size={10}>
                {vacioPie(c?.cabecera?.aplc_vol4_nombre)}
              </Campo>
            </div>
            </RegistroFactorCtx.Provider>
            </LineasDomCtx.Provider>
            </RemedirCtx.Provider>
            </EscalaCtx.Provider>
          </div>

          <div style={{ fontSize: 10, color: "#aaa", textAlign: "center", padding: "8px 0" }}>
            Generado desde la app · {new Date().toLocaleDateString("es-CL")}
          </div>

          <div style={{ display: "flex", gap: 10, flexWrap: "wrap", marginTop: 14 }}>
            <button
              type="button"
              className="boton-secundario"
              style={{ width: "auto", padding: "0 14px", borderColor: "#25D366", color: "#1a9e4f" }}
              onClick={compartirWhatsApp}
            >
              Compartir por WhatsApp (texto)
            </button>
            <button
              type="button"
              className="boton-secundario"
              style={{ width: "auto", padding: "0 14px" }}
              onClick={compartirImagenFicha}
              disabled={generandoImagenFicha}
            >
              {generandoImagenFicha ? "Generando…" : "Compartir imagen"}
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
            {puedePublicarFicha && (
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
            )}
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
