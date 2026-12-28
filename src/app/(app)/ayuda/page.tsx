"use client";

import { useState } from "react";

const TIPOS_AYUDA = ["Algo no funciona", "No entiendo cómo usarlo", "Falta un dato", "Otro"];

/**
 * Versión simple de "pedir ayuda" para cualquiera que no administra nada
 * (p. ej. un voluntario raso) — solo el formulario "cuéntanos qué pasa",
 * el mismo que ya existe como botón "?" en Inicio. A propósito NO es el
 * panel de /soporte (accesos, perfiles, avisos de otras personas, etc.):
 * eso es gestión, y a esta persona no debe mostrársele (José, 28-dic, voz:
 * "Ayuda" en vez de "Soporte" para el voluntario — "pide algo [si] no
 * funciona y da información", nada más).
 */
export default function AyudaPage() {
  const [tipo, setTipo] = useState(TIPOS_AYUDA[0]);
  const [mensaje, setMensaje] = useState("");
  const [enviando, setEnviando] = useState(false);
  const [enviado, setEnviado] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function enviar() {
    if (!mensaje.trim()) return;
    setEnviando(true);
    setError(null);
    try {
      const res = await fetch("/api/ayuda", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ tipo, mensaje: mensaje.trim().slice(0, 300) }),
      });
      const json = await res.json();
      if (!json.ok) { setError(json.error); return; }
      setEnviado(true);
      setMensaje("");
    } finally {
      setEnviando(false);
    }
  }

  return (
    <div className="contenedor" style={{ paddingTop: 24 }}>
      <h1 className="titulo" style={{ fontSize: "1.3rem", marginBottom: 4 }}>Ayuda</h1>
      <p className="muted" style={{ marginTop: 0, marginBottom: 16, fontSize: "0.85rem" }}>
        Cuéntanos qué pasa y te ayudamos.
      </p>

      <div className="tarjeta">
        {enviado ? (
          <p className="ok" style={{ margin: 0 }}>Mensaje enviado. Gracias por avisar.</p>
        ) : (
          <>
            {error && <p className="aviso">{error}</p>}
            <div className="campo">
              <label>Qué pasa</label>
              <select value={tipo} onChange={(e) => setTipo(e.target.value)}>
                {TIPOS_AYUDA.map((t) => <option key={t} value={t}>{t}</option>)}
              </select>
            </div>
            <div className="campo">
              <label>Detalle</label>
              <textarea
                rows={4}
                maxLength={300}
                value={mensaje}
                onChange={(e) => setMensaje(e.target.value)}
                placeholder="Cuéntanos con el mayor detalle posible…"
              />
            </div>
            <button className="boton" disabled={enviando || !mensaje.trim()} onClick={enviar}>
              {enviando ? "Enviando…" : "Enviar"}
            </button>
          </>
        )}
      </div>
    </div>
  );
}
