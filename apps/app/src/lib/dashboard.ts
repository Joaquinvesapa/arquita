import "server-only";
import { prisma } from "@arquita/db";

import type { AttentionCount, AttentionInput } from "./dashboard-view.ts";
import { publicOperationIds } from "./gestion-operations.ts";
import { jobPhase, runProgress, type RunProgress } from "./gestion-states.ts";

/** Failed gestiones older than this no longer show in «Para revisar». */
const FAILED_RUNS_WINDOW_DAYS = 30;

export interface DashboardRun {
  id: string;
  operationId: string;
  progress: RunProgress;
  /** Every job still waits in the queue: nothing started yet. */
  queued: boolean;
}

export interface DashboardData {
  /** Registered clients, active and inactive. */
  clients: number;
  /** Public gestiones ever launched (internal runs such as verify-credential excluded). */
  gestiones: number;
  /** Jobs of public gestiones that finished well: one client or person processed in ARCA. */
  completedJobs: number;
  /** Date of the last gestión of each public service that ran at least once. */
  lastRunAt: Record<string, Date>;
  /** Gestiones queued or running, newest first (the same set as the sidebar badge). */
  running: DashboardRun[];
  attention: AttentionInput;
}

async function countWithOnlyId(
  count: Promise<number>,
  first: Promise<{ id: string } | null>,
): Promise<AttentionCount> {
  const [n, row] = await Promise.all([count, first]);
  return { count: n, onlyId: n === 1 ? (row?.id ?? null) : null };
}

/** Figures of the home dashboard for one accountant; every query is scoped to `userId`. */
export async function getDashboard(userId: string, now = new Date()): Promise<DashboardData> {
  const publicRuns = { userId, operationType: { in: publicOperationIds() } };
  const activeKey = (lastLoginOk: boolean | null) => ({
    userId,
    active: true,
    credential: { is: { lastLoginOk } },
  });
  const failedRun = {
    ...publicRuns,
    status: { in: ["PARTIAL" as const, "FAILED" as const] },
    createdAt: { gte: new Date(now.getTime() - FAILED_RUNS_WINDOW_DAYS * 86_400_000) },
  };

  const [
    clients,
    gestiones,
    completedJobs,
    lastRuns,
    runs,
    rejectedKeys,
    untestedKeys,
    failedRuns,
  ] = await Promise.all([
    prisma.client.count({ where: { userId } }),
    prisma.operationRun.count({ where: publicRuns }),
    prisma.operationJob.count({ where: { status: "SUCCEEDED", run: publicRuns } }),
    // Newest run of each service: distinct keeps the first row of each operationType.
    prisma.operationRun.findMany({
      where: publicRuns,
      distinct: ["operationType"],
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      select: { operationType: true, createdAt: true },
    }),
    prisma.operationRun.findMany({
      where: { ...publicRuns, status: { in: ["PENDING", "RUNNING"] } },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      select: {
        id: true,
        operationType: true,
        jobs: { select: { status: true, step: true, attempts: true, error: true } },
      },
    }),
    countWithOnlyId(
      prisma.client.count({ where: activeKey(false) }),
      prisma.client.findFirst({ where: activeKey(false), select: { id: true } }),
    ),
    countWithOnlyId(
      prisma.client.count({ where: activeKey(null) }),
      prisma.client.findFirst({ where: activeKey(null), select: { id: true } }),
    ),
    countWithOnlyId(
      prisma.operationRun.count({ where: failedRun }),
      prisma.operationRun.findFirst({ where: failedRun, select: { id: true } }),
    ),
  ]);

  const lastRunAt: Record<string, Date> = Object.fromEntries(
    lastRuns.map((row) => [row.operationType, row.createdAt]),
  );

  return {
    clients,
    gestiones,
    completedJobs,
    lastRunAt,
    running: runs.map((run) => {
      const phases = run.jobs.map((job) => jobPhase(job));
      return {
        id: run.id,
        operationId: run.operationType,
        progress: runProgress(phases),
        queued: phases.length > 0 && phases.every((phase) => phase === "queue"),
      };
    }),
    attention: { rejectedKeys, untestedKeys, failedRuns },
  };
}
