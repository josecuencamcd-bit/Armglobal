"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useCampus } from "@/lib/campus-context";
import MerchCatalogo from "../../equipos/merch-catalogo";
import MerchInventario from "../../equipos/merch-inventario";

/**
 * Panel de gestión de Merch: catálogo, solicitudes de compra, solicitudes
 * de polera/polerón e inventario — espacio propio, separado de "Mi equipo"
 * (José, 29-nov: entrar por "Equipos" para gestionar Merch mezclaba las
 * dos cosas — acá no hay selector de área ni nada de equipos de servicio).
 * El acceso real lo decide RLS (área/sirve Merch, Admin app, o Pastor que
 * solo puede ver); este chequeo es nomás para no mostrar un panel vacío a
 * quien de plano no tiene nada que hacer acá.
 */
export default function GestionarMerchPage() {
  const { campusActivo } = useCampus();
  const [puedeVer, setPuedeVer] = useState<boolean | null>(null);

  useEffect(() => {
    fetch("/api/perfil")
      .then((r) => r.json())
      .then((json) => {
        if (!json.ok) { setPuedeVer(false); return; }
        const p = json.data as { roles: string[]; areas: string[]; sirve: string[] };
        const esPastor = p.roles.some((r) => ["Pastor principal", "Pastor de campus", "Pastor"].includes(r));
        const esAdminApp = p.roles.includes("Admin app");
        setPuedeVer(esPastor || esAdminApp || p.areas.includes("Merch") || p.sirve.includes("Merch"));
      })
      .catch(() => setPuedeVer(false));
  }, []);

  return (
    <div className="contenedor" style={{ paddingTop: 24 }}>
      <div style={{ display: "flex", alignItems: "baseline", justifyContent: "space-between" }}>
        <h1 className="titulo" style={{ fontSize: "1.3rem" }}>Gestionar Merch</h1>
        <span className="muted" style={{ fontSize: "0.82rem" }}>{campusActivo}</span>
      </div>
      <Link
        href="/merch"
        style={{
          display: "inline-flex", alignItems: "center", gap: 4,
          fontSize: "0.8rem", fontWeight: 700, color: "var(--gold)",
          background: "var(--accent-soft)", border: "1px solid var(--gold)",
          borderRadius: 999, padding: "6px 12px", marginBottom: 16, textDecoration: "none",
        }}
      >
        ‹ Volver al catálogo
      </Link>

      {puedeVer === null && <p className="muted">Cargando…</p>}
      {puedeVer === false && (
        <p className="muted">No tienes acceso a este panel — solo quien lidera o sirve en Merch, o Admin app.</p>
      )}
      {puedeVer && (
        <>
          <MerchCatalogo campus={campusActivo} />
          <MerchInventario campus={campusActivo} />
        </>
      )}
    </div>
  );
}
