/**
 * Lee en vivo la planilla "PUQ - Fichas Técnicas Campus Punta Arenas" que
 * arma el equipo técnico (compartida "cualquiera con el enlace"), para que
 * Predicador/Siembra/Despedida/Producción de la ficha completa se copien
 * automático en vez de escribirse dos veces. Si la planilla no responde o
 * el servicio no tiene hoja mapeada, devuelve null y la pantalla cae a lo
 * que haya guardado manual en `ficha_cabecera`.
 */
const SPREADSHEET_ID = "1ES1zObjm6MqLnHrNdsr4zms576KKcqFPGWlUYQ5fckI";

// 27-dic: antes esto guardaba el NOMBRE de la hoja y se armaba la URL con
// gviz/tq (?sheet=<nombre>). Esa ruta de gviz le aplica a esta planilla una
// "visualización" automática que, por tener las columnas A/B vacías en
// todas las filas, termina mezclando TODAS las etiquetas de toda la hoja en
// una sola celda y TODOS los valores en otra — por eso Predicador/Siembra/
// Producción salían vacíos (el valor real quedaba enterrado en ese texto
// mezclado, sin relación de fila con su etiqueta). Se cambió al gid de cada
// pestaña + el endpoint /export?format=csv, que trae la grilla real fila
// por fila, sin ninguna "inteligencia" de por medio.
const GID_POR_SERVICIO: Record<string, number> = {
  "Jueves 8pm": 1646316100,
  "Domingo 11am": 2057083338,
  "Domingo 6pm": 0,
};

export type FichaTecnica = {
  predicador: string;
  siembra: string;
  despedida: string;
  productorGeneral: string;
  encargadosTecnicos: string;
  productorEncuentro: string;
} | null;

/** Parser de CSV mínimo pero correcto con comillas (campos con comas o
 * saltos de línea adentro, como "Info Bienvenida" en la planilla real). */
function parseCSV(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let inQuotes = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (inQuotes) {
      if (c === '"') {
        if (text[i + 1] === '"') { field += '"'; i++; }
        else inQuotes = false;
      } else field += c;
    } else if (c === '"') {
      inQuotes = true;
    } else if (c === ",") {
      row.push(field);
      field = "";
    } else if (c === "\n") {
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
    } else if (c !== "\r") {
      field += c;
    }
  }
  row.push(field);
  rows.push(row);
  return rows;
}

export async function fichaTecnicaDeServicio(servicio: string): Promise<FichaTecnica> {
  const gid = GID_POR_SERVICIO[servicio];
  if (gid === undefined) return null;

  let texto: string;
  try {
    const url = `https://docs.google.com/spreadsheets/d/${SPREADSHEET_ID}/export?format=csv&gid=${gid}`;
    const res = await fetch(url, { next: { revalidate: 60 } });
    if (!res.ok) return null;
    texto = await res.text();
  } catch {
    return null;
  }

  // Etiqueta en columna C, valor en columna D — misma estructura en las 3
  // hojas (Jueves / Bloque I Domingo / Bloque II Domingo).
  const mapa = new Map<string, string>();
  for (const fila of parseCSV(texto)) {
    const etiqueta = (fila[2] ?? "").trim().toLowerCase();
    const valor = (fila[3] ?? "").trim();
    if (etiqueta && !mapa.has(etiqueta)) mapa.set(etiqueta, valor);
  }
  const buscar = (...claves: string[]) => {
    for (const k of claves) {
      const v = mapa.get(k.toLowerCase());
      if (v) return v;
    }
    return "";
  };

  return {
    predicador: buscar("predicacion", "predicación"),
    siembra: buscar("siembra"),
    despedida: buscar("info & despedida"),
    productorGeneral: buscar("productor general"),
    encargadosTecnicos: buscar("encargado técnico de campus", "encargado tecnico de campus"),
    productorEncuentro: buscar("productor de encuentro"),
  };
}
