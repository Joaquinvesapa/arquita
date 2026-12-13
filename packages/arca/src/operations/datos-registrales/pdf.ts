import { unzlibSync } from "fflate";

/** A `stream` keyword that opens a body; never the tail of `endstream`. */
const STREAM = /(?<![A-Za-z])stream\r?\n/g;
const CUIT_LIKE = /(?<!\d)\d{2}-?\d{8}-?\d(?!\d)/g;

/** Text of every content stream, inflated when it is FlateDecode (unreadable ones are skipped). */
export function pdfStreamsText(data: Uint8Array): string {
  const raw = Buffer.from(data).toString("latin1");
  const texts: string[] = [];
  for (const match of raw.matchAll(STREAM)) {
    const start = match.index + match[0].length;
    const end = raw.indexOf("endstream", start);
    if (end < 0) break;
    const dict = raw.slice(Math.max(0, raw.lastIndexOf("obj", match.index)), match.index);
    const body = data.subarray(start, end);
    if (/\/FlateDecode/.test(dict)) {
      try {
        texts.push(Buffer.from(unzlibSync(body)).toString("latin1"));
      } catch {
        // Trailing EOL or an image stream: not text, skip it.
      }
    } else {
      texts.push(Buffer.from(body).toString("latin1"));
    }
  }
  return texts.join("\n");
}

/** CUIT of ARCA's report file name `resumen_<CUIT>.pdf` at the end of a URL path, or null. */
export function reportFileCuit(src: string): string | null {
  let path: string;
  try {
    path = new URL(src, "https://seti.afip.gob.ar/").pathname;
  } catch {
    return null;
  }
  return /\/resumen_(\d{11})\.pdf$/.exec(path)?.[1] ?? null;
}

/**
 * Whether ARCA's «Datos registrales» PDF is the target's. Two checks, both required:
 * 1. The window iframe `src` (read from the DOM) names the target: `resumen_<target>.pdf`. ARCA
 *    names the file after the person whose report it is.
 * 2. When the PDF text has readable CUITs (ARCA prints «CUIT/CUIL <CUIT>» on every page), the
 *    target is among them. Other CUITs may appear (a representante, an employer). When no CUIT is
 *    readable (fonts encoded as glyph ids), check 1 decides.
 */
export function pdfHoldsCuit(data: Uint8Array, cuit: string, src: string): boolean {
  if (reportFileCuit(src) !== cuit) return false;
  const found = (pdfStreamsText(data).match(CUIT_LIKE) ?? []).map((v) => v.replace(/\D/g, ""));
  return found.length === 0 || found.includes(cuit);
}
