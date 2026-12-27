import { CCMA_MESSAGES, CCMA_MIN_PERIOD, ccmaPeriodPresets } from "@arquita/arca/operations/ccma";

import type { GestionScreens } from "../types.ts";
import { ccma } from "./meta.ts";
import { CcmaResults } from "./results.tsx";
import { CcmaSetup } from "./setup.tsx";

export const ccmaScreens: GestionScreens = {
  id: ccma.id,
  // The quick choices and copy come from the operation: only the server can read them.
  launcher: (props) => (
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
  ),
  results: (props) => <CcmaResults {...props} />,
};
