import { CCMA_MESSAGES, CCMA_MIN_PERIOD, ccmaPeriodPresets } from "@arquita/arca";

import type { GestionScreens, LauncherProps } from "../types.ts";
import { ccma } from "./meta.ts";
import { CcmaSetup } from "./setup.tsx";

/** The quick choices and copy come from the operation: only the server can read them. */
function CcmaLauncher(props: LauncherProps) {
  return (
    <CcmaSetup
      {...props}
      config={{
        presets: ccmaPeriodPresets(props.today).map(({ id, label, periodFrom, periodTo }) => ({
          id,
          label,
          periodFrom,
          periodTo,
        })),
        minPeriod: CCMA_MIN_PERIOD,
        noOutputs: CCMA_MESSAGES.noOutputs,
      }}
    />
  );
}

export const ccmaScreens: GestionScreens = { id: ccma.id, Launcher: CcmaLauncher };
