import type { Database } from "./supabase/types";

type Rol = Database["public"]["Enums"]["rol_t"];
export type Area = Database["public"]["Enums"]["area_t"];

export const FONDO_AREAS: Area[] = ["Kids", "Tweens", "Técnica", "Worship", "Conexión", "Voluntariado"];

export type PerfilVisibilidad = {
  roles: Rol[];
  areas: Area[];
  sirve: Area[];
  modulos_on: string[];
  modulos_off: string[];
};

export function tiene(p: PerfilVisibilidad, r: Rol) {
  return p.roles.includes(r);
}
export function esPastorC(p: PerfilVisibilidad) {
  return tiene(p, "Pastor de campus") || tiene(p, "Pastor") || tiene(p, "Pastor principal");
}
export function esAlto(p: PerfilVisibilidad) {
  return esPastorC(p) || tiene(p, "Ministro");
}
export function esFin(p: PerfilVisibilidad) {
  return esAlto(p) || tiene(p, "Administrador");
}
/** Quién llena Reporte/Checklist/Aportes de un encuentro puntual: la
 * herramienta de quien administra esa semana. Un rol alto (Ministro) o
 * Administrador la tiene siempre; un Pastor/Pastor de campus/Pastor
 * principal SOLO si además tiene Administrador — sin ese rol no es quien
 * administra el encuentro ese día, así que no corresponde mostrársela
 * (José: "pastor principal no tiene administración... por lo cual no le
 * debería aparecer... solo afectaría cuando el pastor tenga administración"). */
export function puedeLlenarEncuentro(p: PerfilVisibilidad) {
  if (esPastorC(p)) return tiene(p, "Administrador");
  return esFin(p);
}
export function esPanorama(p: PerfilVisibilidad) {
  return esPastorC(p) || tiene(p, "Admin app");
}
/** Cualquiera que lidere un área (sea o no el responsable) — uso general,
 * de cara al roster: sigue mostrándose como "Líder" para todos. */
export function esLider(p: PerfilVisibilidad) {
  return tiene(p, "Líder") || tiene(p, "Líder responsable");
}
/** Dentro de un área puede haber varios "Líder", pero solo UNO es el
 * "Líder responsable" (fondos, estadísticas) — el resto de los líderes de
 * esa área quedan con la misma visibilidad que quien solo sirve ahí. Esta
 * distinción es de uso interno; en pantalla nunca se muestra "Líder
 * responsable", siempre "Líder". */
export function esResponsable(p: PerfilVisibilidad) {
  return tiene(p, "Líder responsable");
}
export function esConex(p: PerfilVisibilidad) {
  return p.areas.includes("Conexión") || p.sirve.includes("Conexión");
}
/** 29-dic, José (voz): "ni Twin ni Kit pueden ver [la ficha]... conexión sí
 * ve la ficha, pero solo visualización" — la restricción es puntual a
 * quien lidera ÚNICAMENTE Kids y/o Tweens (y nada más), no a "cualquier
 * líder". Un líder de otra área (Conexión, Voluntariado, etc.), un Pastor/
 * Admin app o quien tiene puede_publicar_fichas siempre ve la ficha
 * completa; solo publicarla queda aparte (puede_publicar_fichas). Usado
 * tanto en /equipos (link "Ver ficha completa") como en /equipos/ficha
 * (qué se muestra) — deben coincidir siempre. */
export const AREAS_SIN_VISUALIZACION_FICHA: Area[] = ["Kids", "Tweens"];
export function esSoloLiderDeAreasSinVisualizacionFicha(p: PerfilVisibilidad) {
  if (esPastorC(p) || tiene(p, "Admin app")) return false;
  if (!esLider(p)) return false;
  if (p.areas.length === 0) return false;
  return p.areas.every((a) => AREAS_SIN_VISUALIZACION_FICHA.includes(a));
}
export function fondosMios(p: PerfilVisibilidad): Area[] {
  if (esPastorC(p)) return FONDO_AREAS.slice();
  if (esResponsable(p)) return p.areas.filter((a) => (FONDO_AREAS as string[]).includes(a));
  return [];
}
export function puedeSoporte(p: PerfilVisibilidad) {
  return tiene(p, "Admin app") || tiene(p, "Pastor de campus") || tiene(p, "Pastor");
}
export function esAppAdmin(p: PerfilVisibilidad) {
  return tiene(p, "Admin app");
}
/** puedeVerEquipo: a quién le muestra Inicio la tarjeta "Tu equipo" — el
 * "Líder responsable" que no sea además un rol alto (ese ve el panel
 * completo en Estadísticas/Panorama, no esta tarjeta resumida). Un
 * co-líder que no es el responsable no ve esta tarjeta — solo tiene la
 * visibilidad de "Mi equipo" (roster), igual que un voluntario. */
export function puedeVerEquipo(p: PerfilVisibilidad) {
  return esResponsable(p) && !esAlto(p);
}

/**
 * Puerto 1:1 de tabsPorRol() del client.js viejo: qué módulos ve cada
 * persona por defecto según su rol, combinado con las excepciones
 * explícitas que un Admin app haya guardado en perfiles.modulos_on/off
 * (pantalla /perfiles → "Módulos"). Antes esto no existía: el menú era el
 * mismo para todos sin importar lo que el admin activara/desactivara ahí.
 */
export function modulosVisibles(p: PerfilVisibilidad): Set<string> {
  const t = new Set<string>(["inicio"]);
  if (esPanorama(p)) { t.add("panorama"); t.add("stats"); }
  if (esFin(p)) { t.add("aportes"); t.add("reporte"); }
  // Antes se excluía a quien además fuera esFin() (Administrador/Ministro/
  // Pastor), asumiendo que ese rol siempre reemplaza el liderazgo de un
  // equipo propio — pero alguien puede ser Líder de un área (areas no
  // vacío) Y Administrador/Admin app a la vez (p. ej. el admin de la app
  // que también lidera Voluntariado): a esa persona sí hay que mostrarle
  // su equipo suelto en el menú, no solo escondido dentro de Administración.
  if (esLider(p)) { t.add("equipo"); t.add("asistencia"); }
  // Quien no lidera pero sirve o forma parte de algún equipo (areas/sirve)
  // igual entra a "Mi equipo" — ahí ve, por cada equipo del que forma
  // parte, a sus compañeros (vista de solo lectura, sin gestión).
  else if (!esFin(p) && (p.areas.length > 0 || p.sirve.length > 0)) t.add("equipo");
  if (esConex(p) && !esFin(p)) t.add("visitas");
  if (tiene(p, "Admin app")) t.add("solicitudes");
  if (fondosMios(p).length && !esFin(p)) t.add("fondo");
  if (esPastorC(p) || tiene(p, "Ministro") || tiene(p, "Administrador")) t.add("administracion");
  if (esLider(p) && !esPanorama(p) && !esFin(p)) t.add("equipostats");
  // Reuniones: incondicional para cualquier rol (José, 28-dic, llamada de
  // voz: en "Más" el voluntario raso sí debe ver Reuniones, junto a Mi
  // perfil/Cumpleaños/Notificaciones/Ayuda — revierte el cambio de más
  // temprano ese mismo día que lo sacaba para quien no lidera/administra).
  t.add("reuniones");
  t.add("miperfil");
  if (puedeSoporte(p)) t.add("soporte");
  // Notificaciones: José (28-dic, voz) la pidió también para el voluntario
  // raso en "Más" — incondicional, igual que Mi perfil/Cumpleaños.
  t.add("notificaciones");
  // Ayuda: versión simple del formulario "cuéntanos qué pasa", para
  // cualquiera que NO tenga ya el panel completo de "soporte" (ese sí
  // incluye pedir/resolver ayuda de terceros) — así nadie ve las dos a la
  // vez (José, 28-dic, voz: "Ayuda" en vez de "Soporte" para el voluntario).
  if (!puedeSoporte(p)) t.add("ayuda");
  t.add("cumples");

  for (const k of p.modulos_off ?? []) if (k !== "inicio") t.delete(k);
  for (const k of p.modulos_on ?? []) t.add(k);
  return t;
}

/** Mismo orden de pintarBottomNav() del client.js viejo: de todo lo que
 * esta persona tiene visible, los primeros 4 (según esta prioridad) van
 * sueltos en la barra inferior junto a Inicio; el resto queda detrás de
 * "Más". Antes la barra era fija (Inicio/Soporte/Bajas/Panorama/
 * Cumpleaños para todos) sin importar el rol — acá cada persona ve una
 * barra distinta, como en la app vieja.
 *
 * "finanzas" e "informe" (claves de MODULOS_APP en modulosApp.ts, las que
 * un Admin app puede prender/apagar por persona en /perfiles) quedan
 * fuera a propósito: CLAVE_A_MODULO_APP no tiene ningún tile cuyo valor
 * sea "finanzas" ni "informe" (el tile real de Finanzas usa la clave
 * vieja "reporte", ya listada), así que si entraban acá competían por uno
 * de los 4 lugares sin llevar a ninguna pantalla — eso era lo que dejaba
 * la barra con menos de 4 accesos para una cuenta con esos módulos
 * prendidos manualmente. */
const PRIORIDAD_NAV = [
  "reporte", "aportes", "fondo", "asistencia", "equipo",
  "soporte", "visitas", "solicitudes", "panorama", "equipostats", "cumples",
  "reuniones", "miperfil",
] as const;

/** Las 4 claves (de la lista vieja) que van sueltas en la barra inferior,
 * en orden de prioridad — el resto de lo visible queda detrás de "Más".
 * "reporte"/"aportes" nunca van sueltas acá, para nadie (ni Pastor con
 * Administrador): viven siempre y solo dentro de Administración. */
export function clavesPrincipalesNav(p: PerfilVisibilidad): string[] {
  const visibles = [...modulosVisibles(p)].filter(
    (k) => k !== "inicio" && k !== "aportes" && k !== "reporte"
  );
  visibles.sort((a, b) => {
    const ia = PRIORIDAD_NAV.indexOf(a as (typeof PRIORIDAD_NAV)[number]);
    const ib = PRIORIDAD_NAV.indexOf(b as (typeof PRIORIDAD_NAV)[number]);
    return (ia < 0 ? 99 : ia) - (ib < 0 ? 99 : ib);
  });
  return visibles.slice(0, 4);
}

/** De las claves de MODULOS_APP (la lista vieja) a las claves de nuestro
 * src/lib/modulos.ts (los tiles/rutas reales de esta migración). */
export const CLAVE_A_MODULO_APP: Record<string, string> = {
  panorama: "panorama",
  cumpleanos: "cumples",
  fondos: "fondo",
  finanzas: "reporte",
  aportes: "aportes",
  equipos: "equipo",
  asistencia: "asistencia",
  visitas: "visitas",
  bajas: "solicitudes",
  soporte: "soporte",
  ayuda: "ayuda",
  notificaciones: "notificaciones",
  reuniones: "reuniones",
  perfil: "miperfil",
  estadisticas: "equipostats",
  administracion: "administracion",
};

/**
 * Puerto de ADMIN_SUBNAV + adminSubnavPara() del client.js viejo, con un
 * ajuste pedido por José: los roles suman, no reemplazan — si alguien pasa
 * a Pastor pero sigue siendo Administrador, el perfil se AMPLÍA (ve
 * también lo de Pastor), nunca se le quita la herramienta de administrar
 * el encuentro que ya tenía. Por eso Reporte/Checklist/Aportes ahora usan
 * puedeLlenarEncuentro(): para un Pastor/Pastor de campus/Pastor principal
 * SIN Administrador siguen ocultos (Pastor principal, por ejemplo, no
 * administra el encuentro), pero para uno CON Administrador se muestran
 * igual que a cualquier Ministro/Administrador — Administración semanal/
 * Fondos/Reportes/Fechas de encuentro siguen siendo exclusivos de
 * Pastor/Pastor de campus/Pastor principal. El campus en esta migración ya
 * es el `campusActivo` global (el selector del header), no uno propio de
 * esta pantalla.
 */
export function adminSubnav(p: PerfilVisibilidad, campus: "Punta Arenas" | "Puerto Natales"): { clave: string; label: string; href: string }[] {
  const items: { clave: string; label: string; href: string; ok: boolean }[] = [
    { clave: "administracion-semanal", label: "Administración semanal", href: "/administracion-semanal", ok: esPastorC(p) },
    { clave: "fondos", label: "Fondos", href: "/fondos", ok: esPastorC(p) },
    { clave: "reportes", label: "Reportes", href: "/finanzas", ok: esPastorC(p) },
    { clave: "fechas", label: "Fechas de encuentro", href: "/fechas-encuentro", ok: esPastorC(p) && campus === "Puerto Natales" },
    { clave: "equipo", label: "Mi equipo", href: "/equipos", ok: esFin(p) && (esAlto(p) || esLider(p)) },
    { clave: "asistencia", label: "Asistencia", href: "/asistencia", ok: esFin(p) && (esAlto(p) || esLider(p)) },
    { clave: "fondo", label: "Fondo de equipo", href: "/fondos", ok: !esPastorC(p) && esFin(p) && fondosMios(p).length > 0 },
    { clave: "visitas", label: "Conexión", href: "/visitas", ok: esFin(p) && (esAlto(p) || tiene(p, "Administrador") || esConex(p)) },
    { clave: "solicitudes", label: "Bajas", href: "/bajas", ok: esFin(p) && !esAppAdmin(p) },
    { clave: "equipostats", label: "Estadísticas", href: "/estadisticas", ok: esFin(p) && esLider(p) && !esPanorama(p) },
    { clave: "reporte", label: "Reporte", href: "/encuentros", ok: puedeLlenarEncuentro(p) },
    { clave: "aportes", label: "Aportes", href: "/encuentros/aportes", ok: puedeLlenarEncuentro(p) },
    { clave: "checklist", label: "Checklist", href: "/encuentros/checklist", ok: puedeLlenarEncuentro(p) },
    // Aporte anual, separado de los Aportes de un encuentro puntual — mismo
    // gate que "aportes"/"reporte"/"checklist".
    { clave: "amor", label: "Amor por la Casa", href: "/amor-por-la-casa", ok: puedeLlenarEncuentro(p) },
  ];
  return items.filter((x) => x.ok);
}
