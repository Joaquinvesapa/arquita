import { describe, expect, it } from "vitest";

import {
  OPERATION_JOB_MAX_ATTEMPTS,
  OPERATION_JOB_QUEUE,
  OPERATION_JOB_QUEUE_OPTIONS,
  operationJobSendOptions,
} from "./queue.ts";

describe("operation job queue", () => {
  it("is a new singleton queue, so only one job per key runs at a time", () => {
    expect(OPERATION_JOB_QUEUE).not.toBe("operation-job");
    expect(OPERATION_JOB_QUEUE_OPTIONS).toMatchObject({
      policy: "singleton",
      retryLimit: 2,
      retryBackoff: true,
      retryDelayMax: 900,
    });
    expect(OPERATION_JOB_QUEUE_OPTIONS.heartbeatSeconds).toBeGreaterThanOrEqual(10);
    expect(OPERATION_JOB_MAX_ATTEMPTS).toBe(3);
  });

  it("keys every job by client", () => {
    expect(operationJobSendOptions("client-1")).toEqual({ singletonKey: "client-1" });
  });
});
