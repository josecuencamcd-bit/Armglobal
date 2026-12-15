/** 15-dic, José: "un bordecito, el círculo... de acuerdo a la temporada en
 * que cumpleaños en el año" — anillo de un solo color (nunca mezclado),
 * según la estación en que cae el cumpleaños. Hemisferio sur (Chile):
 * verano dic-feb, otoño mar-may, invierno jun-ago, primavera sep-nov.
 * Compartido entre Inicio y Cumpleaños para que el anillo se vea igual
 * en todas las pantallas que muestran cumpleaños. */
export function estacionDe(mes: number): "verano" | "otono" | "invierno" | "primavera" {
  if (mes === 12 || mes <= 2) return "verano";
  if (mes <= 5) return "otono";
  if (mes <= 8) return "invierno";
  return "primavera";
}
