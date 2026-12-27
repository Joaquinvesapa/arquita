/**
 * What a rendered page says, one line per block: its texts, links `[text](href)`, buttons
 * `<text>`, fields `{input ...}`, select options `|text` (`|*text` the chosen one) and badges.
 * Classes and tags are left out, so a refactor of the components keeps the same outline and a
 * change of a text, a link or a state does not.
 */
const TOKEN = /<(\/?)([a-z][a-z0-9]*)((?:\s[^>]*)?)>|([^<]+)/gi;
const INLINE = new Set([
  "a",
  "b",
  "button",
  "i",
  "label",
  "option",
  "small",
  "span",
  "strong",
  "svg",
]);
const ATTRIBUTE = /([a-zA-Z-]+)="([^"]*)"/g;

function decode(text: string): string {
  return text
    .replaceAll("&lt;", "<")
    .replaceAll("&gt;", ">")
    .replaceAll("&quot;", '"')
    .replaceAll("&#x27;", "'")
    .replaceAll("&amp;", "&");
}

function attributesOf(raw: string): Record<string, string> {
  return Object.fromEntries([...raw.matchAll(ATTRIBUTE)].map(([, name, value]) => [name, value]));
}

/** The attributes of an element that the accountant (or a screen reader) notices. */
function notes(tag: string, attributes: Record<string, string>): string {
  const parts: string[] = [];
  if (tag === "input" || tag === "select" || tag === "progress") {
    if (attributes.type) parts.push(attributes.type);
    if (attributes.id) parts.push(`#${attributes.id}`);
    if (attributes.value !== undefined) parts.push(`value=${attributes.value}`);
    if (attributes.max !== undefined) parts.push(`max=${attributes.max}`);
    if (attributes.placeholder) parts.push(`placeholder=${attributes.placeholder}`);
  }
  for (const flag of ["checked", "selected", "disabled"]) {
    if (flag in attributes) parts.push(flag);
  }
  for (const name of ["aria-label", "aria-pressed", "aria-current", "aria-invalid", "title"]) {
    if (attributes[name] !== undefined) parts.push(`${name}=${attributes[name]}`);
  }
  return parts.join(" ");
}

export function outline(html: string): string {
  const lines: string[] = [];
  let line = "";
  let svg = 0;
  const flush = () => {
    const text = decode(line).replace(/\s+/g, " ").trim();
    if (text !== "") lines.push(text);
    line = "";
  };
  const links: string[] = [];
  for (const [, slash, rawTag, rawAttributes = "", text] of html.matchAll(TOKEN)) {
    if (text !== undefined) {
      if (svg === 0) line += text;
      continue;
    }
    const tag = rawTag!.toLowerCase();
    const closing = slash === "/";
    if (tag === "svg") svg += closing ? -1 : 1;
    if (svg > 0 || tag === "svg") continue;
    const attributes = attributesOf(rawAttributes);
    if (!INLINE.has(tag)) flush();
    if (tag === "a") {
      if (closing) line += `](${links.pop()})`;
      else {
        links.push(attributes.href ?? "");
        const extra = notes(tag, attributes);
        line += ` [${extra ? `{${extra}} ` : ""}`;
      }
    } else if (tag === "button") {
      const extra = notes(tag, attributes);
      line += closing ? ">" : ` <${extra ? `{${extra}} ` : ""}`;
    } else if (tag === "option") {
      line += closing ? "" : ` |${"selected" in attributes ? "*" : ""}`;
    } else if (!closing) {
      const extra = notes(tag, attributes);
      if (extra) line += ` {${tag} ${extra}} `;
      else if (tag === "span" || tag === "small") line += " ";
    }
    if (/^h[1-6]$/.test(tag) && !closing) line += `${"#".repeat(Number(tag[1]))} `;
  }
  flush();
  return lines.join("\n");
}
