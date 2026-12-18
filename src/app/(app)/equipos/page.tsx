"use client";

import { useEffect, useState, useCallback, useMemo, useRef, type CSSProperties } from "react";
import Link from "next/link";
import { AREAS, TALLAS, proximaFecha } from "@/lib/sesiones";
import { useCampus } from "@/lib/campus-context";
import { VolverAdministracion } from "@/lib/volver-admin";
import { AREAS_DISPONIBILIDAD, ENCUENTRO_DE_SERVICIO, SERVICIO_DE_ENCUENTRO } from "@/lib/disponibilidad";
import { FONDO_AREAS, esFin, esResponsable, esPastorC, esAppAdmin, fondosMios } from "@/lib/visibilidad-modulos";
import { bloquesDeArea, AREAS_CON_PUESTOS_FIJOS, type BloqueFicha } from "@/lib/ficha-puestos";

/** 15-dic, José (voz): en Técnica y Worship la app NO arma ficha por
 * puestos — ahí el líder arma su ficha por fuera (es "otra ficha distinta").
 * La app solo le muestra, por encuentro (Jueves/Domingo AM/Domingo PM),
 * quién se postuló en la encuesta de disponibilidad, como listado simple de
 * consulta. */
const AREAS_SOLO_LISTADO = new Set(["Técnica", "Worship"]);

/** Merch es un equipo más (roster, cumpleaños, ficha de servicio y
 * asistencia), igual que Kids/Técnica/etc. (José, 2-dic: "integrar Merch
 * cumpliendo todas las normas ya establecidas al igual que los demás
 * equipos"). El catálogo/inventario de PRODUCTOS sigue aparte en
 * /merch/gestionar (José, 29-nov: mezclar catálogo con gestión de equipo
 * confundía) — eso no cambia, son dos cosas distintas: el equipo de
 * personas que vende Merch, y los productos que vende. */
const AREAS_EQUIPO = AREAS;
import VistaMiembro, { AporteEquipo } from "./vista-miembro";

type Integrante = {
  id: number;
  campus: string;
  area: string;
  nombre: string;
  telefono: string | null;
  correo: string | null;
  estado: string;
  nacimiento: string | null;
  anos_iglesia: number | null;
  anos_servicio: number | null;
  rol_servicio: string | null;
  profesion: string | null;
  talla_polera: string | null;
  talla_poleron: string | null;
  foto_url: string | null;
  /** Equipos además del principal (Camino 2) — alguien que sirve en más de
   * un equipo y responde la encuesta de disponibilidad por cada uno. */
  equipos_extra: string[];
  /** true cuando esta área NO es su equipo principal — está acá porque un
   * líder lo vinculó desde "Agregar integrante" (equipo-extra) o desde la
   * edición de otro integrante. Su área principal sigue siendo otra. */
  es_extra?: boolean;
};

/** Solicitud de polera/polerón para un integrante — cualquier líder la
 * arma desde su equipo, el líder de Merch (o Admin app) la resuelve —
 * un Pastor la ve (mismo acceso que Jennifer) pero no puede resolverla. */

/** Días que faltan para el próximo cumpleaños (0 = hoy), igual criterio
 * que /api/cumpleanos pero acotado a la lista ya cargada de esta área. */
function diasHastaCumple(nacimiento: string): number | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(nacimiento);
  if (!m) return null;
  const [, , mesStr, diaStr] = m;
  const hoy = new Date();
  const base = Date.UTC(hoy.getFullYear(), hoy.getMonth(), hoy.getDate());
  let d = Date.UTC(hoy.getFullYear(), +mesStr - 1, +diaStr);
  if (d < base) d = Date.UTC(hoy.getFullYear() + 1, +mesStr - 1, +diaStr);
  return Math.round((d - base) / 86_400_000);
}

function iniciales(nombre: string): string {
  return nombre.split(/\s+/).slice(0, 2).map((p) => p[0]?.toUpperCase() ?? "").join("");
}

/** Reduce la foto de perfil de un integrante a un cuadrado chico y la
 * comprime a JPEG hasta entrar en el tope de 45000 caracteres que acepta
 * /api/integrantes/[id]/foto — mismo patrón que vista-miembro.tsx y
 * "Mi perfil". */
async function fotoPerfilADataUrl(file: File): Promise<string> {
  const bitmap = await createImageBitmap(file);
  const lado = 320;
  const canvas = document.createElement("canvas");
  canvas.width = lado;
  canvas.height = lado;
  const ctx = canvas.getContext("2d")!;
  const escala = Math.max(lado / bitmap.width, lado / bitmap.height);
  const w = bitmap.width * escala;
  const h = bitmap.height * escala;
  ctx.drawImage(bitmap, (lado - w) / 2, (lado - h) / 2, w, h);
  for (const calidad of [0.8, 0.6, 0.4, 0.25]) {
    const url = canvas.toDataURL("image/jpeg", calidad);
    if (url.length <= 45_000) return url;
  }
  throw new Error("La foto es muy pesada. Prueba con otra.");
}

function AvatarIntegrante({ nombre, foto, size = 40 }: { nombre: string; foto: string | null; size?: number }) {
  return foto ? (
    <img src={foto} alt="" style={{ width: size, height: size, borderRadius: "50%", objectFit: "cover", flexShrink: 0 }} />
  ) : (
    <div
      style={{
        width: size, height: size, borderRadius: "50%", flexShrink: 0,
        background: "var(--gold-grad)", color: "var(--accent-ink)",
        display: "flex", alignItems: "center", justifyContent: "center",
        fontWeight: 700, fontSize: size * 0.38,
      }}
    >
      {iniciales(nombre)}
    </div>
  );
}

/** Convierte el archivo elegido (foto del comprobante de pago) a un jpeg
 * en base64, redimensionado para quedar bien debajo del límite de 8MB de
 * subirFotoJpeg() — mismo formato que espera /api/merch/solicitudes. */
function archivoAJpegDataUrl(file: File, maxDim = 1600, calidad = 0.82): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("No se pudo leer el archivo."));
    reader.onload = () => {
      const img = new window.Image();
      img.onerror = () => reject(new Error("No se pudo leer la imagen."));
      img.onload = () => {
        let { width, height } = img;
        if (width > maxDim || height > maxDim) {
          const ratio = Math.min(maxDim / width, maxDim / height);
          width = Math.round(width * ratio);
          height = Math.round(height * ratio);
        }
        const canvas = document.createElement("canvas");
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext("2d");
        if (!ctx) { reject(new Error("No se pudo procesar la imagen.")); return; }
        ctx.drawImage(img, 0, 0, width, height);
        resolve(canvas.toDataURL("image/jpeg", calidad));
      };
      img.src = reader.result as string;
    };
    reader.readAsDataURL(file);
  });
}

// 17-dic, José (foto real "Así se tiene que ver"): si entran más personas
// que espacios tiene el puesto, se repite el puesto en otra fila (una
// persona por fila) — igual que /equipos/ficha.
function pares<T>(arr: T[], n: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < arr.length || out.length === 0; i += n) out.push(arr.slice(i, i + n));
  return out;
}

function promedio(valores: (number | null)[]): number | null {
  const nums = valores.filter((v): v is number => v != null);
  if (!nums.length) return null;
  return Math.round((nums.reduce((a, b) => a + b, 0) / nums.length) * 10) / 10;
}

type SolicitudBaja = { id: number; integrante_id: number | null; estado: string };

/** Fila de "Asignación de actividades" — un encargo puntual (no el
 * rol_servicio fijo de integrantes) con fecha límite; se avisa por correo
 * a quien se le asignó, tenga o no cuenta en la app. */
type Actividad = {
  id: number;
  campus: string;
  area: string;
  actividad: string;
  asignado_nombre: string;
  asignado_correo: string;
  fecha_limite: string;
  estado: string;
  creado_por_nombre: string;
  creado_en: string;
  hecha_en: string | null;
};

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

/** Cabecera real de la ficha (Fecha/Horario/Pastores/Administradores/
 * Líderes de Voluntarios) — mismos datos que ya usa la ficha completa en
 * /equipos/ficha, acá para que la vista previa por área se vea IGUAL que
 * el Excel real y no un diseño aparte inventado por la app (José, 15-dic:
 * "ya hay partes en la ficha que ya deberían estar definidas"). */
type CabeceraFicha = {
  horario: string;
  pastoresCampus: string[];
  administradoresCampus: string[];
  cabecera: { lider_voluntariado: string | null } | null;
};

type PersonaDisponible = { id: number; nombre: string };
type ResumenEncuentro = { clave: string; fecha: string; etiqueta: string; disponibles: PersonaDisponible[] };
type ResumenDisponibilidad = {
  semana: string;
  porEncuentro: ResumenEncuentro[];
  sinDisponibilidad: PersonaDisponible[];
  totalRespondieron: number;
};

/** Equivalente a FICHA_HOJAS/FICHA_AREAS de Code.gs: antes se sincronizaba
 * sola desde una hoja de cálculo externa (Ficha) cada hora; acá el líder la
 * carga a mano desde "Mi equipo" (api_fichaActualizar → /api/fichas-servicio). */
const SERVICIOS = ["Jueves 8pm", "Domingo 11am", "Domingo 6pm"] as const;
function hoyISO() {
  return new Date().toISOString().slice(0, 10);
}

/** Módulo Equipos (= "Mi equipo"/integrantes) — equivalente a api_ecoEquipo*
 * de la app vieja, contra /api/integrantes(/[id]), ya existentes. */
export default function EquiposPage() {
  const { campusActivo: campus, puedeElegir, elegirCampus } = useCampus();
  const [area, setArea] = useState<(typeof AREAS)[number]>(AREAS[0]);
  const [lista, setLista] = useState<Integrante[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [mostrarForm, setMostrarForm] = useState(false);
  const [guardando, setGuardando] = useState(false);
  const [nombreNuevo, setNombreNuevo] = useState("");
  const [resultadosBusqueda, setResultadosBusqueda] = useState<{ id: number; nombre: string; area: string }[]>([]);
  const [buscandoPersona, setBuscandoPersona] = useState(false);
  const [vinculando, setVinculando] = useState(false);
  const [editando, setEditando] = useState<Integrante | null>(null);
  const [guardandoEdit, setGuardandoEdit] = useState(false);
  const [subiendoFoto, setSubiendoFoto] = useState<number | null>(null);
  const [errorFoto, setErrorFoto] = useState<string | null>(null);
  const [bajasPendientes, setBajasPendientes] = useState<Set<number>>(new Set());
  const [pidiendoBaja, setPidiendoBaja] = useState<number | null>(null);
  const [enviandoBaja, setEnviandoBaja] = useState(false);

  const [servicio, setServicio] = useState<(typeof SERVICIOS)[number]>(SERVICIOS[0]);
  const [fechaFicha, setFechaFicha] = useState(() => proximaFecha(ENCUENTRO_DE_SERVICIO[SERVICIOS[0]]));
  const [fechaTocada, setFechaTocada] = useState(false);
  const [ficha, setFicha] = useState<Ficha[] | null>(null);
  const [cabeceraFicha, setCabeceraFicha] = useState<CabeceraFicha | null>(null);
  const [mostrarFormFicha, setMostrarFormFicha] = useState(false);
  const [guardandoFicha, setGuardandoFicha] = useState(false);

  const [resumen, setResumen] = useState<ResumenDisponibilidad | null>(null);
  const [revelado, setRevelado] = useState<string | null>(null);
  const [nombrePuesto, setNombrePuesto] = useState("");
  const [nombreLibre, setNombreLibre] = useState(false);
  const [selectorAbierto, setSelectorAbierto] = useState(false);
  const [otroEquipoAbierto, setOtroEquipoAbierto] = useState(false);
  const [otroEquipoArea, setOtroEquipoArea] = useState<(typeof AREAS)[number]>(AREAS[0]);
  const [otroEquipoLista, setOtroEquipoLista] = useState<PersonaDisponible[] | null>(null);
  const [cargandoOtroEquipo, setCargandoOtroEquipo] = useState(false);

  const [mostrarVistaPrevia, setMostrarVistaPrevia] = useState(false);
  const [generandoImagen, setGenerandoImagen] = useState(false);
  const vistaPreviaRef = useRef<HTMLDivElement>(null);
  // 18-dic: misma razón que en /equipos/ficha — la vista previa se dibuja
  // siempre a su ancho real (460px) y antes había que scrollear horizontal
  // para verla completa; con `zoom` se encoge para que quepa entera en
  // pantalla sin scroll ni cortes.
  const envolturaPreviaRef = useRef<HTMLDivElement>(null);
  const [escalaPrevia, setEscalaPrevia] = useState(1);
  useEffect(() => {
    function recalcular() {
      const ancho = envolturaPreviaRef.current?.offsetWidth ?? 460;
      setEscalaPrevia(Math.min(1, ancho / 460));
    }
    recalcular();
    window.addEventListener("resize", recalcular);
    return () => window.removeEventListener("resize", recalcular);
  }, []);

  // Solicitud de polera/polerón: cualquier líder la arma para un integrante
  // de su propio equipo — resolverla (Aprobar/Rechazar/Entregar) vive en
  // Merch (/merch/gestionar), no acá.
  const [pidiendoMerch, setPidiendoMerch] = useState<number | null>(null);
  const [enviandoMerch, setEnviandoMerch] = useState(false);
  const [errorMerch, setErrorMerch] = useState<string | null>(null);

  // Pestaña "Reportes de equipo": agrupa, según el área que se está
  // viendo, los informes que le corresponden a ese líder — Fondo (solo
  // áreas con fondo propio), Asistencia (cualquier área) e Inventario/
  // ventas de Merch (solo área Merch, ya renderizado más abajo en esta
  // misma página — acá solo se enlaza con un ancla).
  const [mostrarReportes, setMostrarReportes] = useState(false);

  // Pestaña "Asignación de actividades": el líder (o Admin/Pastor/Ministro)
  // le encarga algo puntual a alguien del equipo, con fecha límite — RLS
  // (actividades_equipo_*) ya limita a un Líder a sus propias áreas.
  const [mostrarActividades, setMostrarActividades] = useState(false);
  const [actividades, setActividades] = useState<Actividad[] | null>(null);
  const [errorActividad, setErrorActividad] = useState<string | null>(null);
  const [mostrarFormActividad, setMostrarFormActividad] = useState(false);
  const [textoActividad, setTextoActividad] = useState("");
  const [fechaLimiteActividad, setFechaLimiteActividad] = useState(hoyISO());
  const [asignadoId, setAsignadoId] = useState<string>("");
  const [asignadoNombreLibre, setAsignadoNombreLibre] = useState("");
  const [asignadoCorreoLibre, setAsignadoCorreoLibre] = useState("");
  const [guardandoActividad, setGuardandoActividad] = useState(false);
  const [marcandoActividad, setMarcandoActividad] = useState<number | null>(null);
  // Un Líder solo puede asignar actividades a su propio equipo (sin
  // "Otra persona" libre); Administrador, Pastor de campus/Pastor/Pastor
  // principal y Ministro sí pueden a cualquiera — esto solo oculta la
  // opción en pantalla, la regla real vive en /api/actividades (esFin()).
  const [esFinanzas, setEsFinanzas] = useState(false);
  // Quien sirve/forma parte de un equipo pero no lo lidera (ni es
  // Finanzas/Pastor/Ministro/Administrador) ve una versión de solo
  // lectura de "Mi equipo" (ver VistaMiembro), en vez de toda la gestión
  // de abajo — null mientras no se sabe todavía quién es.
  const [areasDeMiembro, setAreasDeMiembro] = useState<string[] | null>(null);
  // Áreas cuyo fondo puede ver esta persona: Pastor de campus/Pastor/Pastor
  // principal ven todas (fondosMios ya las devuelve completas); un
  // Administrador/Ministro que no lidera ningún equipo no ve ninguna — así
  // el link "Fondo de equipo" de Reportes no aparece para quien solo está
  // revisando un área que no es la suya.
  const [misFondoAreas, setMisFondoAreas] = useState<string[]>([]);
  // Áreas que esta persona lidera (perfil.areas de un Líder) — decide qué
  // puede GESTIONAR dentro de la página grande (ver puedeGestionarAreaActual
  // más abajo): un Administrador o Ministro que lidera "Kids" solo gestiona
  // Kids, no cualquier otra que mire con el selector de Área.
  const [misAreasLider, setMisAreasLider] = useState<string[]>([]);
  // Para mostrar "+ Aportar al fondo" en la vista de solo lectura: alguien
  // que lidera OTRA área pero también SIRVE en esta (sin liderarla) — ver
  // AporteEquipo en vista-miembro.tsx.
  const [misAreasSirve, setMisAreasSirve] = useState<string[]>([]);
  // Pastor/Pastor de campus/Pastor principal y Admin app administran TODO
  // por diseño (no "lideran" un área puntual) — ven y gestionan cualquiera.
  const [altoResponsable, setAltoResponsable] = useState(false);
  const areaInicialFijada = useRef(false);

  useEffect(() => {
    fetch("/api/perfil").then((r) => r.json()).then((json) => {
      if (!json.ok) return;
      setEsFinanzas(esFin(json.data));
      setMisFondoAreas(fondosMios(json.data));
      const esAltoResp = esPastorC(json.data) || esAppAdmin(json.data);
      setAltoResponsable(esAltoResp);
      // Dentro de un área puede haber varios "Líder", pero solo el "Líder
      // responsable" administra ese equipo (fondos, estadísticas, editar
      // integrantes) — José, 27-nov: un co-líder que no es el responsable
      // tiene la misma visibilidad que cualquiera que sirve ahí, nunca la
      // de gestión completa, aunque su perfil tenga esa área en "areas".
      const esResp = esResponsable(json.data);
      setMisAreasLider(esResp ? (json.data.areas ?? []) : []);
      setMisAreasSirve(json.data.sirve ?? []);
      // Quien no es responsable de ningún equipo y no administra todo
      // (Ministro o Administrador "de a pie", un co-líder sin
      // responsabilidad, o un Voluntario que solo sirve/forma parte de un
      // equipo) ve la versión de solo lectura de "Mi equipo".
      if (!esResp && !esAltoResp) {
        setAreasDeMiembro([...new Set([...(json.data.areas ?? []), ...(json.data.sirve ?? [])])]);
      } else {
        setAreasDeMiembro([]);
      }
      // Área inicial: la propia (si lidera alguna) en vez de la primera de
      // la lista fija — un ?area=X en la URL también puede forzarla.
      if (!areaInicialFijada.current) {
        areaInicialFijada.current = true;
        const deLaUrl = new URLSearchParams(window.location.search).get("area");
        const propia = (json.data.areas as string[] | undefined)?.[0];
        const elegida = (AREAS_EQUIPO as readonly string[]).includes(deLaUrl ?? "") ? deLaUrl : propia;
        if (elegida) setArea(elegida as (typeof AREAS)[number]);
      }
    });
  }, []);

  // Puede gestionar (agregar/editar integrantes, resolver bajas, cargar
  // Merch, etc.) el área que tiene seleccionada ahora mismo: Pastor/Admin
  // app en cualquiera, cualquier otro Líder/Administrador/Ministro solo en
  // la o las que lidera — fuera de esas, ve la misma vista de solo lectura
  // que un integrante sin liderazgo (VistaMiembro), nunca gestiona "de
  // paso" un equipo que no es su responsabilidad.
  const puedeGestionarAreaActual = altoResponsable || misAreasLider.includes(area);

  const cargar = useCallback(async (c: string, a: string) => {
    const [res, resBajas] = await Promise.all([
      fetch(`/api/integrantes?campus=${encodeURIComponent(c)}&area=${encodeURIComponent(a)}`),
      fetch(`/api/integrantes/solicitudes-baja?campus=${encodeURIComponent(c)}&area=${encodeURIComponent(a)}`),
    ]);
    const json = await res.json();
    if (!json.ok) { setError(json.error); return; }
    setLista(json.data);
    setError(null);
    const jsonBajas = await resBajas.json();
    if (jsonBajas.ok) {
      setBajasPendientes(new Set(
        (jsonBajas.data as SolicitudBaja[])
          .filter((s) => s.estado === "Pendiente" && s.integrante_id != null)
          .map((s) => s.integrante_id as number)
      ));
    }
  }, []);

  const cargarFicha = useCallback(async (a: string, serv: string, f: string) => {
    const res = await fetch(
      `/api/fichas-servicio?servicio=${encodeURIComponent(serv)}&tipo=${encodeURIComponent(a)}&fecha=${encodeURIComponent(f)}`,
      { cache: "no-store" }
    );
    const json = await res.json();
    if (!json.ok) return;
    setFicha(json.data.filter((x: Ficha) => x.area === a));
  }, []);

  // Fecha/Horario/Pastores/Administradores de Campus/Líderes de Voluntarios
  // — igual dato que ya usa la ficha completa, para que la vista previa por
  // área no se invente un encabezado aparte.
  const cargarCabeceraFicha = useCallback(async (serv: string, f: string, c: string) => {
    const res = await fetch(
      `/api/ficha-cabecera?servicio=${encodeURIComponent(serv)}&fecha=${encodeURIComponent(f)}&campus=${encodeURIComponent(c)}`,
      { cache: "no-store" }
    );
    const json = await res.json();
    if (!json.ok) { setCabeceraFicha(null); return; }
    setCabeceraFicha(json.data);
  }, []);

  // 17-dic, José (voz): "no veo cómo seleccionar quién van a liderar en la
  // ficha... hay días donde yo asigno a otras personas que lideren el
  // equipo" — antes el único lugar para tocar "Líderes de Voluntarios" era
  // un botón escondido en /equipos/ficha. Ahora se puede asignar acá mismo,
  // junto a la ficha que ya se está armando.
  const [editandoLider, setEditandoLider] = useState(false);
  const [liderForm, setLiderForm] = useState("");
  const [guardandoLider, setGuardandoLider] = useState(false);
  async function guardarLiderVoluntariado() {
    setGuardandoLider(true);
    setError(null);
    try {
      const res = await fetch("/api/ficha-cabecera", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ servicio, fecha: fechaFicha, lider_voluntariado: liderForm }),
      });
      const json = await res.json();
      if (!json.ok) { setError(json.error); return; }
      setEditandoLider(false);
      await cargarCabeceraFicha(servicio, fechaFicha, campus);
    } finally {
      setGuardandoLider(false);
    }
  }

  /** Quién respondió la encuesta de disponibilidad de esta semana para este
   * equipo — solo existe para los 6 equipos con encuesta (AREAS_DISPONIBILIDAD);
   * Stand de Oración y Administración no la tienen, así que el resumen queda
   * vacío ahí y la ficha vuelve a aceptar nombre libre. */
  const cargarResumen = useCallback(async (c: string, a: string) => {
    if (!AREAS_DISPONIBILIDAD.includes(a as (typeof AREAS_DISPONIBILIDAD)[number])) {
      setResumen(null);
      return;
    }
    const res = await fetch(`/api/disponibilidad/resumen?campus=${encodeURIComponent(c)}&area=${encodeURIComponent(a)}`);
    const json = await res.json();
    if (!json.ok) { setResumen(null); return; }
    setResumen(json.data);
  }, []);

  useEffect(() => {
    cargar(campus, area);
    cargarResumen(campus, area);
  }, [campus, area, cargar, cargarResumen]);

  const cargarActividades = useCallback(async (c: string, a: string) => {
    const res = await fetch(`/api/actividades?campus=${encodeURIComponent(c)}&area=${encodeURIComponent(a)}`);
    const json = await res.json();
    if (!json.ok) { setErrorActividad(json.error); return; }
    setActividades(json.data);
    setErrorActividad(null);
  }, []);

  useEffect(() => {
    if (mostrarActividades) cargarActividades(campus, area);
  }, [mostrarActividades, campus, area, cargarActividades]);

  async function crearActividad() {
    if (!textoActividad.trim()) { setErrorActividad("Cuéntanos qué hay que hacer."); return; }
    const elegido = activos.find((i) => String(i.id) === asignadoId);
    const nombre = elegido ? elegido.nombre : asignadoNombreLibre.trim();
    const correo = (elegido?.correo || asignadoCorreoLibre).trim();
    if (!nombre) { setErrorActividad("Falta a quién se le asigna."); return; }
    if (!correo) { setErrorActividad("Falta el correo de quien la hace, para avisarle."); return; }
    setGuardandoActividad(true);
    try {
      const res = await fetch("/api/actividades", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          campus,
          area,
          actividad: textoActividad.trim(),
          asignado_nombre: nombre,
          asignado_correo: correo,
          fecha_limite: fechaLimiteActividad,
        }),
      });
      const json = await res.json();
      if (!json.ok) { setErrorActividad(json.error); return; }
      setTextoActividad("");
      setAsignadoId("");
      setAsignadoNombreLibre("");
      setAsignadoCorreoLibre("");
      setFechaLimiteActividad(hoyISO());
      setMostrarFormActividad(false);
      setErrorActividad(null);
      await cargarActividades(campus, area);
    } catch {
      setErrorActividad("No se pudo guardar — revisa tu conexión e intenta de nuevo.");
    } finally {
      setGuardandoActividad(false);
    }
  }

  async function marcarActividad(id: number, estado: "Pendiente" | "Hecha") {
    setMarcandoActividad(id);
    const res = await fetch(`/api/actividades/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ estado }),
    });
    const json = await res.json();
    setMarcandoActividad(null);
    if (!json.ok) { setErrorActividad(json.error); return; }
    await cargarActividades(campus, area);
  }

  async function pedirMerch(i: Integrante, fd: FormData) {
    setEnviandoMerch(true);
    setErrorMerch(null);
    try {
      let comprobante: string | undefined;
      const archivo = fd.get("comprobante") as File | null;
      if (archivo && archivo.size > 0) comprobante = await archivoAJpegDataUrl(archivo);

      const res = await fetch("/api/merch/solicitudes", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          campus,
          area,
          integrante_id: i.id,
          tipo: fd.get("tipo"),
          talla: fd.get("talla"),
          cantidad: Number(fd.get("cantidad") || 1),
          metodo_pago: fd.get("metodo_pago"),
          comprobante,
        }),
      });
      const json = await res.json();
      if (!json.ok) { setErrorMerch(json.error); return; }
      setPidiendoMerch(null);
    } catch (e) {
      setErrorMerch(e instanceof Error ? e.message : "No se pudo enviar la solicitud.");
    } finally {
      setEnviandoMerch(false);
    }
  }

  useEffect(() => {
    cargarFicha(area, servicio, fechaFicha);
    cargarCabeceraFicha(servicio, fechaFicha, campus);
  }, [area, servicio, fechaFicha, campus, cargarFicha, cargarCabeceraFicha]);

  // Al cambiar de servicio, la fecha salta a la próxima ocurrencia real de
  // ese día (jueves/domingo que viene) en vez de quedarse en una fecha vieja
  // — así la ficha "empieza vacía" automáticamente cada semana, porque
  // fichas_servicio se guarda por fecha real y una fecha nueva no trae nada.
  // Si el líder toca la fecha a mano, respeta su elección.
  useEffect(() => {
    if (fechaTocada) return;
    setFechaFicha(proximaFecha(ENCUENTRO_DE_SERVICIO[servicio]));
  }, [servicio, fechaTocada]);

  // Encuentro de disponibilidad que corresponde al servicio elegido, y
  // quiénes están disponibles ahí, sin contar a quien ya quedó asignado a
  // algún puesto de esta misma ficha (para no repetir a la misma persona).
  const yaAsignados = useMemo(
    () => new Set((ficha ?? []).map((f) => f.nombre?.trim()).filter((n): n is string => Boolean(n))),
    [ficha]
  );
  const disponiblesServicio = useMemo(() => {
    const clave = ENCUENTRO_DE_SERVICIO[servicio];
    const lista = resumen?.porEncuentro.find((e) => e.clave === clave)?.disponibles ?? [];
    return lista.filter((p) => !yaAsignados.has(p.nombre.trim()));
  }, [resumen, servicio, yaAsignados]);
  const idsDisponiblesServicio = useMemo(
    () => new Set(disponiblesServicio.map((p) => p.id)),
    [disponiblesServicio]
  );

  /** Todo el equipo del área (no solo quienes respondieron la encuesta), con
   * los disponibles para este servicio primero — así el líder puede asignar
   * a alguien aunque no haya respondido, tal como lo pidió. */
  const equipoOrdenado = useMemo(() => {
    const activos = (lista ?? []).filter(
      (i) => i.estado !== "Baja" && !yaAsignados.has(i.nombre.trim())
    );
    return [...activos].sort((a, b) => {
      const da = idsDisponiblesServicio.has(a.id) ? 0 : 1;
      const db = idsDisponiblesServicio.has(b.id) ? 0 : 1;
      if (da !== db) return da - db;
      return a.nombre.localeCompare(b.nombre, "es");
    });
  }, [lista, idsDisponiblesServicio, yaAsignados]);

  useEffect(() => {
    if (!otroEquipoAbierto) return;
    setCargandoOtroEquipo(true);
    fetch(`/api/integrantes/roster-equipo?campus=${encodeURIComponent(campus)}&area=${encodeURIComponent(otroEquipoArea)}`)
      .then((r) => r.json())
      .then((j) => setOtroEquipoLista(j.ok ? j.data : []))
      .catch(() => setOtroEquipoLista([]))
      .finally(() => setCargandoOtroEquipo(false));
  }, [otroEquipoAbierto, otroEquipoArea, campus]);

  // Agrupa las filas de la ficha por puesto (igual que la ficha real, donde
  // "Acomodadores" aparece una sola vez con 1-3 nombres) para la vista
  // previa / imagen que se comparte por WhatsApp.
  const puestosAgrupados = useMemo(() => {
    const orden: string[] = [];
    const porPuesto = new Map<string, { encargado: string; nombres: string[] }>();
    for (const f of ficha ?? []) {
      const clave = f.puesto.trim();
      if (!porPuesto.has(clave)) {
        orden.push(clave);
        porPuesto.set(clave, { encargado: "", nombres: [] });
      }
      const g = porPuesto.get(clave)!;
      if (f.encargado) g.encargado = f.encargado;
      if (f.nombre?.trim()) g.nombres.push(f.nombre.trim());
    }
    return orden.map((puesto) => ({ puesto, ...porPuesto.get(puesto)! }));
  }, [ficha]);

  function fechaLegibleFicha(iso: string): string {
    const [y, m, d] = iso.split("-");
    return `${d}/${m}/${y}`;
  }

  async function descargarImagenFicha() {
    if (!vistaPreviaRef.current) return;
    setGenerandoImagen(true);
    setError(null);
    try {
      setEscalaPrevia(1);
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
      const { default: html2canvas } = await import("html2canvas");
      const canvas = await html2canvas(vistaPreviaRef.current, {
        scale: 2,
        backgroundColor: "#ffffff",
        useCORS: true,
      });
      const blob: Blob | null = await new Promise((resolve) => canvas.toBlob(resolve, "image/png"));
      if (!blob) throw new Error("sin blob");
      const nombreArchivo = `Ficha ${area} - ${servicio} - ${fechaFicha}.png`.replace(/\//g, "-");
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
      setError("No se pudo generar la imagen de la ficha. Intenta de nuevo.");
    } finally {
      setGenerandoImagen(false);
      const ancho = envolturaPreviaRef.current?.offsetWidth ?? 460;
      setEscalaPrevia(Math.min(1, ancho / 460));
    }
  }

  // 15-dic, José (voz, con la ficha real como referencia): los puestos de
  // Voluntariado/Conexión/Kids/Tweens ya no son texto libre — catálogo fijo
  // en ficha-puestos.ts (bloquesDeArea). El máximo por puesto y el
  // encargado de cada bloque también quedan fijos ahí, en vez de escribirse
  // a mano cada semana.
  const bloquesArea = useMemo(() => bloquesDeArea(area), [area]);
  const tienePuestosFijos = AREAS_CON_PUESTOS_FIJOS.has(area as BloqueFicha["area"]);
  const puestoAEncargado = useMemo(() => {
    const mapa = new Map<string, string>();
    for (const b of bloquesArea) for (const p of b.puestos) mapa.set(p.puesto, b.encargado);
    return mapa;
  }, [bloquesArea]);
  // Igual idea que puestosAgrupados, pero por BLOQUE (Auditorio, Galería
  // Central, etc.) y con el color/encargado fijo del catálogo — para que la
  // vista previa por área se vea igual que la ficha real, no una lista
  // plana inventada por la app.
  const bloquesAgrupados = useMemo(() => {
    const porPuesto = new Map<string, string[]>();
    for (const f of ficha ?? []) {
      const clave = f.puesto.trim();
      if (!porPuesto.has(clave)) porPuesto.set(clave, []);
      if (f.nombre?.trim()) porPuesto.get(clave)!.push(f.nombre.trim());
    }
    return bloquesArea.map((b) => ({
      ...b,
      puestos: b.puestos.map((p) => ({ ...p, nombres: porPuesto.get(p.puesto) ?? [] })),
    }));
  }, [ficha, bloquesArea]);
  // 15-dic, José (voz): botón para que él (Pastor/Admin app) bloquee
  // puntualmente que el líder de un equipo arme su propia ficha — ej. Sala
  // de Bebés, que él arma con gente de Voluntariado mientras no haya
  // liderazgo propio. El bloqueo nunca afecta a altoResponsable (quien
  // bloquea siempre puede seguir armando cualquier ficha).
  const [fichaBloqueada, setFichaBloqueada] = useState(false);
  const [guardandoBloqueo, setGuardandoBloqueo] = useState(false);
  useEffect(() => {
    if (!tienePuestosFijos) { setFichaBloqueada(false); return; }
    fetch(`/api/fichas-servicio/bloqueo?campus=${encodeURIComponent(campus)}&area=${encodeURIComponent(area)}`)
      .then((r) => r.json())
      .then((j) => setFichaBloqueada(j.ok ? j.data.bloqueada : false))
      .catch(() => setFichaBloqueada(false));
  }, [campus, area, tienePuestosFijos]);

  async function alternarBloqueoFicha() {
    setGuardandoBloqueo(true);
    const res = await fetch("/api/fichas-servicio/bloqueo", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ campus, area, bloqueada: !fichaBloqueada }),
    });
    const json = await res.json();
    setGuardandoBloqueo(false);
    if (!json.ok) { setError(json.error); return; }
    setFichaBloqueada(json.data.bloqueada);
  }

  const puedeArmarFichaAqui = puedeGestionarAreaActual && (altoResponsable || !fichaBloqueada);

  async function crearFicha(fd: FormData) {
    const puesto = String(fd.get("puesto") ?? "").trim();
    // 15-dic, José (voz): sin tope duro — el "max" del catálogo es solo una
    // referencia visual para armar las columnas de la ficha impresa, no una
    // restricción real. Si quiere poner 3, 4 o más personas en un mismo
    // puesto, debe poder hacerlo sin que la app se lo bloquee.
    const nombre = nombreLibre ? String(fd.get("nombre") ?? "").trim() : nombrePuesto;
    const encargado = tienePuestosFijos ? puestoAEncargado.get(puesto) : (fd.get("encargado") as string | null) || undefined;
    setGuardandoFicha(true);
    const res = await fetch("/api/fichas-servicio", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        servicio,
        tipo: area,
        area,
        fecha: fechaFicha,
        puesto,
        nombre: nombre || undefined,
        encargado: encargado || undefined,
      }),
    });
    const json = await res.json();
    setGuardandoFicha(false);
    if (!json.ok) { setError(json.error); return; }
    setMostrarFormFicha(false);
    setNombrePuesto("");
    setNombreLibre(false);
    setSelectorAbierto(false);
    setOtroEquipoAbierto(false);
    await cargarFicha(area, servicio, fechaFicha);
  }

  const asignacionPorPersona = useMemo(() => {
    const mapa = new Map<number, { fichaId: number; puesto: string }>();
    for (const i of lista ?? []) {
      const fila = (ficha ?? []).find(
        (f) => (f.nombre ?? "").trim().toLowerCase() === i.nombre.trim().toLowerCase()
      );
      if (fila) mapa.set(i.id, { fichaId: fila.id, puesto: fila.puesto });
    }
    return mapa;
  }, [lista, ficha]);

  const disponiblesParaAsignar = useMemo(() => {
    const clave = ENCUENTRO_DE_SERVICIO[servicio];
    return resumen?.porEncuentro.find((e) => e.clave === clave)?.disponibles ?? [];
  }, [resumen, servicio]);

  // 16-dic, José (voz): al revés de lo anterior — por cada POSICIÓN de la
  // ficha, un desplegable con los nombres que se postularon (disponibles),
  // no al revés (persona → puesto). Para eso necesito poder buscar al
  // disponible por su nombre.
  const disponiblePorNombre = useMemo(() => {
    const m = new Map<string, PersonaDisponible>();
    for (const p of disponiblesParaAsignar) m.set(p.nombre.trim().toLowerCase(), p);
    return m;
  }, [disponiblesParaAsignar]);

  const [asignandoId, setAsignandoId] = useState<number | null>(null);

  async function asignarDesdeDisponibles(persona: PersonaDisponible, puestoNuevo: string) {
    const actual = asignacionPorPersona.get(persona.id);
    if (puestoNuevo === (actual?.puesto ?? "")) return;
    setAsignandoId(persona.id);
    setError(null);
    try {
      if (!puestoNuevo) {
        if (!actual) return;
        const res = await fetch(`/api/fichas-servicio/${actual.fichaId}`, { method: "DELETE" });
        const json = await res.json();
        if (!json.ok) { setError(json.error); return; }
      } else {
        // 15-dic, José (voz): sin tope duro al asignar — ver nota en crearFicha.
        const encargado = tienePuestosFijos ? puestoAEncargado.get(puestoNuevo) : undefined;
        if (actual) {
          const res = await fetch(`/api/fichas-servicio/${actual.fichaId}`, {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ puesto: puestoNuevo, ...(encargado ? { encargado } : {}) }),
          });
          const json = await res.json();
          if (!json.ok) { setError(json.error); return; }
        } else {
          const res = await fetch("/api/fichas-servicio", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              servicio, tipo: area, area, fecha: fechaFicha,
              puesto: puestoNuevo, nombre: persona.nombre, encargado: encargado || undefined,
            }),
          });
          const json = await res.json();
          if (!json.ok) { setError(json.error); return; }
        }
      }
      await cargarFicha(area, servicio, fechaFicha);
    } finally {
      setAsignandoId(null);
    }
  }

  // 16-dic, José (voz): "no tiene que haber restricción para que la persona
  // esté en 3 áreas diferentes, 4 áreas, no debería haber restricciones".
  // El bug: el desplegable "+ agregar a alguien disponible" de cada puesto
  // llamaba a asignarDesdeDisponibles, que busca la asignación existente de
  // esa persona en asignacionPorPersona (un Map de UNA sola fila por
  // persona) y hace PATCH sobre esa otra fila — moviéndola de un puesto a
  // otro en vez de agregarla también al nuevo. Agregar a un puesto desde
  // este selector SIEMPRE debe crear una fila nueva, sin tocar ninguna
  // asignación que la persona ya tenga en otros puestos.
  async function agregarAPuesto(persona: PersonaDisponible, puestoNuevo: string) {
    setAsignandoId(persona.id);
    setError(null);
    try {
      const encargado = tienePuestosFijos ? puestoAEncargado.get(puestoNuevo) : undefined;
      const res = await fetch("/api/fichas-servicio", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          servicio, tipo: area, area, fecha: fechaFicha,
          puesto: puestoNuevo, nombre: persona.nombre, encargado: encargado || undefined,
        }),
      });
      const json = await res.json();
      if (!json.ok) { setError(json.error); return; }
      await cargarFicha(area, servicio, fechaFicha);
    } finally {
      setAsignandoId(null);
    }
  }

  async function editarNombreFicha(id: number, nombre: string) {
    // 15-dic, José (voz): si deja el nombre en blanco, liberar el puesto de
    // verdad (borrar la fila) en vez de dejar una fila "fantasma" con nombre
    // vacío que sigue ocupando el cupo.
    const res = nombre.trim()
      ? await fetch(`/api/fichas-servicio/${id}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ nombre }),
        })
      : await fetch(`/api/fichas-servicio/${id}`, { method: "DELETE" });
    const json = await res.json();
    if (!json.ok) { setError(json.error); return; }
    await cargarFicha(area, servicio, fechaFicha);
  }

  async function eliminarPuestoFicha(id: number) {
    setError(null);
    const res = await fetch(`/api/fichas-servicio/${id}`, { method: "DELETE" });
    const json = await res.json();
    if (!json.ok) { setError(json.error); return; }
    await cargarFicha(area, servicio, fechaFicha);
  }

  // Buscador cruzado al escribir el nombre en "Agregar integrante": si la
  // persona ya existe en otro equipo, se ofrece vincularla (equipo_extra)
  // en vez de crear un duplicado — pedido explícito de José Miguel.
  useEffect(() => {
    if (!mostrarForm || nombreNuevo.trim().length < 2) { setResultadosBusqueda([]); return; }
    const t = setTimeout(() => {
      setBuscandoPersona(true);
      fetch(`/api/integrantes/buscar?campus=${encodeURIComponent(campus)}&q=${encodeURIComponent(nombreNuevo.trim())}&excluirArea=${encodeURIComponent(area)}`)
        .then((r) => r.json())
        .then((j) => setResultadosBusqueda(j.ok ? j.data : []))
        .catch(() => setResultadosBusqueda([]))
        .finally(() => setBuscandoPersona(false));
    }, 350);
    return () => clearTimeout(t);
  }, [mostrarForm, nombreNuevo, campus, area]);

  async function vincularExistente(persona: { id: number; nombre: string }) {
    setVinculando(true);
    const res = await fetch(`/api/integrantes/${persona.id}/equipo-extra`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ area }),
    });
    const json = await res.json();
    setVinculando(false);
    if (!json.ok) { setError(json.error); return; }
    setMostrarForm(false);
    setNombreNuevo("");
    setResultadosBusqueda([]);
    await cargar(campus, area);
  }

  async function crear(fd: FormData) {
    setGuardando(true);
    const res = await fetch("/api/integrantes", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        campus,
        area,
        nombre: fd.get("nombre"),
        telefono: fd.get("telefono") || undefined,
        correo: fd.get("correo") || undefined,
        nacimiento: fd.get("nacimiento") || undefined,
        anos_iglesia: fd.get("anos_iglesia") ? Number(fd.get("anos_iglesia")) : undefined,
        anos_servicio: fd.get("anos_servicio") ? Number(fd.get("anos_servicio")) : undefined,
        rol_servicio: fd.get("rol_servicio") || undefined,
        talla_polera: fd.get("talla_polera") || undefined,
        talla_poleron: fd.get("talla_poleron") || undefined,
      }),
    });
    const json = await res.json();
    setGuardando(false);
    if (!json.ok) { setError(json.error); return; }
    setMostrarForm(false);
    setNombreNuevo("");
    setResultadosBusqueda([]);
    await cargar(campus, area);
  }

  async function subirFotoIntegrante(id: number, file: File) {
    setErrorFoto(null);
    setSubiendoFoto(id);
    try {
      const foto_url = await fotoPerfilADataUrl(file);
      const res = await fetch(`/api/integrantes/${id}/foto`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ foto_url }),
      });
      const json = await res.json();
      if (!json.ok) { setErrorFoto(json.error); return; }
      await cargar(campus, area);
    } catch (e) {
      setErrorFoto(e instanceof Error ? e.message : "No se pudo subir la foto.");
    } finally {
      setSubiendoFoto(null);
    }
  }

  async function quitarFotoIntegrante(id: number) {
    setErrorFoto(null);
    setSubiendoFoto(id);
    try {
      const res = await fetch(`/api/integrantes/${id}/foto`, { method: "DELETE" });
      const json = await res.json();
      if (!json.ok) { setErrorFoto(json.error); return; }
      await cargar(campus, area);
    } finally {
      setSubiendoFoto(null);
    }
  }

  async function guardarEdicion(fd: FormData) {
    if (!editando) return;
    setGuardandoEdit(true);
    const res = await fetch(`/api/integrantes/${editando.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        nombre: fd.get("nombre"),
        telefono: fd.get("telefono") || undefined,
        correo: fd.get("correo") || undefined,
        area: fd.get("area"),
        nacimiento: fd.get("nacimiento") || undefined,
        anos_iglesia: fd.get("anos_iglesia") ? Number(fd.get("anos_iglesia")) : undefined,
        anos_servicio: fd.get("anos_servicio") ? Number(fd.get("anos_servicio")) : undefined,
        rol_servicio: fd.get("rol_servicio") || undefined,
        talla_polera: fd.get("talla_polera") || undefined,
        talla_poleron: fd.get("talla_poleron") || undefined,
        equipos_extra: fd.getAll("equipos_extra"),
      }),
    });
    const json = await res.json();
    setGuardandoEdit(false);
    if (!json.ok) { setError(json.error); return; }
    setEditando(null);
    await cargar(campus, area);
  }

  /** api_ecoSolBaja: un líder NUNCA da de baja directo — pide la baja con
   * motivo y el Administrador la aprueba desde /bajas (vSolicitudes de la
   * app vieja). Antes acá se llamaba DELETE /api/integrantes/[id] directo,
   * saltándose por completo esa aprobación. */
  async function solicitarBaja(i: Integrante, motivo: string) {
    if (!motivo.trim()) { setError("Falta el motivo de la baja."); return; }
    setEnviandoBaja(true);
    const res = await fetch("/api/integrantes/solicitudes-baja", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ integrante_id: i.id, campus: i.campus, area: i.area, nombre: i.nombre, motivo }),
    });
    const json = await res.json();
    setEnviandoBaja(false);
    if (!json.ok) { setError(json.error); return; }
    setPidiendoBaja(null);
    await cargar(campus, area);
  }

  if (areasDeMiembro === null) return <div className="contenedor">Cargando…</div>;
  if (areasDeMiembro.length > 0) return <VistaMiembro campus={campus} areas={areasDeMiembro} />;

  if (!lista && !error) return <div className="contenedor">Cargando…</div>;

  // Mirando un área que no lidera (y no es Pastor/Admin app): solo
  // visualiza, igual que VistaMiembro — ver puedeGestionarAreaActual.
  if (!puedeGestionarAreaActual) {
    return (
      <div className="contenedor" style={{ paddingTop: 24 }}>
        <VolverAdministracion />
        <div style={{ display: "flex", alignItems: "baseline", justifyContent: "space-between" }}>
          <h1 className="titulo" style={{ fontSize: "1.3rem" }}>Equipos</h1>
          <span className="muted" style={{ fontSize: "0.82rem" }}>{campus}</span>
        </div>
        {error && <p className="aviso">{error}</p>}
        <div className="campo">
          <label>Área</label>
          <select value={area} onChange={(e) => setArea(e.target.value as (typeof AREAS)[number])}>
            {AREAS_EQUIPO.map((a) => (
              <option key={a} value={a}>{a}</option>
            ))}
          </select>
        </div>
        <p className="muted" style={{ fontSize: "0.82rem", margin: "0 0 14px" }}>
          Solo visualización — {area} no es tu equipo, así que no puedes editarlo desde acá.
        </p>
        {misAreasSirve.includes(area) && <AporteEquipo campus={campus} area={area} />}
        <div className="tarjeta">
          {(lista ?? []).length === 0 && <p className="muted" style={{ fontSize: "0.82rem" }}>Sin integrantes cargados todavía.</p>}
          <div style={{ display: "flex", flexDirection: "column", gap: 2 }}>
            {(lista ?? []).map((i) => (
              <div key={i.id} style={{ display: "flex", alignItems: "center", gap: 10, padding: "8px 4px" }}>
                <AvatarIntegrante nombre={i.nombre} foto={i.foto_url} />
                <span>{i.nombre}</span>
                {i.rol_servicio && <span className="muted" style={{ fontSize: "0.78rem" }}>· {i.rol_servicio}</span>}
              </div>
            ))}
          </div>
        </div>
      </div>
    );
  }

  const activos = lista?.filter((i) => i.estado === "Activo") ?? [];
  const promIglesia = promedio(activos.map((i) => i.anos_iglesia));
  const promServicio = promedio(activos.map((i) => i.anos_servicio));

  return (
    <div className="contenedor" style={{ paddingTop: 24 }}>
      <VolverAdministracion />
      <div style={{ display: "flex", alignItems: "baseline", justifyContent: "space-between" }}>
        <h1 className="titulo" style={{ fontSize: "1.3rem" }}>Equipos</h1>
        <span className="muted" style={{ fontSize: "0.82rem" }}>
          {campus}
          {puedeElegir && (
            <button type="button" onClick={elegirCampus} style={{ background: "none", border: 0, color: "var(--accent)", marginLeft: 6, cursor: "pointer", padding: 0, font: "inherit" }}>
              cambiar
            </button>
          )}
        </span>
      </div>
      {error && <p className="aviso">{error}</p>}

      <div className="campo">
        <label>Área</label>
        <select value={area} onChange={(e) => setArea(e.target.value as (typeof AREAS)[number])}>
          {AREAS_EQUIPO.map((a) => (
            <option key={a} value={a}>{a}</option>
          ))}
        </select>
      </div>

      <button
        type="button"
        className="boton-secundario"
        style={{ marginBottom: 16 }}
        onClick={() => setMostrarReportes((v) => !v)}
      >
        {mostrarReportes ? "Cerrar reportes de equipo" : `Reportes de equipo · ${area}`}
      </button>

      {mostrarReportes && (
        <div className="tarjeta stack" style={{ marginBottom: 16 }}>
          <span className="label">Reportes de {area}</span>
          {(FONDO_AREAS as readonly string[]).includes(area) && misFondoAreas.includes(area) && (
            <Link href="/fondos" className="eco-row" style={{ textDecoration: "none", color: "inherit" }}>
              <div>
                <b>Fondo de equipo</b>
                <small>Aportes, gastos y cierre mensual de {area}.</small>
              </div>
              <span className="muted">Ver →</span>
            </Link>
          )}
          <Link href="/estadisticas" className="eco-row" style={{ textDecoration: "none", color: "inherit" }}>
            <div>
              <b>Asistencia del equipo</b>
              <small>Cuántas veces sirvió o faltó cada integrante (7/15/30 días).</small>
            </div>
            <span className="muted">Ver →</span>
          </Link>
        </div>
      )}

      <button
        type="button"
        className="boton-secundario"
        style={{ marginBottom: 16 }}
        onClick={() => setMostrarActividades((v) => !v)}
      >
        {mostrarActividades ? "Cerrar asignación de actividades" : `Asignación de actividades · ${area}`}
      </button>

      {mostrarActividades && (
        <div className="tarjeta stack" style={{ marginBottom: 16 }}>
          <span className="label">Actividades de {area}</span>
          {errorActividad && <p className="aviso">{errorActividad}</p>}

          {!actividades && <p className="muted">Cargando…</p>}
          {actividades && actividades.length === 0 && !mostrarFormActividad && (
            <p className="muted">Sin actividades asignadas todavía.</p>
          )}
          {actividades?.map((a) => (
            <div className="eco-row" key={a.id}>
              <div>
                <b>{a.actividad}</b>
                <small>
                  {a.asignado_nombre} · vence {fechaLegibleFicha(a.fecha_limite)}
                  {a.estado === "Hecha" && a.hecha_en ? ` · hecha ${fechaLegibleFicha(a.hecha_en.slice(0, 10))}` : ""}
                </small>
              </div>
              <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                <span className={`eco-badge ${a.estado === "Hecha" ? "ok" : "warn"}`}>{a.estado}</span>
                <button
                  type="button"
                  className="boton-secundario"
                  style={{ width: "auto", padding: "6px 10px", fontSize: "0.78rem" }}
                  disabled={marcandoActividad === a.id}
                  onClick={() => marcarActividad(a.id, a.estado === "Hecha" ? "Pendiente" : "Hecha")}
                >
                  {marcandoActividad === a.id ? "…" : a.estado === "Hecha" ? "Reabrir" : "Marcar hecha"}
                </button>
              </div>
            </div>
          ))}

          {!mostrarFormActividad && (
            <button type="button" className="boton" onClick={() => setMostrarFormActividad(true)}>
              + Asignar actividad
            </button>
          )}

          {mostrarFormActividad && (
            <div style={{ display: "flex", flexDirection: "column", gap: 10, marginTop: 4 }}>
              <div className="campo" style={{ marginBottom: 0 }}>
                <label>Actividad</label>
                <textarea
                  rows={2}
                  value={textoActividad}
                  onChange={(e) => setTextoActividad(e.target.value)}
                  placeholder="Ej: Enviar los mensajes de texto y coordinar la bienvenida de este domingo"
                />
              </div>
              <div className="campo" style={{ marginBottom: 0 }}>
                <label>Asignar a</label>
                <select value={asignadoId} onChange={(e) => setAsignadoId(e.target.value)}>
                  <option value="">— Elegir del equipo —</option>
                  {activos.map((i) => (
                    <option key={i.id} value={i.id}>{i.nombre}{i.correo ? "" : " (sin correo)"}</option>
                  ))}
                  {esFinanzas && <option value="otra">Otra persona…</option>}
                </select>
                {!esFinanzas && (
                  <small className="muted">Como Líder, solo puedes asignar a alguien de tu equipo.</small>
                )}
              </div>
              {esFinanzas && asignadoId === "otra" && (
                <>
                  <div className="campo" style={{ marginBottom: 0 }}>
                    <label>Nombre</label>
                    <input value={asignadoNombreLibre} onChange={(e) => setAsignadoNombreLibre(e.target.value)} />
                  </div>
                  <div className="campo" style={{ marginBottom: 0 }}>
                    <label>Correo (para avisarle)</label>
                    <input
                      type="email"
                      value={asignadoCorreoLibre}
                      onChange={(e) => setAsignadoCorreoLibre(e.target.value)}
                      placeholder="correo@ejemplo.com"
                    />
                  </div>
                </>
              )}
              {esFinanzas && asignadoId && asignadoId !== "otra" && !activos.find((i) => String(i.id) === asignadoId)?.correo && (
                <div className="campo" style={{ marginBottom: 0 }}>
                  <label>Correo de {activos.find((i) => String(i.id) === asignadoId)?.nombre} (no tiene uno cargado — para avisarle)</label>
                  <input
                    type="email"
                    value={asignadoCorreoLibre}
                    onChange={(e) => setAsignadoCorreoLibre(e.target.value)}
                    placeholder="correo@ejemplo.com"
                  />
                </div>
              )}
              <div className="campo" style={{ marginBottom: 0 }}>
                <label>Fecha límite</label>
                <input type="date" value={fechaLimiteActividad} onChange={(e) => setFechaLimiteActividad(e.target.value)} />
              </div>
              <div style={{ display: "flex", gap: 8 }}>
                <button type="button" className="boton" style={{ flex: 1 }} disabled={guardandoActividad} onClick={crearActividad}>
                  {guardandoActividad ? "Guardando…" : "Asignar y avisar por correo"}
                </button>
                <button
                  type="button"
                  className="boton-secundario"
                  style={{ flex: 1, width: "auto" }}
                  onClick={() => { setMostrarFormActividad(false); setErrorActividad(null); }}
                >
                  Cancelar
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Integrantes, cumpleaños y ficha de servicio (con disponibilidad
       * por horario de culto) — igual para todos los equipos, Merch
       * incluido (José, 2-dic: Merch también arma turnos semanales, ver
       * AREAS_DISPONIBILIDAD en disponibilidad.ts). El catálogo/inventario
       * de productos de Merch sigue aparte, en /merch/gestionar. */}
      <div className="eco-cards" style={{ marginBottom: 16 }}>
        <div className="eco-card"><span>Integrantes</span><b>{activos.length}</b></div>
        <div className="eco-card"><span>Años en la iglesia (prom.)</span><b>{promIglesia ?? "—"}</b></div>
        <div className="eco-card"><span>Años sirviendo (prom.)</span><b>{promServicio ?? "—"}</b></div>
      </div>
      {/* 16-dic, José (foto marcada): "Cumpleaños próximos" y "Qué hace cada
          uno" no deben quedar aquí arriba, bloqueando el camino a la
          encuesta/ficha — se movieron adentro de "Voluntarios" (más abajo). */}


      <h2 className="titulo" style={{ fontSize: "1.05rem", marginTop: 28 }}>
        {AREAS_SOLO_LISTADO.has(area) ? "Disponibilidad" : "Ficha de servicio"}
      </h2>
      <p className="muted" style={{ fontSize: "0.82rem", marginTop: -8 }}>
        {AREAS_SOLO_LISTADO.has(area)
          ? `Quién se postuló en la encuesta por cada encuentro — la ficha de ${area} se arma por fuera de la app.`
          : `Quién sirve en ${area} para un servicio y fecha puntual.`}
      </p>

      {/* 15-dic: solo el Pastor/Admin app ve y toca este interruptor — bloquea
          puntualmente que el líder de este equipo arme su propia ficha. */}
      {altoResponsable && tienePuestosFijos && (
        <button
          type="button"
          className="chip"
          aria-pressed={fichaBloqueada}
          onClick={alternarBloqueoFicha}
          disabled={guardandoBloqueo}
          style={{ marginBottom: 10, width: "fit-content" }}
        >
          {guardandoBloqueo
            ? "Guardando…"
            : fichaBloqueada
            ? `🔒 Ficha bloqueada para el líder de ${area} — solo tú la armas`
            : `Bloquear ficha para el líder de ${area}`}
        </button>
      )}
      {!altoResponsable && tienePuestosFijos && fichaBloqueada && (
        <p className="muted" style={{ fontSize: "0.82rem" }}>
          La construcción de esta ficha está a cargo del Administrador por ahora.
        </p>
      )}

      {!AREAS_SOLO_LISTADO.has(area) && (
        <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
          <div className="campo" style={{ flex: 1, minWidth: 160 }}>
            <label>Servicio</label>
            <select
              value={servicio}
              onChange={(e) => {
                setServicio(e.target.value as (typeof SERVICIOS)[number]);
                setFechaTocada(false);
              }}
            >
              {SERVICIOS.map((s) => (
                <option key={s} value={s}>{s}</option>
              ))}
            </select>
          </div>
          <div className="campo" style={{ flex: 1, minWidth: 140 }}>
            <label>Fecha</label>
            <input
              type="date"
              value={fechaFicha}
              onChange={(e) => { setFechaTocada(true); setFechaFicha(e.target.value); }}
            />
          </div>
        </div>
      )}

      {resumen && (
        <div className="tarjeta" style={{ marginBottom: 16, display: "flex", flexDirection: "column", gap: 8 }}>
          <div className="muted" style={{ fontSize: "0.8rem" }}>
            Disponibilidad de esta semana ({resumen.totalRespondieron} respondieron) — toca para ver los nombres.
          </div>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            {resumen.porEncuentro.map((e) => (
              <button
                key={e.clave}
                type="button"
                className="chip"
                aria-pressed={revelado === e.clave}
                onClick={() => {
                  setRevelado((v) => (v === e.clave ? null : e.clave));
                  // 16-dic, José: tocar un día de la encuesta tiene que
                  // llevar la ficha de abajo ("Posiciones para...") a ESE
                  // mismo encuentro — antes solo mostraba/ocultaba los
                  // nombres y dejaba Servicio/Fecha sin tocar, por eso
                  // parecía abrir "otra fecha" al seleccionar personas.
                  const s = SERVICIO_DE_ENCUENTRO[e.clave] as (typeof SERVICIOS)[number] | undefined;
                  if (s) setServicio(s);
                  setFechaTocada(true);
                  setFechaFicha(e.fecha);
                }}
              >
                {e.etiqueta.replace(/^\w+ /, "")}: {e.disponibles.length} disponibles
              </button>
            ))}
            <button
              type="button"
              className="chip"
              aria-pressed={revelado === "sin"}
              onClick={() => setRevelado((v) => (v === "sin" ? null : "sin"))}
            >
              Sin disponibilidad: {resumen.sinDisponibilidad.length}
            </button>
          </div>
          {revelado && revelado !== "sin" && (
            <div className="muted" style={{ fontSize: "0.82rem" }}>
              {resumen.porEncuentro.find((e) => e.clave === revelado)?.disponibles.map((p) => p.nombre).join(", ") || "Nadie respondió todavía."}
            </div>
          )}
          {revelado === "sin" && (
            <div className="muted" style={{ fontSize: "0.82rem" }}>
              {resumen.sinDisponibilidad.map((p) => p.nombre).join(", ") || "Nadie marcó esta opción."}
            </div>
          )}
        </div>
      )}

      {/* 16-dic, José (voz): al presionar el día, mostrar TODAS las
          posiciones de la ficha, y al lado de cada una un desplegable con
          los nombres que se postularon (disponibles) para asignarlos ahí
          mismo — al revés de lo anterior (que era persona → puesto). */}
      {!AREAS_SOLO_LISTADO.has(area) && puedeArmarFichaAqui && AREAS_DISPONIBILIDAD.includes(area as (typeof AREAS_DISPONIBILIDAD)[number]) && (
        <div className="tarjeta" style={{ marginBottom: 16, display: "flex", flexDirection: "column", gap: 10 }}>
          <div style={{ fontWeight: 600, fontSize: "0.9rem" }}>
            Posiciones para {servicio} · {fechaLegibleFicha(fechaFicha)}
          </div>
          {disponiblesParaAsignar.length === 0 && (
            <p className="muted" style={{ fontSize: "0.82rem" }}>
              Nadie respondió disponible para este encuentro todavía — puedes igual escribir un nombre abajo.
            </p>
          )}
          {tienePuestosFijos ? (
            bloquesArea.map((b) => (
              <div key={b.bloque}>
                <div className="muted" style={{ fontWeight: 600, fontSize: "0.78rem", marginBottom: 4 }}>{b.bloque}</div>
                {b.puestos.map((pu) => {
                  const asignados = (ficha ?? []).filter((f) => f.puesto.trim() === pu.puesto);
                  return (
                    <div key={pu.puesto} style={{ marginBottom: 8 }}>
                      <div style={{ fontSize: "0.82rem", fontWeight: 500, marginBottom: 4 }}>{pu.puesto}</div>
                      {asignados.map((f) => (
                        <div className="fila" key={f.id} style={{ display: "grid", gridTemplateColumns: "1fr auto", gap: 8, alignItems: "center" }}>
                          <select
                            className="input-suelto"
                            value={f.nombre ?? ""}
                            onChange={(e) => {
                              if (!e.target.value) eliminarPuestoFicha(f.id);
                              else editarNombreFicha(f.id, e.target.value);
                            }}
                            style={{ fontSize: "0.82rem" }}
                          >
                            <option value="">— quitar de este puesto —</option>
                            {f.nombre && !disponiblePorNombre.has(f.nombre.trim().toLowerCase()) && (
                              <option value={f.nombre}>{f.nombre} (no está en disponibles)</option>
                            )}
                            {disponiblesParaAsignar.map((p) => (
                              <option key={p.id} value={p.nombre}>{p.nombre}</option>
                            ))}
                          </select>
                          <button
                            type="button"
                            onClick={() => eliminarPuestoFicha(f.id)}
                            aria-label={`Quitar a ${f.nombre || "esta persona"} de "${pu.puesto}"`}
                            title="Liberar este puesto"
                            style={{
                              width: 44, height: 44, flexShrink: 0, display: "grid", placeItems: "center",
                              background: "none", border: "1px solid var(--line)", borderRadius: 8,
                              color: "var(--muted)", cursor: "pointer",
                            }}
                          >
                            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                              <polyline points="3 6 5 6 21 6" />
                              <path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6" />
                              <path d="M10 11v6M14 11v6" />
                              <path d="M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2" />
                            </svg>
                          </button>
                        </div>
                      ))}
                      <select
                        className="input-suelto"
                        value=""
                        disabled={asignandoId !== null}
                        onChange={(e) => {
                          const p = disponiblePorNombre.get(e.target.value.trim().toLowerCase());
                          if (p) agregarAPuesto(p, pu.puesto);
                        }}
                        style={{ fontSize: "0.82rem" }}
                      >
                        <option value="">+ agregar a alguien disponible —</option>
                        {disponiblesParaAsignar.map((p) => (
                          <option key={p.id} value={p.nombre}>{p.nombre}</option>
                        ))}
                      </select>
                    </div>
                  );
                })}
              </div>
            ))
          ) : (
            disponiblesParaAsignar.map((p) => {
              const actual = asignacionPorPersona.get(p.id);
              return (
                <div
                  className="fila"
                  key={p.id}
                  style={{ gap: 10, display: "grid", gridTemplateColumns: "1fr auto", alignItems: "center" }}
                >
                  <div style={{ fontWeight: 500, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                    {p.nombre}
                    {actual && (
                      <span className="muted" style={{ fontSize: "0.72rem", display: "block" }}>
                        {actual.puesto}
                      </span>
                    )}
                  </div>
                  <input
                    className="input-suelto"
                    key={`${p.id}-${actual?.puesto ?? ""}`}
                    defaultValue={actual?.puesto ?? ""}
                    placeholder="Puesto (opcional)"
                    disabled={asignandoId === p.id}
                    style={{ width: 190, fontSize: "0.82rem" }}
                    onBlur={(e) => asignarDesdeDisponibles(p, e.target.value.trim())}
                  />
                </div>
              );
            })
          )}
        </div>
      )}

      {!AREAS_SOLO_LISTADO.has(area) && puedeArmarFichaAqui && (
      <div style={{ display: "flex", gap: 10, flexWrap: "wrap", marginBottom: 16 }}>
        <button
          className={AREAS_DISPONIBILIDAD.includes(area as (typeof AREAS_DISPONIBILIDAD)[number]) ? "boton-secundario" : "boton"}
          onClick={() => setMostrarFormFicha((v) => !v)}
        >
          {mostrarFormFicha
            ? "Cerrar"
            : AREAS_DISPONIBILIDAD.includes(area as (typeof AREAS_DISPONIBILIDAD)[number])
              ? "Agregar puesto manual"
              : "Agregar puesto"}
        </button>
        <button className="boton" onClick={() => setMostrarVistaPrevia((v) => !v)} disabled={ficha?.length === 0}>
          {mostrarVistaPrevia ? "Ocultar vista previa" : "Vista previa / imagen"}
        </button>
        {area === "Voluntariado" && (
          !editandoLider ? (
            <button
              type="button"
              className="boton-secundario"
              style={{ width: "auto", padding: "0 14px" }}
              onClick={() => { setLiderForm(cabeceraFicha?.cabecera?.lider_voluntariado ?? ""); setEditandoLider(true); }}
            >
              {cabeceraFicha?.cabecera?.lider_voluntariado ? "Cambiar líder de turno" : "Asignar líder de turno"}
            </button>
          ) : (
            <span style={{ display: "flex", gap: 6, alignItems: "center", flexWrap: "wrap" }}>
              <input
                value={liderForm}
                onChange={(e) => setLiderForm(e.target.value)}
                placeholder="Nombre y nombre"
                style={{ minWidth: 180 }}
              />
              <button type="button" className="boton" style={{ width: "auto", padding: "0 14px" }} onClick={guardarLiderVoluntariado} disabled={guardandoLider}>
                {guardandoLider ? "Guardando…" : "Guardar"}
              </button>
              <button type="button" className="boton-secundario" style={{ width: "auto", padding: "0 14px" }} onClick={() => setEditandoLider(false)}>
                Cancelar
              </button>
            </span>
          )
        )}
      </div>
      )}

      {!AREAS_SOLO_LISTADO.has(area) && puedeArmarFichaAqui && mostrarFormFicha && (
        <form className="tarjeta" action={(fd) => crearFicha(fd)} style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          <div className="campo">
            <label>Puesto</label>
            {tienePuestosFijos ? (
              <select name="puesto" required defaultValue="">
                <option value="" disabled>— elegir puesto —</option>
                {bloquesArea.map((b) => (
                  <optgroup key={b.bloque} label={b.bloque}>
                    {b.puestos.map((p) => (
                      <option key={p.puesto} value={p.puesto}>{p.puesto}</option>
                    ))}
                  </optgroup>
                ))}
              </select>
            ) : (
              <input name="puesto" required />
            )}
          </div>
          <div className="campo">
            <label>Nombre</label>
            <button
              type="button"
              className="chip"
              style={{ width: "100%", textAlign: "left" }}
              onClick={() => setSelectorAbierto((v) => !v)}
            >
              {nombrePuesto || "— tocar para elegir persona —"}
            </button>

            {selectorAbierto && (
              <div className="tarjeta" style={{ marginTop: 8, padding: 10, display: "flex", flexDirection: "column", gap: 4, maxHeight: 260, overflowY: "auto" }}>
                {equipoOrdenado.length === 0 && (
                  <p className="muted" style={{ fontSize: "0.8rem" }}>Sin personas en {area} para elegir.</p>
                )}
                {equipoOrdenado.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    className="fila"
                    style={{
                      justifyContent: "flex-start", gap: 8, width: "100%", background: "none",
                      border: "none", borderBottom: "1px solid var(--line)", font: "inherit",
                      color: "inherit", cursor: "pointer", textAlign: "left",
                    }}
                    onClick={() => { setNombrePuesto(p.nombre); setSelectorAbierto(false); setNombreLibre(false); }}
                  >
                    <span
                      style={{
                        display: "inline-block", width: 8, height: 8, borderRadius: "50%", flexShrink: 0,
                        background: idsDisponiblesServicio.has(p.id) ? "#2ecc71" : "transparent",
                        border: idsDisponiblesServicio.has(p.id) ? "none" : "1px solid #999",
                      }}
                      title={idsDisponiblesServicio.has(p.id) ? "Respondió disponible" : "No respondió"}
                    />
                    {p.nombre}
                  </button>
                ))}

                <button
                  type="button"
                  className="chip"
                  style={{ marginTop: 6, width: "fit-content" }}
                  onClick={() => setOtroEquipoAbierto((v) => {
                    if (!v && otroEquipoArea === area) {
                      const otra = AREAS.find((a) => a !== area);
                      if (otra) setOtroEquipoArea(otra);
                    }
                    return !v;
                  })}
                >
                  {otroEquipoAbierto ? "Ocultar otro equipo" : "Otro equipo"}
                </button>

                {otroEquipoAbierto && (
                  <div style={{ display: "flex", flexDirection: "column", gap: 6, marginTop: 4 }}>
                    <select value={otroEquipoArea} onChange={(e) => setOtroEquipoArea(e.target.value as (typeof AREAS)[number])}>
                      {AREAS.filter((a) => a !== area).map((a) => (
                        <option key={a} value={a}>{a}</option>
                      ))}
                    </select>
                    {cargandoOtroEquipo && <p className="muted" style={{ fontSize: "0.8rem" }}>Cargando…</p>}
                    {!cargandoOtroEquipo && (otroEquipoLista ?? [])
                      .map((p) => (
                        <button
                          key={p.id}
                          type="button"
                          className="fila"
                          style={{
                            justifyContent: "flex-start", width: "100%", background: "none",
                            border: "none", borderBottom: "1px solid var(--line)", font: "inherit",
                            color: "inherit", cursor: "pointer", textAlign: "left",
                          }}
                          onClick={() => { setNombrePuesto(p.nombre); setSelectorAbierto(false); setOtroEquipoAbierto(false); setNombreLibre(false); }}
                        >
                          {p.nombre} <span className="muted" style={{ fontSize: "0.75rem", marginLeft: 6 }}>({otroEquipoArea})</span>
                        </button>
                      ))}
                  </div>
                )}
              </div>
            )}

            {nombreLibre && (
              <input
                name="nombre"
                value={nombrePuesto}
                onChange={(e) => setNombrePuesto(e.target.value)}
                placeholder="Nombre"
                style={{ marginTop: 8 }}
              />
            )}
            <button
              type="button"
              className="chip"
              style={{ marginTop: 6, width: "fit-content" }}
              onClick={() => { setNombreLibre((v) => !v); setNombrePuesto(""); setSelectorAbierto(false); }}
            >
              {nombreLibre ? "Elegir de la lista" : "Escribir otro nombre"}
            </button>
          </div>
          {!tienePuestosFijos && (
            <div className="campo">
              <label>Encargado</label>
              <input name="encargado" />
            </div>
          )}
          <button className="boton" type="submit" disabled={guardandoFicha}>
            {guardandoFicha ? "Guardando…" : "Agregar"}
          </button>
        </form>
      )}

      {mostrarVistaPrevia && ficha && (tienePuestosFijos || ficha.length > 0) && (
        <div style={{ marginBottom: 20 }}>
          {/* 18-dic: se dibuja siempre a su ancho real (460px, el mismo de
              la imagen compartida) pero se encoge con `zoom` para que quepa
              entera en pantalla sin scroll horizontal ni cortes. */}
          <div ref={envolturaPreviaRef} style={{ width: "100%", overflow: "hidden" }}>
          <div style={{ zoom: escalaPrevia }}>
          <div
            ref={vistaPreviaRef}
            style={{
              background: "#ffffff",
              color: "#1a1a1a",
              width: 460,
              minWidth: 460,
              fontFamily: "Arial, Helvetica, sans-serif",
              fontSize: 12,
              border: "2px solid #1a1a1a",
              borderRadius: 6,
              overflow: "hidden",
            }}
          >
            {/* 16-dic, José: réplica celda por celda de la hoja real — título
                y logo sobre banda gris (efefef), campos Fecha/Horario/
                Pastores/Líderes/Administradores en bloque pegados a la
                izquierda (misma columna donde arrancan los recuadros de
                color de abajo), rótulo pegado a su valor. */}
            <div style={{ background: "#efefef", padding: "6px 16px 10px", borderBottom: "2px solid #1a1a1a" }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start" }}>
                <div>
                  <div style={{ fontSize: 12, fontWeight: 700, letterSpacing: 0.2 }}>
                    VOLUNTARIOS CAMPUS {campus.toUpperCase()}
                  </div>
                  <div style={{ fontSize: 10, color: "#444", marginTop: 1 }}>Campus {campus}</div>
                </div>
                <div style={{ fontWeight: 700, fontSize: 15 }}>
                  arm <span style={{ fontWeight: 800 }}>global</span>
                </div>
              </div>
              {/* 17-dic, José: bloque centrado (foto real "Así se tiene que
                  ver"), Administradores y Líderes en la misma fila. */}
              <div style={{ display: "flex", justifyContent: "center", marginTop: 6 }}>
                <div style={{ display: "inline-grid", gridTemplateColumns: "auto auto auto auto", columnGap: 10, rowGap: 4, fontSize: 10.5 }}>
                  <b style={{ textAlign: "right" }}>Fecha:</b><span style={{ textAlign: "center" }}>{fechaLegibleFicha(fechaFicha)}</span>
                  <b style={{ marginLeft: 16, textAlign: "right" }}>Horario:</b><span style={{ textAlign: "center" }}>{cabeceraFicha?.horario || "—"}</span>

                  <b style={{ textAlign: "right" }}>Pastores:</b>
                  <span style={{ textAlign: "center" }}>{cabeceraFicha && cabeceraFicha.pastoresCampus.length > 0 ? cabeceraFicha.pastoresCampus.join(" y ") : "—"}</span>
                  <span />
                  <span />

                  <b style={{ textAlign: "right" }}>Administradores de Campus:</b>
                  <span style={{ textAlign: "center" }}>
                    {cabeceraFicha && cabeceraFicha.administradoresCampus.length > 0 ? cabeceraFicha.administradoresCampus.join(" - ") : "—"}
                  </span>
                  <b style={{ marginLeft: 16, textAlign: "right" }}>Líderes de Voluntarios:</b>
                  <span style={{ textAlign: "center" }}>{cabeceraFicha?.cabecera?.lider_voluntariado || "—"}</span>
                </div>
              </div>
            </div>

            {tienePuestosFijos ? (
              bloquesAgrupados.map((b) => {
                // 16-dic, confirmado contra la hoja real: en AR Kids y AR
                // Tweens las celdas de ENCARGADO y de los nombres van
                // pintadas del mismo color que el rótulo, no blancas.
                const valorBg = b.valorConColor ? b.color : "#ffffff";
                // 18-dic, José (lo marcó con una línea roja): en AR
                // Kids/Tweens "ENCARGADO DE ÁREA" quedaba con otra
                // proporción de columna que "Voluntarios" (acá fija en
                // "1fr 2fr" sin importar el bloque), así que la línea
                // divisoria no quedaba alineada entre ambas filas. Ahora usa
                // el mismo ancho que sus puestos.
                // 18-dic, José: "los cuadros tienen todos la misma línea,
                // ordenada" — TODAS las filas de TODOS los bloques comparten
                // la misma base fija de 4 columnas angostas; un puesto de 2
                // columnas ocupa 2 de esas 4 (span 2), no un ancho propio.
                const BLOQUE_COLS_BASE = 4;
                return (
                <div key={b.bloque} style={{ marginTop: 8 }}>
                  <div style={{ background: b.color, fontWeight: 700, fontSize: 11, textAlign: "center", padding: "4px 10px", textTransform: "uppercase", border: "1px solid #1a1a1a" }}>
                    {b.bloque}
                  </div>
                  <div style={{ display: "grid", gridTemplateColumns: `1fr repeat(${BLOQUE_COLS_BASE}, 1fr)`, fontSize: 11 }}>
                    <div style={{ padding: "4px 10px", background: b.color, fontWeight: 700, border: "1px solid #1a1a1a", borderTop: "none" }}>
                      ENCARGADO DE ÁREA:
                    </div>
                    <div style={{ gridColumn: "2 / -1", padding: "4px 10px", background: valorBg, border: "1px solid #1a1a1a", borderTop: "none", borderLeft: "none", fontWeight: 600, textAlign: "center" }}>
                      {b.encargado || "—"}
                    </div>
                  </div>
                  {b.puestos.map((p) => {
                    // 18-dic, José (voz): "Conexión debe tener 4 cuadros" —
                    // SIEMPRE 4 columnas fijas, igual que Kids/Tweens; ya no
                    // se achica según cuánta gente hay cargada esa semana.
                    const cols = p.max >= 4 ? p.max : 2;
                    const agrupa = p.agrupa ?? cols;
                    const filasFijas = p.filasFijas ?? 1;
                    let filas: (string | undefined)[][];
                    if (agrupa < cols) {
                      // Acomodadores: 1 nombre por fila, siempre al menos
                      // `filasFijas` filas (en blanco si falta gente).
                      const pad = [...p.nombres];
                      while (pad.length < filasFijas) pad.push("");
                      filas = pares(pad, agrupa);
                    } else if (filasFijas > 1) {
                      // Kids/Tweens "Voluntarios": filas fijas de `cols`
                      // columnas, siempre visibles aunque estén vacías.
                      const pad = [...p.nombres];
                      while (pad.length < filasFijas * cols) pad.push("");
                      filas = pares(pad, cols);
                    } else {
                      // Puesto normal: 1 fila, nombres de más se juntan con
                      // " - " en la última celda (confirmado con "Letreros").
                      filas = [
                        p.nombres.length <= cols
                          ? Array.from({ length: cols }, (_, c) => p.nombres[c])
                          : [...p.nombres.slice(0, cols - 1), p.nombres.slice(cols - 1).join(" - ")],
                      ];
                    }
                    const span = BLOQUE_COLS_BASE / cols;
                    return filas.map((fila, i) => (
                      <div key={`${p.puesto}-${i}`} style={{ display: "grid", gridTemplateColumns: `1fr repeat(${BLOQUE_COLS_BASE}, 1fr)`, fontSize: 11 }}>
                        <div style={{ padding: "4px 10px", fontWeight: 700, background: b.color, border: "1px solid #1a1a1a", borderTop: "none" }}>
                          {p.puesto}
                        </div>
                        {Array.from({ length: cols }).map((_, c) => (
                          <div key={c} style={{ gridColumn: `span ${span}`, padding: "4px 10px", background: valorBg, fontWeight: 600, textAlign: "center", border: "1px solid #1a1a1a", borderTop: "none", borderLeft: "none" }}>
                            {fila[c] ?? ""}
                          </div>
                        ))}
                      </div>
                    ));
                  })}
                </div>
                );
              })
            ) : (
              <div style={{ padding: 14, display: "flex", flexDirection: "column", gap: 10 }}>
                <div style={{ fontSize: 13, fontWeight: 700, color: "#1a1a1a", textTransform: "uppercase" }}>{area}</div>
                {puestosAgrupados.map((g) => (
                  <div key={g.puesto} style={{ borderBottom: "1px solid #eee", paddingBottom: 8 }}>
                    <div style={{ fontSize: 13, fontWeight: 600, color: "#1a1a1a" }}>{g.puesto}</div>
                    {g.encargado && (
                      <div style={{ fontSize: 11, color: "#777" }}>Encargado: {g.encargado}</div>
                    )}
                    <div style={{ fontSize: 13, color: "#333", marginTop: 2 }}>
                      {g.nombres.length > 0 ? g.nombres.join(" · ") : "— sin asignar —"}
                    </div>
                  </div>
                ))}
              </div>
            )}
            <div style={{ fontSize: 10, color: "#aaa", textAlign: "center", padding: "8px 0", borderTop: "1px solid #1a1a1a" }}>
              Generado desde la app · {new Date().toLocaleDateString("es-CL")}
            </div>
          </div>
          </div>
          </div>
          <button
            className="boton"
            style={{ marginTop: 10 }}
            onClick={descargarImagenFicha}
            disabled={generandoImagen}
          >
            {generandoImagen ? "Generando…" : "Descargar / compartir imagen"}
          </button>
          <p style={{ marginTop: 10 }}>
            <Link
              href={`/equipos/ficha?servicio=${encodeURIComponent(servicio)}&fecha=${encodeURIComponent(fechaFicha)}`}
              style={{ color: "var(--accent)", fontSize: "0.9rem" }}
            >
              Ver ficha completa (todas las áreas) →
            </Link>
          </p>
        </div>
      )}

      {ficha?.length === 0 && (
        <p className="muted">Sin puestos cargados para {servicio} · {fechaFicha}.</p>
      )}
      {ficha?.map((f) => (
        <div className="fila" key={f.id} style={{ display: "grid", gridTemplateColumns: "1fr auto auto", gap: 10, alignItems: "center" }}>
          <div style={{ overflow: "hidden" }}>
            <div style={{ fontWeight: 500, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{f.puesto}</div>
            {f.encargado && <div className="muted" style={{ fontSize: "0.78rem" }}>{f.encargado}</div>}
          </div>
          <input
            className="input-suelto"
            defaultValue={f.nombre ?? ""}
            placeholder="Nombre"
            style={{ width: 160, fontSize: "0.82rem" }}
            onBlur={(e) => {
              if (e.target.value !== (f.nombre ?? "")) editarNombreFicha(f.id, e.target.value);
            }}
          />
          <button
            type="button"
            onClick={() => eliminarPuestoFicha(f.id)}
            aria-label={`Quitar a ${f.nombre || "esta persona"} de "${f.puesto}" y liberar el puesto`}
            title="Liberar este puesto"
            style={{
              width: 44, height: 44, flexShrink: 0, display: "grid", placeItems: "center",
              background: "none", border: "1px solid var(--line)", borderRadius: 8,
              color: "var(--muted)", cursor: "pointer",
            }}
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <polyline points="3 6 5 6 21 6" />
              <path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6" />
              <path d="M10 11v6M14 11v6" />
              <path d="M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2" />
            </svg>
          </button>
        </div>
      ))}
      {/* 16-dic, José (voz): "Voluntarios" (alta/edición de integrantes)
          queda colapsado detrás de un solo interruptor, después de la
          encuesta/ficha — así la pantalla no abre mostrando a las 30
          personas del equipo y obligando a scrollear para llegar a la
          ficha. */}
      <details style={{ marginTop: 28 }}>
        <summary className="titulo" style={{ fontSize: "1.05rem", cursor: "pointer" }}>
          Voluntarios ({activos.length})
        </summary>
        <div style={{ marginTop: 12 }}>
      {/* 17-dic, José (voz): "esas tarjetas están como duplicadas" — los
          cuadros de "Cumpleaños próximos" y "Qué hace cada uno" se quitaron
          de aquí porque repetían, para cada persona, lo mismo que ya se
          puede ver dentro de su propia tarjeta (desplegable) más abajo. */}
      <button
        className="boton"
        style={{ marginBottom: 16 }}
        onClick={() => {
          setMostrarForm((v) => !v);
          setNombreNuevo("");
          setResultadosBusqueda([]);
        }}
      >
        {mostrarForm ? "Cerrar" : "Agregar integrante"}
      </button>

      {mostrarForm && (
        <form className="tarjeta" action={(fd) => crear(fd)} style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          <div className="campo">
            <div className="buscador">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <circle cx="11" cy="11" r="8" />
                <line x1="21" y1="21" x2="16.65" y2="16.65" />
              </svg>
              <input
                name="nombre"
                required
                value={nombreNuevo}
                onChange={(e) => setNombreNuevo(e.target.value)}
                placeholder="Buscar"
                autoComplete="off"
              />
            </div>
            {buscandoPersona && <p className="muted" style={{ fontSize: "0.78rem", marginTop: 4 }}>Buscando…</p>}
            {!buscandoPersona && resultadosBusqueda.length > 0 && (
              <div className="tarjeta" style={{ marginTop: 8, padding: 10, display: "flex", flexDirection: "column", gap: 4 }}>
                <p className="muted" style={{ fontSize: "0.78rem", margin: 0 }}>
                  Ya existe en otro equipo — toca para agregarla a {area} también, sin duplicarla:
                </p>
                {resultadosBusqueda.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    className="fila"
                    style={{
                      justifyContent: "flex-start", width: "100%", background: "none",
                      border: "none", borderBottom: "1px solid var(--line)", font: "inherit",
                      color: "inherit", cursor: "pointer", textAlign: "left",
                    }}
                    disabled={vinculando}
                    onClick={() => vincularExistente(p)}
                  >
                    {p.nombre} <span className="muted" style={{ fontSize: "0.75rem", marginLeft: 6 }}>({p.area})</span>
                  </button>
                ))}
              </div>
            )}
          </div>
          <div className="campo">
            <label>Teléfono</label>
            <input name="telefono" />
          </div>
          <div className="campo">
            <label>Correo</label>
            <input name="correo" type="email" />
          </div>
          <div className="campo">
            <label>Fecha de nacimiento (opcional)</label>
            <input name="nacimiento" type="date" />
          </div>
          <div style={{ display: "flex", gap: 10 }}>
            <div className="campo" style={{ flex: 1 }}>
              <label>Años en la iglesia</label>
              <input name="anos_iglesia" type="number" min={0} max={120} />
            </div>
            <div className="campo" style={{ flex: 1 }}>
              <label>Años sirviendo</label>
              <input name="anos_servicio" type="number" min={0} max={120} />
            </div>
          </div>
          <div className="campo">
            <label>Qué hace / rol de servicio (opcional)</label>
            <input name="rol_servicio" placeholder="Ej: Sonido, Cámaras, Bienvenida…" />
          </div>
          <div style={{ display: "flex", gap: 10 }}>
            <div className="campo" style={{ flex: 1 }}>
              <label>Talla polera</label>
              <select name="talla_polera" defaultValue="">
                <option value="">—</option>
                {TALLAS.map((t) => <option key={t} value={t}>{t}</option>)}
              </select>
            </div>
            <div className="campo" style={{ flex: 1 }}>
              <label>Talla polerón</label>
              <select name="talla_poleron" defaultValue="">
                <option value="">—</option>
                {TALLAS.map((t) => <option key={t} value={t}>{t}</option>)}
              </select>
            </div>
          </div>
          <button className="boton" type="submit" disabled={guardando}>
            {guardando ? "Guardando…" : "Agregar"}
          </button>
        </form>
      )}

      {lista?.filter((i) => i.estado === "Activo").length === 0 && (
        <p className="muted">Sin integrantes activos en {area} · {campus}.</p>
      )}
      {lista?.filter((i) => i.estado === "Activo").map((i) => {
        // 17-dic, José (voz): los cuadros aparte "CUMPLEAÑOS PRÓXIMOS" y
        // "QUÉ HACE CADA UNO" arriba de la lista quedaban duplicados (la
        // misma persona aparecía ahí Y en su propia tarjeta) y obligaban a
        // scrollear más. Ahora esa info vive solo DENTRO de la tarjeta de
        // cada persona (se despliega al tocarla), no repetida afuera.
        const diasCumple = i.nacimiento ? diasHastaCumple(i.nacimiento) : null;
        const sub = [
          i.rol_servicio,
          `${i.anos_servicio ?? 0} ${i.anos_servicio === 1 ? "año" : "años"} sirviendo`,
          `${i.anos_iglesia ?? 0} ${i.anos_iglesia === 1 ? "año" : "años"} en la iglesia`,
          i.talla_polera ? `Polera ${i.talla_polera}` : null,
          i.talla_poleron ? `Polerón ${i.talla_poleron}` : null,
          i.profesion ? `Profesión: ${i.profesion}` : null,
          diasCumple != null
            ? `Cumpleaños: ${diasCumple === 0 ? "hoy" : diasCumple === 1 ? "mañana" : `en ${diasCumple} días`}`
            : null,
        ].filter(Boolean).join(" · ");
        const botonCompacto: CSSProperties = {
          width: "auto", padding: "7px 12px", fontSize: "0.8rem", fontWeight: 500,
        };
        return (
        // 16-dic, José (voz): con 30 integrantes, tener todas las tarjetas
        // siempre desplegadas obliga a scrollear mucho — ahora cada persona
        // parte colapsada (solo foto + nombre) y se despliega al tocarla.
        <details key={i.id} className="fila" style={{ flexDirection: "column", alignItems: "stretch", gap: 8 }}>
          <summary style={{ display: "flex", gap: 10, alignItems: "center", cursor: "pointer" }}>
            <AvatarIntegrante nombre={i.nombre} foto={i.foto_url} />
            <span>
              {i.nombre}
              {i.es_extra && (
                <span
                  className="chip"
                  style={{ marginLeft: 8, fontSize: "0.72rem", padding: "2px 8px", minHeight: "auto", verticalAlign: "middle" }}
                >
                  Equipo adicional · principal: {i.area}
                </span>
              )}
            </span>
          </summary>
          <div style={{ display: "flex", flexDirection: "column", gap: 8, paddingTop: 8 }}>
            <div>
              <div className="muted" style={{ fontSize: "0.78rem" }}>{sub}</div>
              {(i.telefono || i.correo) && <div className="muted" style={{ fontSize: "0.76rem" }}>{i.telefono || i.correo}</div>}
              {i.equipos_extra.length > 0 && (
                <div className="muted" style={{ fontSize: "0.76rem" }}>También sirve en: {i.equipos_extra.join(", ")}</div>
              )}
            </div>
            <span style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
              <button
                className="boton-secundario"
                style={botonCompacto}
                onClick={() => setEditando(editando?.id === i.id ? null : i)}
              >
                {editando?.id === i.id ? "Cerrar" : "Editar"}
              </button>
              <button
                className="boton-secundario"
                style={botonCompacto}
                onClick={() => { setErrorMerch(null); setPidiendoMerch(pidiendoMerch === i.id ? null : i.id); }}
              >
                {pidiendoMerch === i.id ? "Cerrar" : "Pedir polera"}
              </button>
              {!bajasPendientes.has(i.id) && (
                <button
                  className="boton-peligro"
                  style={botonCompacto}
                  onClick={() => setPidiendoBaja(pidiendoBaja === i.id ? null : i.id)}
                >
                  Dar de baja
                </button>
              )}
            </span>
          </div>
          {bajasPendientes.has(i.id) && (
            <p className="muted" style={{ fontSize: "0.78rem", margin: "-6px 0 10px" }}>
              Solicitud de baja pendiente de aprobación.
            </p>
          )}
          {pidiendoMerch === i.id && (
            <form
              className="tarjeta"
              style={{ display: "flex", flexDirection: "column", gap: 10, marginBottom: 10 }}
              action={(fd) => pedirMerch(i, fd)}
            >
              {errorMerch && <p className="aviso">{errorMerch}</p>}
              <div style={{ display: "flex", gap: 10 }}>
                <div className="campo" style={{ flex: 1 }}>
                  <label>Prenda</label>
                  <select name="tipo" defaultValue="Polera">
                    <option value="Polera">Polera</option>
                    <option value="Polerón">Polerón</option>
                  </select>
                </div>
                <div className="campo" style={{ flex: 1 }}>
                  <label>Talla</label>
                  <select name="talla" defaultValue={i.talla_polera ?? i.talla_poleron ?? "M"}>
                    {TALLAS.map((t) => <option key={t} value={t}>{t}</option>)}
                  </select>
                </div>
                <div className="campo" style={{ width: 80 }}>
                  <label>Cant.</label>
                  <input name="cantidad" type="number" min={1} max={50} defaultValue={1} />
                </div>
              </div>
              <div className="campo">
                <label>Cómo se pagó</label>
                <select name="metodo_pago" defaultValue="Efectivo">
                  <option value="Efectivo">Efectivo</option>
                  <option value="Transferencia">Transferencia</option>
                </select>
              </div>
              <div className="campo">
                <label>Comprobante de pago (foto, opcional)</label>
                <input name="comprobante" type="file" accept="image/*" capture="environment" />
              </div>
              <button className="boton" type="submit" disabled={enviandoMerch}>
                {enviandoMerch ? "Enviando…" : "Enviar solicitud a Merch"}
              </button>
            </form>
          )}
          {pidiendoBaja === i.id && (
            <form
              className="tarjeta"
              style={{ display: "flex", flexDirection: "column", gap: 10, marginBottom: 10 }}
              action={(fd) => solicitarBaja(i, String(fd.get("motivo") ?? ""))}
            >
              <div className="campo">
                <label>Motivo de la baja</label>
                <input name="motivo" required autoFocus />
              </div>
              <button className="boton-peligro" type="submit" disabled={enviandoBaja}>
                {enviandoBaja ? "Enviando…" : "Enviar solicitud"}
              </button>
            </form>
          )}
          {editando?.id === i.id && (
            <form className="tarjeta" action={(fd) => guardarEdicion(fd)} style={{ display: "flex", flexDirection: "column", gap: 10, marginBottom: 10 }}>
              <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
                <AvatarIntegrante nombre={i.nombre} foto={i.foto_url} size={56} />
                <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                  <label className="boton-secundario" style={{ display: "inline-block", width: "auto", fontSize: "0.8rem", cursor: "pointer" }}>
                    {subiendoFoto === i.id ? "Subiendo…" : i.foto_url ? "Cambiar foto" : "Agregar foto"}
                    <input
                      type="file"
                      accept="image/*"
                      disabled={subiendoFoto === i.id}
                      style={{ display: "none" }}
                      onChange={(e) => { const f = e.target.files?.[0]; if (f) subirFotoIntegrante(i.id, f); e.target.value = ""; }}
                    />
                  </label>
                  {i.foto_url && (
                    <button
                      type="button"
                      className="boton-peligro"
                      style={{ width: "auto", fontSize: "0.8rem" }}
                      disabled={subiendoFoto === i.id}
                      onClick={() => quitarFotoIntegrante(i.id)}
                    >
                      Quitar foto
                    </button>
                  )}
                </div>
              </div>
              {errorFoto && <p className="aviso" style={{ margin: 0 }}>{errorFoto}</p>}
              <div className="campo">
                <label>Nombre</label>
                <input name="nombre" defaultValue={i.nombre} required />
              </div>
              <div className="campo">
                <label>Teléfono</label>
                <input name="telefono" defaultValue={i.telefono ?? ""} />
              </div>
              <div className="campo">
                <label>Correo</label>
                <input name="correo" type="email" defaultValue={i.correo ?? ""} />
              </div>
              <div className="campo">
                <label>Área</label>
                <select name="area" defaultValue={i.area}>
                  {AREAS.map((a) => <option key={a} value={a}>{a}</option>)}
                </select>
              </div>
              <div className="campo">
                <label>También sirve en (equipos adicionales)</label>
                <div className="chips">
                  {AREAS.filter((a) => a !== i.area).map((a) => (
                    <label
                      key={a}
                      className="chip"
                      style={{ display: "inline-flex", alignItems: "center", gap: 6, cursor: "pointer" }}
                    >
                      <input
                        type="checkbox"
                        name="equipos_extra"
                        value={a}
                        defaultChecked={i.equipos_extra.includes(a)}
                        style={{ margin: 0 }}
                      />
                      {a}
                    </label>
                  ))}
                </div>
              </div>
              <div className="campo">
                <label>Fecha de nacimiento (opcional)</label>
                <input name="nacimiento" type="date" defaultValue={i.nacimiento ?? ""} />
              </div>
              <div style={{ display: "flex", gap: 10 }}>
                <div className="campo" style={{ flex: 1 }}>
                  <label>Años en la iglesia</label>
                  <input name="anos_iglesia" type="number" min={0} max={120} defaultValue={i.anos_iglesia ?? ""} />
                </div>
                <div className="campo" style={{ flex: 1 }}>
                  <label>Años sirviendo</label>
                  <input name="anos_servicio" type="number" min={0} max={120} defaultValue={i.anos_servicio ?? ""} />
                </div>
              </div>
              <div className="campo">
                <label>Qué hace / rol de servicio (opcional)</label>
                <input name="rol_servicio" defaultValue={i.rol_servicio ?? ""} placeholder="Ej: Sonido, Cámaras, Bienvenida…" />
              </div>
              <div style={{ display: "flex", gap: 10 }}>
                <div className="campo" style={{ flex: 1 }}>
                  <label>Talla polera</label>
                  <select name="talla_polera" defaultValue={i.talla_polera ?? ""}>
                    <option value="">—</option>
                    {TALLAS.map((t) => <option key={t} value={t}>{t}</option>)}
                  </select>
                </div>
                <div className="campo" style={{ flex: 1 }}>
                  <label>Talla polerón</label>
                  <select name="talla_poleron" defaultValue={i.talla_poleron ?? ""}>
                    <option value="">—</option>
                    {TALLAS.map((t) => <option key={t} value={t}>{t}</option>)}
                  </select>
                </div>
              </div>
              <button className="boton" type="submit" disabled={guardandoEdit}>
                {guardandoEdit ? "Guardando…" : "Guardar cambios"}
              </button>
            </form>
          )}
        </details>
        );
      })}
        </div>
      </details>
    </div>
  );
}
