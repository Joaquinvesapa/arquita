/**
 * A line made of straight stretches and quarter turns that knows how long it is at each corner:
 * drawing it little by little (stroke-dashoffset) needs that length, not the coordinates.
 */
export class Line {
  d: string;
  length = 0;
  private x: number;
  private y: number;

  constructor(x: number, y: number) {
    this.d = `M${x},${y}`;
    this.x = x;
    this.y = y;
  }

  vertical(y: number): this {
    this.length += Math.abs(y - this.y);
    this.d += `V${y}`;
    this.y = y;
    return this;
  }

  horizontal(x: number): this {
    this.length += Math.abs(x - this.x);
    this.d += `H${x}`;
    this.x = x;
    return this;
  }

  /** A quarter of a circle, or of an ellipse, that ends at x,y. */
  turn(x: number, y: number, side: "left" | "right"): this {
    const rx = Math.abs(x - this.x);
    const ry = Math.abs(y - this.y);
    this.length += quarter(rx, ry);
    this.d += `A${rx},${ry} 0 0 ${side === "right" ? 1 : 0} ${x},${y}`;
    this.x = x;
    this.y = y;
    return this;
  }
}

/** Ramanujan's length of an ellipse, a quarter of it. Exact for a circle. */
function quarter(rx: number, ry: number): number {
  const h = ((rx - ry) / (rx + ry)) ** 2;
  return (Math.PI / 4) * (rx + ry) * (1 + (3 * h) / (10 + Math.sqrt(4 - 3 * h)));
}
