import { ArcaError } from "../../errors.ts";

/** Bump when the parser changes what it accepts or returns; stored with every result. */
export const PARSER_VERSION = "v2";

type ColumnType = "date" | "text" | "integer" | "decimal";

/**
 * The RECIBIDOS header observed live on 2026-12-03 (service v2.2.7): `;` separated,
 * UTF-8, quoted header, ISO dates, comma decimals, 30 columns. Kept as the reference
 * layout for tests and the fake ARCA; the parser itself is header-driven because ARCA
 * changed the export layout in September 2025 and the EMITIDOS header was not observed.
 */
const V1_COLUMNS = [
  ["Fecha de Emisión", "date"],
  ["Tipo de Comprobante", "integer"],
  ["Punto de Venta", "integer"],
  ["Número Desde", "integer"],
  ["Número Hasta", "integer"],
  ["Cód. Autorización", "text"],
  ["Tipo Doc. Emisor", "text"],
  ["Nro. Doc. Emisor", "text"],
  ["Denominación Emisor", "text"],
  ["Tipo Doc. Receptor", "text"],
  ["Nro. Doc. Receptor", "text"],
  ["Tipo Cambio", "decimal"],
  ["Moneda", "text"],
  ["Imp. Neto Gravado IVA 0%", "decimal"],
  ["IVA 2,5%", "decimal"],
  ["Imp. Neto Gravado IVA 2,5%", "decimal"],
  ["IVA 5%", "decimal"],
  ["Imp. Neto Gravado IVA 5%", "decimal"],
  ["IVA 10,5%", "decimal"],
  ["Imp. Neto Gravado IVA 10,5%", "decimal"],
  ["IVA 21%", "decimal"],
  ["Imp. Neto Gravado IVA 21%", "decimal"],
  ["IVA 27%", "decimal"],
  ["Imp. Neto Gravado IVA 27%", "decimal"],
  ["Imp. Neto Gravado Total", "decimal"],
  ["Imp. Neto No Gravado", "decimal"],
  ["Imp. Op. Exentas", "decimal"],
  ["Otros Tributos", "decimal"],
  ["Total IVA", "decimal"],
  ["Imp. Total", "decimal"],
] as const satisfies ReadonlyArray<readonly [string, ColumnType]>;

export const V1_HEADERS = V1_COLUMNS.map(([name]) => name);

export type CellValue = string | number | null;

export interface CsvColumn {
  name: string;
  type: ColumnType;
}

/** Which export layout the header looks like; "other" when it is neither. */
export type CsvLayout = "recibidos" | "emitidos" | "other";

export interface ParsedComprobantes {
  parserVersion: string;
  layout: CsvLayout;
  columns: CsvColumn[];
  /** One array per comprobante, aligned with `columns`. Empty cells are null. */
  rows: CellValue[][];
}

function formatChanged(): ArcaError {
  // Never include cell contents: they hold names, CUITs and amounts.
  return new ArcaError("EXPORT_FORMAT_CHANGED", "ARCA cambió el formato del CSV");
}

/** RFC 4180-style reader with `;` as separator. Quoted cells may hold `;`, quotes and newlines. */
function readRecords(text: string): string[][] {
  const records: string[][] = [];
  let record: string[] = [];
  let cell = "";
  let quoted = false;
  let cellStarted = false;
  const endCell = () => {
    record.push(cell);
    cell = "";
    cellStarted = false;
  };
  const endRecord = () => {
    endCell();
    if (record.length > 1 || record[0] !== "") records.push(record);
    record = [];
  };
  for (let i = 0; i < text.length; i += 1) {
    const char = text[i]!;
    if (quoted) {
      if (char === '"') {
        if (text[i + 1] === '"') {
          cell += '"';
          i += 1;
        } else {
          quoted = false;
        }
      } else {
        cell += char;
      }
    } else if (char === '"' && !cellStarted) {
      quoted = true;
      cellStarted = true;
    } else if (char === ";") {
      endCell();
    } else if (char === "\r" || char === "\n") {
      if (char === "\r" && text[i + 1] === "\n") i += 1;
      endRecord();
    } else {
      cell += char;
      cellStarted = true;
    }
  }
  if (quoted) throw formatChanged();
  if (cellStarted || cell !== "" || record.length > 0) endRecord();
  return records;
}

/** Header label for comparisons: no BOM, quotes or accents, lowercase, single spaces. */
function normalizeName(name: string): string {
  return name
    .replace(/^\uFEFF/, "")
    .replaceAll('"', "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * The normalized header labels of a CSV, or [] when it has none. Safe to log: they are
 * ARCA's fixed column labels, never client data.
 */
export function csvHeaderNames(text: string): string[] {
  try {
    return (readRecords(text.replace(/^\uFEFF/, ""))[0] ?? []).map(normalizeName);
  } catch {
    return [];
  }
}

const CORE_COLUMNS = [
  "fecha de emision",
  "tipo de comprobante",
  "punto de venta",
  "numero desde",
  "imp. total",
];

const DECIMAL_EXACT = new Set(["otros tributos", "total iva", "tipo cambio"]);

/** Column type from its normalized name; CUITs, CAE and denominations stay text. */
function typeOf(normalized: string): ColumnType {
  if (normalized.startsWith("fecha")) return "date";
  if (
    normalized.startsWith("imp.") ||
    normalized.startsWith("iva ") ||
    DECIMAL_EXACT.has(normalized)
  ) {
    return "decimal";
  }
  if (
    normalized === "punto de venta" ||
    normalized === "tipo de comprobante" ||
    normalized.startsWith("numero ") ||
    normalized.startsWith("tipo doc.")
  ) {
    return "integer";
  }
  return "text";
}

function detectLayout(names: readonly string[]): CsvLayout {
  if (names.includes("denominacion emisor")) return "recibidos";
  if (names.includes("denominacion receptor") || names.includes("nro. doc. receptor")) {
    return "emitidos";
  }
  return "other";
}

function convert(raw: string, type: ColumnType): CellValue {
  const value = raw.trim();
  if (value === "") return null;
  switch (type) {
    case "text":
      return value;
    case "date": {
      if (/^\d{4}-\d{2}-\d{2}$/.test(value)) return value;
      const local = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(value);
      if (!local) throw formatChanged();
      return `${local[3]}-${local[2]}-${local[1]}`;
    }
    case "integer":
      // Numeric when it is, text otherwise (a code ARCA may extend with letters).
      return /^\d{1,15}$/.test(value) ? Number(value) : value;
    case "decimal":
      // Strict on purpose: a thousands separator would mean a layout change.
      if (!/^-?\d+(,\d+)?$/.test(value)) throw formatChanged();
      return Number(value.replace(",", "."));
  }
}

/**
 * Parses ARCA's CSV export, header-driven: columns are matched by normalized name,
 * the five core columns are required, every other column is kept in its original
 * order and typed by name, and the layout (recibidos/emitidos/other) is recorded.
 * A missing core column, a ragged row or a malformed date or amount throws a
 * non-retryable EXPORT_FORMAT_CHANGED.
 */
export function parseMisComprobantesCsv(text: string): ParsedComprobantes {
  const records = readRecords(text.replace(/^\uFEFF/, ""));
  const header = records[0];
  if (header === undefined) throw formatChanged();
  const names = header.map(normalizeName);
  if (!CORE_COLUMNS.every((core) => names.includes(core))) throw formatChanged();
  const columns: CsvColumn[] = header.map((original, index) => ({
    name: original
      .replace(/^\uFEFF/, "")
      .replaceAll('"', "")
      .trim(),
    type: typeOf(names[index]!),
  }));
  const rows = records.slice(1).map((record) => {
    if (record.length !== columns.length) throw formatChanged();
    return record.map((raw, index) => convert(raw, columns[index]!.type));
  });
  return { parserVersion: PARSER_VERSION, layout: detectLayout(names), columns, rows };
}
