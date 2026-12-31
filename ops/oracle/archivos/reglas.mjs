// Qué archivos se aceptan en la ERP. Se mira lo que el archivo ES (sus bytes), no cómo se llama ni lo
// que dice el navegador. Sin dependencias: lo usan servidor.mjs y las pruebas (npm test).

/** Los depósitos de la ERP y qué recibe cada uno. Uno que no esté aquí no recibe archivos. */
const FOTOS = ['imagen'];
const RESPALDOS = ['imagen', 'pdf'];
export const DEPOSITOS = {
  'logos': FOTOS,
  'compras': RESPALDOS,
  'abonos': RESPALDOS,
  'dte': ['imagen', 'pdf', 'texto'],
  'ot-archivos': RESPALDOS,
  // Orden de compra del cliente: también un correo guardado (.eml, .msg).
  'cotizaciones': ['imagen', 'pdf', 'texto', 'office-antiguo'],
  // Fotos y los adjuntos de los informes (planos, planillas, documentos).
  'levantamientos-fotos': ['imagen', 'pdf', 'texto', 'office', 'office-antiguo', 'plano'],
};

const DESCARGA = 'application/octet-stream';   // nunca se abre como página en el navegador
const empieza = (b, ...bytes) => bytes.every((x, i) => b[i] === x);
const ascii = (b, desde, hasta) => b.subarray(desde, hasta).toString('latin1');
const contiene = (b, texto, codificacion = 'latin1') => b.includes(Buffer.from(texto, codificacion));

/** Qué es: { familia, tipo, extensiones } o null si no se reconoce. */
export function reconocer(b) {
  if (b.length < 4) return textoPlano(b);
  if (empieza(b, 0xff, 0xd8, 0xff)) return imagen('image/jpeg');
  if (empieza(b, 0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a)) return imagen('image/png');
  if (/^GIF8[79]a/.test(ascii(b, 0, 6))) return imagen('image/gif');
  if (ascii(b, 0, 4) === 'RIFF' && ascii(b, 8, 12) === 'WEBP') return imagen('image/webp');
  if (ascii(b, 4, 8) === 'ftyp' && /^(heic|heix|hevc|heim|heis|mif1|msf1)$/.test(ascii(b, 8, 12))) return imagen('image/heic');
  // Algunos programas dejan espacios o la marca UTF-8 antes del encabezado; otra cosa antes no es un PDF.
  if (/^[ \t\r\n\0\xef\xbb\xbf]*%PDF-/.test(ascii(b, 0, 1024))) return { familia: 'pdf', tipo: 'application/pdf', extensiones: ['pdf'] };
  if (empieza(b, 0x50, 0x4b, 0x03, 0x04)) {
    if (!contiene(b, '[Content_Types].xml')) return null;   // un .zip cualquiera
    if (contiene(b, 'word/')) return { familia: 'office', tipo: DESCARGA, extensiones: ['docx'] };
    if (contiene(b, 'xl/')) return { familia: 'office', tipo: DESCARGA, extensiones: ['xlsx'] };
    return null;
  }
  if (empieza(b, 0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1)) return { familia: 'office-antiguo', tipo: DESCARGA, extensiones: ['doc', 'xls', 'msg'] };
  if (/^AC10\d\d/.test(ascii(b, 0, 6))) return { familia: 'plano', tipo: DESCARGA, extensiones: ['dwg'] };
  return textoPlano(b);
}
// Una foto con la extensión de otra (el celular manda .jpg que es HEIC) sirve igual: se guarda su tipo real.
const imagen = tipo => ({ familia: 'imagen', tipo, extensiones: ['jpg', 'jpeg', 'jfif', 'png', 'webp', 'gif', 'heic', 'heif'] });
function textoPlano(b) {
  if (!b.length || b.includes(0)) return null;
  // Una página web o un dibujo SVG llevan código: no entran, con el nombre que sea.
  if (/<\s*(!doctype\s+html|html|script|svg|iframe|body|head)\b/i.test(b.toString('latin1'))) {
    // Un correo guardado puede traer HTML adentro; se guarda solo para descargar.
    return /^(received|return-path|from|to|subject|date|message-id|mime-version|delivered-to|x-[\w-]+):/i.test(ascii(b, 0, 200))
      ? { familia: 'texto', tipo: DESCARGA, extensiones: ['eml'] } : null;
  }
  return { familia: 'texto', tipo: 'text/plain; charset=utf-8', extensiones: ['txt', 'csv', 'xml', 'eml', 'dxf'] };
}

const macros = b => contiene(b, 'vbaProject.bin') || contiene(b, '_VBA_PROJECT', 'utf16le') || contiene(b, '_VBA_PROJECT');

/** { tipo } para guardar, o { error } con el motivo para la persona. */
export function revisar(deposito, nombre, b) {
  const familias = Object.hasOwn(DEPOSITOS, deposito) ? DEPOSITOS[deposito] : null;
  if (!familias) return { error: 'Ese lugar no recibe archivos.' };
  if (!b.length) return { error: 'El archivo está vacío.' };
  const extension = /\.([a-z0-9]{2,5})$/i.exec(nombre)?.[1].toLowerCase();
  const es = reconocer(b);
  if (!es || !familias.includes(es.familia)) return { error: 'Este tipo de archivo no se puede subir. Se revisa lo que el archivo es, no cómo se llama.' };
  if (!extension || !es.extensiones.includes(extension)) return { error: 'El contenido del archivo no corresponde a su extensión.' };
  if (macros(b)) return { error: 'El documento trae macros. Guárdalo sin macros (o en PDF) y súbelo de nuevo.' };
  return { tipo: es.tipo };
}

/** Los tramos de la ruta, sin trucos («..», barras escondidas, caracteres invisibles), o null. */
export function tramos(ruta) {
  try {
    const t = ruta.split('/').filter((x, i) => !(i === 0 && x === '')).map(decodeURIComponent);
    return t.length && t.every(x => x && x !== '.' && x !== '..' && !/[\/\\\u0000-\u001f\u007f\u200b-\u200f\u202a-\u202e\u2066-\u2069]/.test(x)) ? t : null;
  } catch { return null; }
}
