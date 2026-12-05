"use client";

import { peso } from "@/lib/grafico-linea";

const COLORES = ["var(--accent)", "var(--ok)", "var(--danger)", "var(--accent-2)"];

/** Donut SVG a mano (stroke-dasharray por segmento) para desgloses de 2-4
 * partes — p.ej. ingresos por encuentros vs. extraordinarios, o ingresos vs.
 * egresos. Mismo criterio que GraficoLinea/GraficoBarras: sin librería. */
export function GraficoDonut({ segmentos }: { segmentos: { etiqueta: string; monto: number }[] }) {
  const partes = segmentos.filter((s) => s.monto > 0);
  const total = partes.reduce((s, p) => s + p.monto, 0);
  if (!total) return null;

  const r = 42;
  const c = 2 * Math.PI * r;
  let acumulado = 0;

  return (
    <div style={{ display: "flex", alignItems: "center", gap: 18, flexWrap: "wrap" }}>
      <svg viewBox="0 0 100 100" width={104} height={104} style={{ flexShrink: 0 }}>
        <circle cx="50" cy="50" r={r} fill="none" stroke="var(--surface-2)" strokeWidth="14" />
        {partes.map((p, i) => {
          const frac = p.monto / total;
          const largo = frac * c;
          const offset = -acumulado;
          acumulado += largo;
          return (
            <circle
              key={p.etiqueta}
              cx="50"
              cy="50"
              r={r}
              fill="none"
              stroke={COLORES[i % COLORES.length]}
              strokeWidth="14"
              strokeDasharray={`${largo} ${c - largo}`}
              strokeDashoffset={offset}
              transform="rotate(-90 50 50)"
              strokeLinecap="butt"
            />
          );
        })}
        <text x="50" y="47" textAnchor="middle" fontSize="11" fill="var(--ink)" fontWeight={700}>
          {peso(total)}
        </text>
        <text x="50" y="60" textAnchor="middle" fontSize="7" fill="var(--muted)">
          total
        </text>
      </svg>
      <div style={{ display: "flex", flexDirection: "column", gap: 6, fontSize: "0.8rem" }}>
        {partes.map((p, i) => (
          <div key={p.etiqueta} style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <span style={{ width: 10, height: 10, borderRadius: 3, background: COLORES[i % COLORES.length], display: "inline-block" }} />
            <span style={{ color: "var(--muted)" }}>{p.etiqueta}</span>
            <span className="num" style={{ fontWeight: 600 }}>{peso(p.monto)}</span>
            <span className="muted" style={{ fontSize: "0.72rem" }}>({Math.round((p.monto / total) * 100)}%)</span>
          </div>
        ))}
      </div>
    </div>
  );
}
