import { Button } from "@arquita/ui/components/button";

import { LOGIN_URL, TRY_URL } from "../links";
import type { StopName } from "./stop";

export const bigButton =
  "h-13 rounded-lg px-5.5 text-[17px] lg:h-14 lg:px-8 lg:text-lg focus-visible:ring-offset-3";

export function Actions({ at }: { at: StopName }) {
  return (
    <div className="actions">
      <Button asChild className={bigButton}>
        <a href={LOGIN_URL} data-at={at}>
          Ingresar
        </a>
      </Button>
      <Button asChild variant="outline" className={bigButton}>
        {TRY_URL ? (
          <a href={TRY_URL} data-at={at}>
            Quiero probarlo
          </a>
        ) : (
          <span>Quiero probarlo</span>
        )}
      </Button>
    </div>
  );
}
