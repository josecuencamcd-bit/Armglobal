"use client";

import { useEffect, useState, useCallback, useMemo } from "react";
import { useRouter } from "next/navigation";
import { estacionDe } from "@/lib/estaciones";
import { linkInstagram, linkFacebook } from "@/lib/redes";

const MESES_LARGO = [
  "Enero", "Febrero", "Marzo", "Abril", "Mayo", "Junio",
  "Julio", "Agosto", "Septiembre", "Octubre", "Noviembre", "Diciembre",
];

type Item = {
  nombre: string; campus: string; area: string; mes: number; dia: number;
  edad: number; anos_iglesia: number | null; foto_url: string | null; hoy: boolean; faltan: number | null;
  telefono: string | null; instagram: string | null; facebook: string | null;
};
type Datos = { hoy: string; mes: number; mesHoy: number; todo: boolean; lista: Item[] };
type Propuesta = { id: number; nombres: string; fecha: string; mensaje: string | null; estado: string };

function iniciales(nombre: string): string {
  const partes = nombre.trim().split(/\s+/);
  return ((partes[0]?.[0] ?? "") + (partes[1]?.[0] ?? "")).toUpperCase();
}

/** Módulo Cumpleaños — rehecho el 28-nov calcando la referencia que mandó
 * José por voz (home de Talana): arriba una tira horizontal de "Próximos
 * cumpleaños" de TODA la organización (no solo "mi equipo"), abajo "Todos"
 * con pastillas de mes deslizables y la lista de ese mes separada en
 * "Cumpleaños pasados" / próximos — todo con un solo fetch (?todo=1), en
 * negro/dorado. Reemplaza el viejo toggle "Todo el año / Por mes" con
 * flechas. Las propuestas pendientes de aprobar (vigilante automático) se
 * mantienen igual, solo que ahora arriba de todo. */
export default function CumpleanosPage() {
  const router = useRouter();
  const [datos, setDatos] = useState<Datos | null>(null);
  const [propuestas, setPropuestas] = useState<Propuesta[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [resolviendo, setResolviendo] = useState<number | null>(null);
  const [seleccionado, setSeleccionado] = useState<Item | null>(null);
  const [mesSel, setMesSel] = useState(new Date().getMonth() + 1);
  const [buscarAbierto, setBuscarAbierto] = useState(false);
  const [busqueda, setBusqueda] = useState("");

  const cargar = useCallback(async () => {
    const [rp, rq] = await Promise.all([fetch("/api/cumpleanos?todo=1"), fetch("/api/cumpleanos/propuestas")]);
    const [jp, jq] = await Promise.all([rp.json(), rq.json()]);
    if (!jp.ok) { setError(jp.error); return; }
    setDatos(jp.data);
    setMesSel((m) => m || jp.data.mesHoy);
    if (jq.ok) setPropuestas(jq.data.filter((p: Propuesta) => p.estado === "Pendiente"));
    setError(null);
  }, []);

  useEffect(() => { cargar(); }, [cargar]);

  async function resolver(id: number, accion: "aprobar" | "anular") {
    setResolviendo(id);
    const res = await fetch(`/api/cumpleanos/propuestas/${id}/${accion}`, { method: "PATCH" });
    const json = await res.json();
    setResolviendo(null);
    if (!json.ok) { setError(json.error); return; }
    await cargar();
  }

  const diaHoy = datos ? Number(datos.hoy.slice(8, 10)) : 1;
  const mesHoy = datos?.mesHoy ?? new Date().getMonth() + 1;

  const resultadosBusqueda = useMemo(() => {
    const q = busqueda.trim().toLowerCase();
    if (!q || !datos) return null;
    return datos.lista.filter((i) => i.nombre.toLowerCase().includes(q));
  }, [busqueda, datos]);

  const delMes = useMemo(() => (datos?.lista ?? []).filter((i) => i.mes === mesSel).sort((a, b) => a.dia - b.dia), [datos, mesSel]);
  const pasados = mesSel === mesHoy ? delMes.filter((i) => i.dia < diaHoy) : mesSel < mesHoy ? delMes : [];
  const proximosDelMes = mesSel === mesHoy ? delMes.filter((i) => i.dia >= diaHoy) : mesSel > mesHoy ? delMes : [];

  if (!datos && !error) return <div className="contenedor">Cargando…</div>;

  return (
    <div className="contenedor" style={{ paddingTop: 20 }}>
      <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 18 }}>
        <button type="button" onClick={() => router.back()} aria-label="Volver" className="cum-back">←</button>
        <h1 className="titulo" style={{ fontSize: "1.2rem", margin: 0, flex: 1, textAlign: "center" }}>Cumpleaños</h1>
        <button type="button" onClick={() => setBuscarAbierto((v) => !v)} aria-label="Buscar" className="cum-back">🔍</button>
      </div>

      {buscarAbierto && (
        <input
          autoFocus
          value={busqueda}
          onChange={(e) => setBusqueda(e.target.value)}
          placeholder="Buscar por nombre…"
          className="cum-buscar"
        />
      )}

      {error && <p className="aviso">{error}</p>}

      {propuestas && propuestas.length > 0 && (
        <section style={{ marginBottom: 20 }}>
          <p className="muted" style={{ marginBottom: 8 }}>Saludos pendientes de aprobar</p>
          {propuestas.map((p) => (
            <div className="tarjeta" key={p.id}>
              <p style={{ fontWeight: 600, margin: 0 }}>{p.nombres}</p>
              <p className="muted" style={{ margin: "2px 0 8px", fontSize: "0.8rem" }}>{p.fecha}</p>
              {p.mensaje && <p style={{ margin: "0 0 10px", fontSize: "0.88rem" }}>{p.mensaje}</p>}
              <div style={{ display: "flex", gap: 8 }}>
                <button className="boton" style={{ flex: 1 }} disabled={resolviendo === p.id} onClick={() => resolver(p.id, "aprobar")}>
                  Aprobar y enviar
                </button>
                <button className="boton-peligro" style={{ flex: 1 }} disabled={resolviendo === p.id} onClick={() => resolver(p.id, "anular")}>
                  Anular
                </button>
              </div>
            </div>
          ))}
        </section>
      )}

      {resultadosBusqueda ? (
        <>
          <p className="muted" style={{ margin: "0 0 8px", fontSize: "0.75rem", fontWeight: 700, letterSpacing: "0.04em" }}>RESULTADOS</p>
          {resultadosBusqueda.length === 0 && <p className="muted">Nadie coincide con &quot;{busqueda}&quot;.</p>}
          <div className="cum-grupo">
            {resultadosBusqueda.map((i, idx) => (
              <CardFila key={i.nombre + idx} i={i} onClick={() => setSeleccionado(i)} />
            ))}
          </div>
        </>
      ) : (
        <>
          {!!datos?.lista.length && (
            <div style={{ marginBottom: 22 }}>
              <h2 style={{ fontSize: "0.95rem", margin: "0 0 10px" }}>Próximos cumpleaños</h2>
              <div className="cum-top-strip">
                {datos.lista.slice(0, 12).map((i, idx) => (
                  <button key={i.nombre + idx} type="button" className="cum-top-card" onClick={() => setSeleccionado(i)}>
                    <span className={`ini-ring ini-ring-${estacionDe(i.mes)}`}>
                      <span className="cum-top-avatar">
                        {i.foto_url ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img src={i.foto_url} alt="" style={{ width: "100%", height: "100%", objectFit: "cover", borderRadius: "50%" }} loading="lazy" decoding="async" />
                        ) : (
                          iniciales(i.nombre)
                        )}
                      </span>
                    </span>
                    <b>{i.dia} de {MESES_LARGO[i.mes - 1].toLowerCase()}</b>
                    <span className="cum-top-nombre">{i.nombre}</span>
                    <small className="muted">{i.area}</small>
                  </button>
                ))}
              </div>
            </div>
          )}

          <h2 style={{ fontSize: "0.95rem", margin: "0 0 10px" }}>Todos</h2>
          <div className="cum-mes-pills">
            {MESES_LARGO.map((m, i) => (
              <button
                key={m}
                type="button"
                onClick={() => setMesSel(i + 1)}
                className={`cum-mes-pill${mesSel === i + 1 ? " activo" : ""}`}
              >
                {m}
              </button>
            ))}
          </div>

          {!pasados.length && !proximosDelMes.length && (
            <p className="muted">Nadie cumple años en {MESES_LARGO[mesSel - 1].toLowerCase()}.</p>
          )}

          {pasados.length > 0 && (
            <div className="cum-grupo" style={{ marginBottom: 18 }}>
              <h3>Cumpleaños pasados</h3>
              {pasados.map((i, idx) => <CardFila key={i.nombre + idx} i={i} pasado onClick={() => setSeleccionado(i)} />)}
            </div>
          )}
          {proximosDelMes.length > 0 && (
            <div className="cum-grupo" style={{ marginBottom: 18 }}>
              {pasados.length > 0 && <h3>Por venir</h3>}
              {proximosDelMes.map((i, idx) => <CardFila key={i.nombre + idx} i={i} onClick={() => setSeleccionado(i)} />)}
            </div>
          )}
        </>
      )}

      {seleccionado && (
        <div className="hoja-fondo" onClick={() => setSeleccionado(null)}>
          <div className="tarjeta hoja-cuerpo" style={{ borderRadius: "16px 16px 0 0" }} onClick={(e) => e.stopPropagation()}>
            <div style={{ display: "flex", gap: 12, alignItems: "center", marginBottom: 10 }}>
              <span className={`ini-ring ini-ring-${estacionDe(seleccionado.mes)}`} style={{ padding: 3 }}>
                <span className="cum-top-avatar" style={{ width: 56, height: 56, fontSize: "1.1rem" }}>
                  {seleccionado.foto_url ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={seleccionado.foto_url} alt="" style={{ width: "100%", height: "100%", objectFit: "cover", borderRadius: "50%" }} loading="lazy" decoding="async" />
                  ) : (
                    iniciales(seleccionado.nombre)
                  )}
                </span>
              </span>
              <p style={{ fontWeight: 700, fontSize: "1.05rem", margin: 0 }}>{seleccionado.nombre}</p>
            </div>
            <p className="muted" style={{ margin: "0 0 4px", fontSize: "0.86rem" }}>
              Cumple el {seleccionado.dia} de {MESES_LARGO[seleccionado.mes - 1].toLowerCase()}{seleccionado.edad != null ? ` · cumple ${seleccionado.edad} años` : ""}
            </p>
            <p className="muted" style={{ margin: "0 0 4px", fontSize: "0.86rem" }}>Sirve en {seleccionado.area} · {seleccionado.campus}</p>
            {seleccionado.anos_iglesia != null && (
              <p className="muted" style={{ margin: "0 0 4px", fontSize: "0.86rem" }}>{seleccionado.anos_iglesia} años en la iglesia</p>
            )}
            {seleccionado.telefono && (
              <p className="muted" style={{ margin: "0 0 4px", fontSize: "0.86rem" }}>📞 {seleccionado.telefono}</p>
            )}
            {(seleccionado.instagram || seleccionado.facebook) && (
              <div style={{ display: "flex", gap: 10, margin: "4px 0" }}>
                {seleccionado.instagram && (
                  <a
                    href={linkInstagram(seleccionado.instagram)!}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="boton-secundario"
                    style={{ width: "auto", padding: "6px 12px", textDecoration: "none" }}
                  >
                    Instagram
                  </a>
                )}
                {seleccionado.facebook && (
                  <a
                    href={linkFacebook(seleccionado.facebook)!}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="boton-secundario"
                    style={{ width: "auto", padding: "6px 12px", textDecoration: "none" }}
                  >
                    Facebook
                  </a>
                )}
              </div>
            )}
            <button type="button" className="boton-secundario" style={{ marginTop: 14 }} onClick={() => setSeleccionado(null)}>Cerrar</button>
          </div>
        </div>
      )}
    </div>
  );
}

function CardFila({ i, pasado, onClick }: { i: Item; pasado?: boolean; onClick?: () => void }) {
  return (
    <div className={`cum-card${i.hoy ? " hoy" : ""}${pasado ? " paso" : ""}`} onClick={onClick} style={{ cursor: onClick ? "pointer" : undefined }}>
      <span className={`ini-ring ini-ring-${estacionDe(i.mes)}`} style={{ padding: 2 }}>
        <span className="cum-avatar">
          {i.foto_url ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={i.foto_url} alt="" style={{ width: "100%", height: "100%", objectFit: "cover", borderRadius: "50%" }} loading="lazy" decoding="async" />
          ) : (
            iniciales(i.nombre)
          )}
        </span>
      </span>
      <div className="cum-dia">
        <i>{MESES_LARGO[i.mes - 1].slice(0, 3)}</i>
        <b>{i.dia}</b>
      </div>
      <div className="cum-info">
        <b>{i.nombre}</b>
        <small>{i.area} · {i.campus}{i.hoy ? " · ¡Hoy!" : ""}</small>
      </div>
      {i.edad != null && (
        <div className="cum-edad">
          <b>{i.edad}</b>
          años
        </div>
      )}
    </div>
  );
}
