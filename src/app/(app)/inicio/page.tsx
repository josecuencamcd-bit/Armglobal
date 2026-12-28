"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Image from "next/image";
import { useCampus } from "@/lib/campus-context";
import { SERVICIO_DE_ENCUENTRO } from "@/lib/disponibilidad";
import { esFin, puedeSoporte, type PerfilVisibilidad } from "@/lib/visibilidad-modulos";
import { Icono } from "@/lib/iconos";
import { peso } from "@/lib/grafico-linea";
import { estacionDe } from "@/lib/estaciones";

/** Reemplaza vInicio() de Code.gs. A pedido de José (27-11), Home quedó
 * reducido a lo informativo/accionable: saludo + cumpleaños del día (ícono
 * en la esquina), acceso a Merch, pendientes y el aviso de administración
 * semanal — Fondo, Mi equipo (estadísticas) y Administración se sacaron de
 * acá (quedan solo en la barra de abajo / "Más"), para no repetir accesos
 * en dos lugares distintos. */
const TIPOS_AYUDA = ["Algo no funciona", "No entiendo cómo usarlo", "Falta un dato", "Otro"];

/** Lunes ISO de la semana que contiene `fecha` (mismo criterio que
 * lunesDe_ en Code.gs / administracion-semanal/page.tsx). */
function lunesDe(fecha: Date): string {
  const d = new Date(fecha);
  const dia = (d.getDay() + 6) % 7; // 0 = lunes
  d.setDate(d.getDate() - dia);
  return d.toISOString().slice(0, 10);
}

type MiAdministracion = { semana: string; campus: string };
type Avisos = {
  encuentros: { campus: string; encuentro: string; fecha: string; key: string }[];
  notas: { campus: string; area: string; fecha: string; key: string }[];
  cierres: { campus: string; area: string; mes: string }[];
  autorizaciones: number;
  total: number;
};
type Cumple = { nombre: string; area: string; campus: string; mes: number; dia: number; edad: number; anos_iglesia: number | null; foto_url: string | null; hoy: boolean; faltan: number | null };
const MESES_LARGO = [
  "enero", "febrero", "marzo", "abril", "mayo", "junio",
  "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre",
];
const MESES_CORTO = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];

function iniciales(nombre: string): string {
  const partes = nombre.trim().split(/\s+/);
  return ((partes[0]?.[0] ?? "") + (partes[1]?.[0] ?? "")).toUpperCase();
}
type Proximo = { encuentro: string; fecha: string; hoy: boolean } | null;
type ProductoMerch = { id: string; nombre: string; precio: number; foto: string | null; campus?: string };

function mesTitulo(mes: string): string {
  const [y, m] = mes.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, 1)).toLocaleDateString("es-CL", { month: "long", year: "numeric", timeZone: "UTC" });
}

/** "jueves 4 de diciembre" — para la tarjeta de Próximo encuentro. */
function fechaLarga(fecha: string): string {
  const [y, m, d] = fecha.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString("es-CL", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" });
}

export default function InicioPage() {
  const router = useRouter();
  const [nombre, setNombre] = useState("");
  const { campusActivo } = useCampus();
  const [perfil, setPerfil] = useState<PerfilVisibilidad | null>(null);
  const [miAdministracion, setMiAdministracion] = useState<MiAdministracion | null | undefined>(undefined);
  const [avisos, setAvisos] = useState<Avisos | null>(null);
  const [proximo, setProximo] = useState<Proximo>(null);
  const [fichaDisponible, setFichaDisponible] = useState<{ servicio: string; fecha: string } | null>(null);
  const [cumplesHoy, setCumplesHoy] = useState<Cumple[]>([]);
  const [proximoCumple, setProximoCumple] = useState<Cumple | null>(null);
  const [proximosCumples, setProximosCumples] = useState<Cumple[]>([]);
  const [cumpleSeleccionado, setCumpleSeleccionado] = useState<Cumple | null>(null);
  const [productoMerch, setProductoMerch] = useState<ProductoMerch | null>(null);
  const [ayudaAbierta, setAyudaAbierta] = useState(false);
  const [ayudaTipo, setAyudaTipo] = useState(TIPOS_AYUDA[0]);
  const [ayudaMensaje, setAyudaMensaje] = useState("");
  const [ayudaEnviando, setAyudaEnviando] = useState(false);
  const [ayudaOk, setAyudaOk] = useState(false);

  useEffect(() => {
    let cancelado = false;
    (async () => {
      // Antes esto leía directo de Supabase con el usuario REAL de la
      // sesión — si había una "vista como X" activa, Inicio decidía qué
      // tarjetas mostrar (Tu equipo, Administración, etc.) según quien
      // administra la vista, no según X. /api/perfil ya resuelve esto
      // (identidadActuante), igual que el resto de la app.
      const res = await fetch("/api/perfil");
      const json = await res.json();
      if (cancelado || !json.ok) return;
      setNombre(json.data.nombre.split(" ")[0]);
      setPerfil(json.data as unknown as PerfilVisibilidad);
    })();
    return () => {
      cancelado = true;
    };
  }, []);

  useEffect(() => {
    let cancelado = false;
    (async () => {
      const res = await fetch("/api/administracion-semanal/mias");
      const json = await res.json();
      if (cancelado) return;
      if (!json.ok) { setMiAdministracion(null); return; }
      const semanaActual = lunesDe(new Date());
      const match = (json.data as MiAdministracion[]).find((t) => t.semana === semanaActual && t.campus === campusActivo);
      setMiAdministracion(match ?? null);
    })();
    return () => {
      cancelado = true;
    };
  }, [campusActivo]);

  useEffect(() => {
    fetch("/api/avisos").then((r) => r.json()).then((json) => { if (json.ok) setAvisos(json.data); });
    fetch("/api/proximo-encuentro").then((r) => r.json()).then((json) => { if (json.ok) setProximo(json.data); });

    // ?todo=1 trae todo el año ordenado por cercanía (lista[0] es el/la
    // próxima persona en cumplir, sea hoy o en N días) — José: "quién es
    // la siguiente persona" y, cuando llegue su día, que muestre a esa
    // persona cumpliendo hoy.
    fetch("/api/cumpleanos?todo=1").then((r) => r.json()).then((json) => {
      if (!json.ok) return;
      const lista = json.data.lista as Cumple[];
      setCumplesHoy(lista.filter((p) => p.hoy));
      setProximoCumple(lista[0] ?? null);
      // Tira horizontal "Próximos cumpleaños" (estilo referencia de José,
      // 28-nov) — los que faltan, sin repetir a quien ya sale en el banner
      // grande de "hoy".
      setProximosCumples(lista.filter((p) => !p.hoy).slice(0, 8));
    });
  }, []);

  // José, 28-dic (voz): debajo de "Próximo encuentro" debe salir "Ver tu
  // ficha" SOLO cuando ese servicio ya quedó publicado (ficha_cabecera.
  // cerrada) — antes la ficha de servicio vivía solo en "Mi equipo" (quitado
  // de ahí, ver vista-miembro.tsx) y nadie se enteraba cuando estaba lista.
  useEffect(() => {
    if (!proximo || !campusActivo) { setFichaDisponible(null); return; }
    const servicio = SERVICIO_DE_ENCUENTRO[proximo.encuentro];
    if (!servicio) { setFichaDisponible(null); return; }
    let cancelado = false;
    fetch(`/api/ficha-cabecera?servicio=${encodeURIComponent(servicio)}&fecha=${encodeURIComponent(proximo.fecha)}&campus=${encodeURIComponent(campusActivo)}`)
      .then((r) => r.json())
      .then((json) => {
        if (cancelado) return;
        setFichaDisponible(json.ok && json.data.cabecera?.cerrada ? { servicio, fecha: proximo.fecha } : null);
      })
      .catch(() => { if (!cancelado) setFichaDisponible(null); });
    return () => { cancelado = true; };
  }, [proximo, campusActivo]);

  useEffect(() => {
    if (!campusActivo) return;
    // El sorteo del producto destacado (29-nov: "cada cierto tiempo") ya
    // lo hace la base en una sola fila (merch_producto_destacado) — antes
    // esto traía TODO el catálogo activo con TODAS sus fotos en base64
    // solo para elegir y mostrar una (1-dic, José: "mayor fluidez").
    fetch(`/api/merch/productos/destacado?campus=${encodeURIComponent(campusActivo)}`)
      .then((r) => r.json())
      .then((json) => setProductoMerch(json.ok ? json.data : null));
  }, [campusActivo]);

  async function enviarAyuda() {
    if (!ayudaMensaje.trim()) return;
    setAyudaEnviando(true);
    try {
      const res = await fetch("/api/ayuda", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ tipo: ayudaTipo, mensaje: ayudaMensaje.trim().slice(0, 300) }),
      });
      const json = await res.json();
      if (json.ok) {
        setAyudaOk(true);
        setAyudaMensaje("");
        setTimeout(() => { setAyudaAbierta(false); setAyudaOk(false); }, 1600);
      }
    } finally {
      setAyudaEnviando(false);
    }
  }

  const mostrarCampus = perfil ? !esFin(perfil) : false;
  const mostrarSoporte = perfil ? puedeSoporte(perfil) : false;
  const totalAvisos = (avisos?.encuentros.length ?? 0) + (avisos?.notas.length ?? 0) + (avisos?.cierres.length ?? 0) + (avisos?.autorizaciones ? 1 : 0);

  // Días que faltan para el próximo encuentro (solo para mostrar la cuenta
  // regresiva en la tarjeta destacada; no cambia ninguna lógica).
  const diasProximo = (() => {
    if (!proximo) return null;
    const [y, m, d] = proximo.fecha.split("-").map(Number);
    const hoy = new Date();
    const a = Date.UTC(hoy.getFullYear(), hoy.getMonth(), hoy.getDate());
    return Math.round((Date.UTC(y, m - 1, d) - a) / 86400000);
  })();
  const partesProximo = proximo
    ? (() => {
        const [y, m, d] = proximo.fecha.split("-").map(Number);
        const f = new Date(Date.UTC(y, m - 1, d));
        return {
          dia: d,
          mes: f.toLocaleDateString("es-CL", { month: "short", timeZone: "UTC" }).replace(".", ""),
          semana: f.toLocaleDateString("es-CL", { weekday: "long", timeZone: "UTC" }),
        };
      })()
    : null;
  const hoyTexto = new Date().toLocaleDateString("es-CL", { weekday: "long", day: "numeric", month: "long" });

  return (
    <div className="contenedor inicio-v3" style={{ paddingTop: 20 }}>
      <div className="ini-head">
        <div style={{ minWidth: 0 }}>
          <p className="ini-fecha">{hoyTexto}</p>
          <h1 className="ini-hola">
            Hola{nombre ? <>, <span>{nombre}</span></> : ""}
          </h1>
          {mostrarCampus && (
            <span className="ini-campus"><i /> Campus {campusActivo}</span>
          )}
        </div>
        <div className="ini-head-acciones">
          {mostrarSoporte && (
            <button onClick={() => router.push("/soporte")} className="ini-icono-btn" aria-label="Soporte" title="Soporte">
              <span aria-hidden>⚙</span>
              {!!avisos?.autorizaciones && <span className="nb">{avisos.autorizaciones}</span>}
            </button>
          )}
          <button onClick={() => setAyudaAbierta((v) => !v)} className="ini-icono-btn" aria-label="Ayuda" title="Ayuda" aria-pressed={ayudaAbierta}>
            <span aria-hidden>?</span>
          </button>
        </div>
      </div>

      {ayudaAbierta && (
        <div className="tarjeta" style={{ marginBottom: 14 }}>
          {ayudaOk ? (
            <p className="ok" style={{ margin: 0 }}>Mensaje enviado. Gracias por avisar.</p>
          ) : (
            <>
              <p className="ini-sec-tit" style={{ marginTop: 0 }}>Cuéntanos qué pasa</p>
              <div className="campo">
                <select value={ayudaTipo} onChange={(e) => setAyudaTipo(e.target.value)}>
                  {TIPOS_AYUDA.map((t) => <option key={t} value={t}>{t}</option>)}
                </select>
              </div>
              <div className="campo">
                <textarea
                  rows={3}
                  maxLength={300}
                  value={ayudaMensaje}
                  onChange={(e) => setAyudaMensaje(e.target.value)}
                  placeholder="Cuéntanos con el mayor detalle posible…"
                />
              </div>
              <button className="boton" disabled={ayudaEnviando || !ayudaMensaje.trim()} onClick={enviarAyuda}>
                {ayudaEnviando ? "Enviando…" : "Enviar"}
              </button>
            </>
          )}
        </div>
      )}

      {cumplesHoy.length > 0 && (
        <button type="button" onClick={() => setCumpleSeleccionado(cumplesHoy[0])} className="home-birthday-card" style={{ width: "100%", marginBottom: 16 }}>
          <span className="home-birthday-foto">
            {cumplesHoy[0].foto_url ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={cumplesHoy[0].foto_url} alt="" />
            ) : (
              <span className="home-birthday-ic">🎂</span>
            )}
          </span>
          <div style={{ minWidth: 0, textAlign: "left" }}>
            <small className="ini-kicker">Cumpleaños de hoy</small>
            <b>¡Feliz cumpleaños, {cumplesHoy[0].nombre.split(" ")[0]}!</b>
            <small style={{ display: "block" }}>
              Sirve en {cumplesHoy[0].area}
              {cumplesHoy.length > 1 ? ` · +${cumplesHoy.length - 1} más hoy` : ""}
            </small>
          </div>
          <span className="ini-chev" aria-hidden>›</span>
        </button>
      )}

      {/* Próximo encuentro: pieza protagonista, con fecha grande y cuenta
       * regresiva. Mismo destino y misma condición de antes. */}
      <button
        type="button"
        onClick={() => router.push(proximo ? "/encuentros" : "/merch")}
        className="ini-encuentro"
        disabled={!proximo}
      >
        <span className="ini-encuentro-fecha">
          {partesProximo ? (
            <>
              <b>{partesProximo.dia}</b>
              <small>{partesProximo.mes}</small>
            </>
          ) : (
            <b>—</b>
          )}
        </span>
        <span className="ini-encuentro-info">
          <small className="ini-kicker">Próximo encuentro</small>
          <b>{proximo ? proximo.encuentro : "Nada agendado"}</b>
          {proximo && (
            <span className="ini-encuentro-meta">
              <span className={`ini-pill${proximo.hoy ? " vivo" : ""}`}>
                {proximo.hoy ? "Hoy" : diasProximo === 1 ? "Mañana" : diasProximo != null && diasProximo > 0 ? `En ${diasProximo} días` : fechaLarga(proximo.fecha)}
              </span>
              <span className="muted">{partesProximo?.semana}</span>
            </span>
          )}
        </span>
        {proximo && <span className="ini-chev" aria-hidden>›</span>}
      </button>
      {fichaDisponible && (
        <button
          type="button"
          onClick={() => router.push(`/equipos/ficha?servicio=${encodeURIComponent(fichaDisponible.servicio)}&fecha=${encodeURIComponent(fichaDisponible.fecha)}`)}
          style={{
            display: "block", margin: "-10px 0 14px", background: "none", border: "none", padding: "0 2px",
            color: "var(--accent, #3b82f6)", fontSize: "0.78rem", cursor: "pointer", textAlign: "left",
          }}
        >
          Ver tu ficha
        </button>
      )}

      {/* Merch: tarjeta vertical tipo producto — la foto manda arriba,
       * el precio y el nombre van abajo como en una vitrina. */}
      <button type="button" onClick={() => router.push("/merch")} className="ini-tile ini-merch-v">
        <span className="ini-merch-v-foto">
          {productoMerch?.foto ? (
            <Image src={productoMerch.foto} alt="" fill sizes="(max-width: 600px) 100vw, 420px" className="ini-merch-img" />
          ) : (
            <span className="ini-tile-ic" style={{ fontSize: "1.8rem" }}>🛍️</span>
          )}
          {productoMerch && <span className="ini-merch-v-precio">{peso(productoMerch.precio)}</span>}
        </span>
        <span className="ini-tile-txt ini-merch-v-txt">
          <small className="ini-kicker">Merch</small>
          <b>{productoMerch ? productoMerch.nombre : "Catálogo Merch"}</b>
          <small>
            {productoMerch
              ? productoMerch.campus && productoMerch.campus !== campusActivo
                ? `Disponible en ${productoMerch.campus}`
                : "Ver en la tienda"
              : "Mira qué hay disponible"}
          </small>
        </span>
        <span className="ini-chev" aria-hidden>›</span>
      </button>

      {miAdministracion && (
        <button type="button" className="ini-tile ini-admin ini-admin-franja" onClick={() => router.push("/administracion-semanal")}>
          <span className="ini-tile-ic azul"><Icono id="asistencia" size={20} /></span>
          <span className="ini-tile-txt">
            <small className="ini-kicker">Esta semana</small>
            <b>Administras</b>
            <small>Te toca en {miAdministracion.campus}</small>
          </span>
          <span className="ini-chev" aria-hidden>›</span>
        </button>
      )}

      {proximosCumples.length > 0 && (
        <section style={{ marginBottom: 18 }}>
          <div className="ini-sec">
            <p className="ini-sec-tit">Próximos cumpleaños</p>
            <button type="button" className="ini-link" onClick={() => router.push("/cumpleanos")}>Ver todos ›</button>
          </div>
          <div className="home-cumples-strip ini-stories">
            {proximosCumples.map((c, i) => (
              <button key={i} type="button" onClick={() => setCumpleSeleccionado(c)} className="home-cumple-chip">
                <span className={`ini-ring ini-ring-${estacionDe(c.mes)}`}>
                  <span className="home-cumple-avatar">
                    {c.foto_url ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={c.foto_url} alt="" style={{ width: "100%", height: "100%", objectFit: "cover", borderRadius: "50%" }} />
                    ) : (
                      iniciales(c.nombre)
                    )}
                  </span>
                </span>
                <small>{c.nombre.split(" ")[0]}</small>
                {/* 14-dic, José: "ahí debería decir la fecha que cumpleaños,
                 * no los días que le faltan" — reemplaza el conteo
                 * regresivo ("en 4d") por la fecha real. */}
                <small className="muted">{c.dia} {MESES_CORTO[c.mes - 1]}</small>
              </button>
            ))}
          </div>
        </section>
      )}

      {!!totalAvisos && (
        <section className="ini-pend">
          {/* 14-dic, José: "se ve duplicada la información" — antes estas
           * cajitas resumían por categoría (ej. "3 Encuentros pendientes")
           * justo encima de una lista que vuelve a decir, fila por fila,
           * "Hay un encuentro pendiente — ...". El conteo ya vive en el
           * badge del título ("Pendientes 2") y cada fila de abajo lleva
           * al detalle exacto (encuentro, campus, fecha) — las cajitas no
           * agregaban nada que no estuviera ya ahí. "/encuentros" y
           * "/soporte" siguen alcanzables desde el menú principal. */}
          <div className="ini-sec">
            <p className="ini-sec-tit">Pendientes <span className="ini-count">{totalAvisos}</span></p>
          </div>
          <div className="ini-lista">
            {avisos!.encuentros.map((e) => (
              <button type="button" key={e.key} className="ini-row" onClick={() => router.push(`/encuentros/${encodeURIComponent(e.key)}`)}>
                <i className="dot warn" />
                <span>Hay un encuentro pendiente — {e.encuentro} · {e.campus} · {e.fecha} · falta finalizarlo</span>
                <em aria-hidden>›</em>
              </button>
            ))}
            {avisos!.notas.map((n) => (
              <button type="button" key={n.key} className="ini-row" onClick={() => router.push("/equipos")}>
                <i className="dot info" />
                <span>Nota sin cerrar de {n.area} del {n.fecha} · {n.campus}</span>
                <em aria-hidden>›</em>
              </button>
            ))}
            {avisos!.cierres.map((c, i) => (
              <button type="button" key={i} className="ini-row" onClick={() => router.push(c.area === "Campus" ? "/finanzas" : "/fondos")}>
                <i className="dot gold" />
                <span>Falta cerrar el mes — {c.area === "Campus" ? "Finanzas del campus" : `Fondo de ${c.area}`} · {mesTitulo(c.mes)} · Campus {c.campus}</span>
                <em aria-hidden>›</em>
              </button>
            ))}
            {!!avisos!.autorizaciones && (
              <button type="button" className="ini-row" onClick={() => router.push("/soporte")}>
                <i className="dot bad" />
                <span>{avisos!.autorizaciones} autorización{avisos!.autorizaciones > 1 ? "es" : ""} de fondos esperan tu acción — toca para revisar</span>
                <em aria-hidden>›</em>
              </button>
            )}
          </div>
        </section>
      )}

      {cumpleSeleccionado && (
        <div className="hoja-fondo" onClick={() => setCumpleSeleccionado(null)}>
          <div className="tarjeta hoja-cuerpo" style={{ borderRadius: "16px 16px 0 0" }} onClick={(e) => e.stopPropagation()}>
            <div style={{ display: "flex", gap: 12, alignItems: "center", marginBottom: 10 }}>
              <span className={`ini-ring ini-ring-${estacionDe(cumpleSeleccionado.mes)}`} style={{ padding: 3 }}>
                <span className="home-cumple-avatar" style={{ width: 56, height: 56, fontSize: "1.1rem" }}>
                  {cumpleSeleccionado.foto_url ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={cumpleSeleccionado.foto_url} alt="" style={{ width: "100%", height: "100%", objectFit: "cover", borderRadius: "50%" }} />
                  ) : (
                    iniciales(cumpleSeleccionado.nombre)
                  )}
                </span>
              </span>
              <div style={{ minWidth: 0 }}>
                <p style={{ fontWeight: 700, fontSize: "1.05rem", margin: 0 }}>{cumpleSeleccionado.nombre}</p>
                <p className="muted" style={{ margin: 0, fontSize: "0.86rem" }}>Sirve en {cumpleSeleccionado.area}</p>
              </div>
            </div>
            <p className="muted" style={{ margin: "0 0 4px", fontSize: "0.86rem" }}>
              Cumple el {cumpleSeleccionado.dia} de {MESES_LARGO[cumpleSeleccionado.mes - 1]}
              {cumpleSeleccionado.hoy ? " · ¡Hoy!" : cumpleSeleccionado.faltan != null ? ` · en ${cumpleSeleccionado.faltan} día${cumpleSeleccionado.faltan === 1 ? "" : "s"}` : ""}
              {cumpleSeleccionado.edad != null ? ` · cumple ${cumpleSeleccionado.edad} años` : ""}
            </p>
            {cumpleSeleccionado.anos_iglesia != null && (
              <p className="muted" style={{ margin: "0 0 14px", fontSize: "0.86rem" }}>{cumpleSeleccionado.anos_iglesia} años en la iglesia</p>
            )}
            <button type="button" className="boton-secundario" onClick={() => setCumpleSeleccionado(null)}>Cerrar</button>
          </div>
        </div>
      )}
    </div>
  );
}
