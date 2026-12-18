"use client";

// 18-dic, José (voz): "la eliminas" — se sacó por completo la vista
// visual de la Ficha completa (el clon en pantalla de la planilla, el
// botón de descargar/compartir imagen, y el enlace que traía hasta acá
// desde /equipos). Esta ruta ya no muestra nada: si alguien llega por un
// enlace o marcador guardado, se la manda de vuelta a /equipos en vez de
// mostrar la ficha. El código anterior queda en el historial de git
// (commits previos a este) por si se retoma más adelante partiendo de
// cero desde la imagen real de la planilla, como pidió José.
import { useEffect } from "react";
import { useRouter } from "next/navigation";

export default function FichaCompletaEliminada() {
  const router = useRouter();
  useEffect(() => {
    router.replace("/equipos");
  }, [router]);
  return null;
}
