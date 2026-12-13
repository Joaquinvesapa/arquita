import { ArcaError } from "../../errors.ts";

/**
 * Pure parsing of CCMA's «ÚLTIMA DEUDA CALCULADA» (P04) table (`div#contenedor`). Layout in
 * docs/arca/ccma.md: rows of 11 `td` (the first a spacer): Detalle | Período | Impuesto |
 * Concepto | Subcpto | Descripción | Fecha Movimiento | Debe | Haber | Saldo. Each (período,
 * impuesto) group ends with a «Saldo» row. US numbers; parentheses are negatives.
 */

/** Debe and Haber of one subconcepto inside a group; null when it had no movement on that side. */
export interface CcmaSides {
  debe: number | null;
  haber: number | null;
}

/** One (período, impuesto) group: one Excel row. */
export interface CcmaGroup {
  /** As ARCA shows it, e.g. "12/2026". */
  period: string;
  impuesto: string;
  concepto: string;
  /** By subconcepto code ("019", "051", ...), movements of each side summed. */
  subconceptos: Record<string, CcmaSides>;
  /** ARCA's «Saldo» row as is (negative = deudor); never recomputed. */
  saldo: number | null;
}

const formatChanged = (detail: string) =>
  new ArcaError("EXPORT_FORMAT_CHANGED", `ARCA cambió el formato de la tabla del CCMA: ${detail}`);

/** Amount in cents ("1,234.56" → 123456, "(1.00)" → -100); null for an empty cell. */
function cents(text: string): number | null {
  const value = text.replace(/\s/g, "");
  if (value === "") return null;
  const match = /^(\()?(-)?(\d{1,3}(?:,\d{3})*|\d+)(?:\.(\d{1,2}))?(\))?$/.exec(value);
  if (!match || Boolean(match[1]) !== Boolean(match[5])) {
    throw formatChanged("un importe tiene un formato desconocido");
  }
  const whole = Number(match[3]!.replace(/,/g, ""));
  const fraction = Number((match[4] ?? "0").padEnd(2, "0"));
  const negative = Boolean(match[1]) || Boolean(match[2]);
  const amount = whole * 100 + fraction;
  return negative ? -amount : amount;
}

/** ARCA's amount as a number: "1,234.56" → 1234.56, "(1,234.56)" → -1234.56, "" → null. */
export function parseCcmaAmount(text: string): number | null {
  const value = cents(text);
  return value === null ? null : value / 100;
}

const ENTITIES: Record<string, string> = { nbsp: " ", amp: "&", lt: "<", gt: ">", quot: '"' };

function cellText(html: string): string {
  return html
    .replace(/<[^>]*>/g, " ")
    .replace(/&(#x[\da-f]+|#\d+|[a-z]+);/gi, (entity, name: string) => {
      if (name.startsWith("#x") || name.startsWith("#X")) {
        return String.fromCodePoint(parseInt(name.slice(2), 16));
      }
      if (name.startsWith("#")) return String.fromCodePoint(Number(name.slice(1)));
      return ENTITIES[name.toLowerCase()] ?? entity;
    })
    .replace(/\s+/g, " ")
    .trim();
}

interface OpenGroup {
  period: string;
  impuesto: string;
  concepto: string;
  sides: Map<string, { debe: number | null; haber: number | null }>;
}

const add = (sum: number | null, value: number | null) =>
  value === null ? sum : (sum ?? 0) + value;

/**
 * Groups the table rows into one entry per (período, impuesto), in ARCA's order. Movements of
 * the same subconcepto and side are summed; the saldo is ARCA's «Saldo» row. An empty table
 * (header only) is a valid empty result.
 */
export function parseCcmaRows(html: string): CcmaGroup[] {
  const groups: CcmaGroup[] = [];
  let open: OpenGroup | undefined;
  for (const row of html.matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/gi)) {
    const cells = [...row[1]!.matchAll(/<td\b[^>]*>([\s\S]*?)<\/td>/gi)].map((cell) =>
      cellText(cell[1]!),
    );
    if (cells.length !== 11) continue;
    const [, , period, impuesto, concepto, subconcepto, description, , debe, haber, saldo] =
      cells as [
        string,
        string,
        string,
        string,
        string,
        string,
        string,
        string,
        string,
        string,
        string,
      ];
    if (description.toLowerCase() === "saldo") {
      const closing = open ?? {
        period,
        impuesto,
        concepto,
        sides: new Map<string, CcmaSides>(),
      };
      groups.push({
        period: closing.period,
        impuesto: closing.impuesto,
        concepto: closing.concepto,
        subconceptos: Object.fromEntries(
          [...closing.sides].map(([code, side]) => [
            code,
            {
              debe: side.debe === null ? null : side.debe / 100,
              haber: side.haber === null ? null : side.haber / 100,
            },
          ]),
        ),
        saldo: parseCcmaAmount(saldo),
      });
      open = undefined;
      continue;
    }
    // Header rows («Período», «Impuesto», ...) carry no period digits.
    if (!/\d/.test(period)) continue;
    if (open && (open.period !== period || open.impuesto !== impuesto)) {
      throw formatChanged("un grupo no terminó con su fila Saldo");
    }
    open ??= { period, impuesto, concepto, sides: new Map() };
    if (open.concepto === "") open.concepto = concepto;
    const side = open.sides.get(subconcepto) ?? { debe: null, haber: null };
    side.debe = add(side.debe, cents(debe));
    side.haber = add(side.haber, cents(haber));
    open.sides.set(subconcepto, side);
  }
  if (open) throw formatChanged("un grupo no terminó con su fila Saldo");
  return groups;
}

export interface CcmaSummary {
  /** «FECHA DE CÁLCULO» as YYYY-MM-DD. */
  calculationDate: string | null;
  totalDeudor: number | null;
  totalAcreedor: number | null;
}

/** Reads the P04 summary from the page text; missing parts are null. */
export function parseCcmaSummary(text: string): CcmaSummary {
  const date = /FECHA DE C[AÁ]LCULO:?\s*(\d{2})\/(\d{2})\/(\d{4})/i.exec(text);
  const total = (label: string) => {
    const match = new RegExp(
      `Total Saldo ${label}:?\\s*(\\(?-?[\\d,]+(?:\\.\\d{1,2})?\\)?)`,
      "i",
    ).exec(text);
    return match ? parseCcmaAmount(match[1]!) : null;
  };
  return {
    calculationDate: date ? `${date[3]}-${date[2]}-${date[1]}` : null,
    totalDeudor: total("Deudor"),
    totalAcreedor: total("Acreedor"),
  };
}
