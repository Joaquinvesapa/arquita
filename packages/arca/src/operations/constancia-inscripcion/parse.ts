/** What ARCA prints on a constancia, read from the page text. Null when absent. */
export interface ParsedConstancia {
  /** ISO date (YYYY-MM-DD). */
  validFrom: string | null;
  /** ISO date (YYYY-MM-DD). */
  validUntil: string | null;
  verifier: string | null;
  /** HH:MM:SS, ARCA's issue time. */
  issuedAt: string | null;
}

const VIGENCIA =
  /Vigencia\s+de\s+la\s+presente\s+constancia:\s*(\d{2})-(\d{2})-(\d{4})\s+a\s+(\d{2})-(\d{2})-(\d{4})/i;
const HORA_VERIFICADOR = /Hora\s+(\d{2}:\d{2}:\d{2})\s+Verificador\s+(\d+)/i;

/** DD, MM, YYYY -> ISO date, or null when it is not a real calendar date. */
function toIso(day: string, month: string, year: string): string | null {
  const date = new Date(Date.UTC(Number(year), Number(month) - 1, Number(day)));
  const valid =
    date.getUTCFullYear() === Number(year) &&
    date.getUTCMonth() === Number(month) - 1 &&
    date.getUTCDate() === Number(day);
  return valid ? `${year}-${month}-${day}` : null;
}

/** Whitespace between the labels and values may be tabs or runs of spaces. */
export function parseConstanciaText(text: string): ParsedConstancia {
  const vigencia = VIGENCIA.exec(text);
  const hora = HORA_VERIFICADOR.exec(text);
  return {
    validFrom: vigencia ? toIso(vigencia[1]!, vigencia[2]!, vigencia[3]!) : null,
    validUntil: vigencia ? toIso(vigencia[4]!, vigencia[5]!, vigencia[6]!) : null,
    verifier: hora ? hora[2]! : null,
    issuedAt: hora ? hora[1]! : null,
  };
}
