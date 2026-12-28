import type * as React from "react";

/*
 * The elements of a table with their role written: where a table does not fit, its rows are
 * displayed as blocks, and a browser can take the role of a table from an element that is not
 * displayed as one. Each list decides its columns, and where each cell goes in the block.
 */

/* oxlint-disable jsx-a11y/no-redundant-roles, jsx-a11y/no-interactive-element-to-noninteractive-role --
   see above. */

export function Table(props: React.ComponentProps<"table">) {
  return <table role="table" {...props} />;
}

export function TableHead(props: React.ComponentProps<"thead">) {
  return <thead role="rowgroup" {...props} />;
}

export function TableBody(props: React.ComponentProps<"tbody">) {
  return <tbody role="rowgroup" {...props} />;
}

export function TableRow(props: React.ComponentProps<"tr">) {
  return <tr role="row" {...props} />;
}

/** The title of a column. */
export function TableTitle(props: React.ComponentProps<"th">) {
  return <th role="columnheader" scope="col" {...props} />;
}

export function TableCell(props: React.ComponentProps<"td">) {
  return <td role="cell" {...props} />;
}
