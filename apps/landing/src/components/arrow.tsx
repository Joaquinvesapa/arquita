import type { ReactNode } from "react";

import { Icon } from "./icon";
import type { StopName } from "./stop";

/** Asks what comes next and goes there. `at` is the stop where it is seen. */
export function Arrow({ at, to, children }: { at: StopName; to: StopName; children: ReactNode }) {
  return (
    <a className={`arrow arrow-${at}`} href={`#${to}`} data-at={at}>
      <i>
        <Icon name="down" />
      </i>
      {children}
    </a>
  );
}
