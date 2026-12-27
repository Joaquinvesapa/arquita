import { describe, expect, it } from "vitest";

import { outline } from "./outline.ts";

describe("outline", () => {
  it("keeps texts, links, buttons, fields and states, and drops tags, classes and icons", () => {
    expect(
      outline(
        '<div class="x"><h1>T&amp;tulo</h1><p>Uno <b>dos</b><span>tres</span></p>' +
          '<a href="/x" aria-current="true"><svg><path d="M0 0"></path></svg>Ir</a>' +
          '<button type="button" disabled="">Lanzar</button>' +
          '<input type="checkbox" id="c" checked="" aria-label="Elegir"/>' +
          '<select id="m"><option value="1">01</option><option value="2" selected="">02</option></select></div>',
      ),
    ).toBe(
      [
        "# T&tulo",
        "Uno dos tres",
        "[{aria-current=true} Ir](/x) <{disabled} Lanzar>",
        "{input checkbox #c checked aria-label=Elegir}",
        "{select #m} |01 |*02",
      ].join("\n"),
    );
  });
});
