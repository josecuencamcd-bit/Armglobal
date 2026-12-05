"use client";

import { peso } from "@/lib/grafico-linea";

/** Barras horizontales para desgloses (gastos por ítem, rankings, etc.) —
 * mismo estilo "SVG a mano" que GraficoLinea, sin librería externa. Ordena
 * de mayor a menor y escala contra el valor más alto. `formato` permite
 * reusarla para cosas que no son plata (ej. "veces que sirvió"); por
 * defecto formatea como pesos. */
export function GraficoBarras({
  datos,
  formato = peso,
}: {
  datos: { etiqueta: string; monto: number }[];
  formato?: (n: number) => string;
}) {
  const ordenados = [...datos].filter((d) => d.monto > 0).sort((a, b) => b.monto - a.monto);
  if (!ordenados.length) return null;
  const max = Math.max(...ordenados.map((d) => d.monto));

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
      {ordenados.map((d) => (
        <div key={d.etiqueta}>
          <div style={{ display: "flex", justifyContent: "space-between", fontSize: "0.78rem", marginBottom: 4 }}>
            <span>{d.etiqueta}</span>
            <span className="num" style={{ fontWeight: 600 }}>{formato(d.monto)}</span>
          </div>
          <div style={{ height: 8, borderRadius: 999, background: "var(--surface-2)", overflow: "hidden" }}>
            <div
              style={{
                height: "100%",
                width: `${Math.max(3, (d.monto / max) * 100)}%`,
                borderRadius: 999,
                background: "linear-gradient(90deg, var(--accent), var(--accent-2))",
              }}
            />
          </div>
        </div>
      ))}
    </div>
  );
}
