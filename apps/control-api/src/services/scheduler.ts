import { prisma, type Prisma } from "@stepwise/db";
import { BETA_LIMITS } from "@stepwise/protocol";

export interface SchedulerStats {
  woke: number;
  expiredTokens: number;
  staleWorkers: number;
  expiredLeases: number;
  prunedRuns: number;
}

/**
 * One scheduler tick: wake sleeps, expire tokens, stale workers, free leases.
 */
export async function runSchedulerTick(): Promise<SchedulerStats> {
  const now = new Date();
  const stats: SchedulerStats = {
    woke: 0,
    expiredTokens: 0,
    staleWorkers: 0,
    expiredLeases: 0,
    prunedRuns: 0,
  };

  // 1. Wake sleeps
  const woke = await prisma.run.updateMany({
    where: {
      status: "waiting",
      wakeAt: { lte: now },
    },
    data: {
      status: "queued",
      wakeAt: null,
      lockedByWorkerId: null,
      lockedUntil: null,
    },
  });
  stats.woke = woke.count;

  // 2. Expire wait tokens + fail waiting runs
  const expired = await prisma.waitToken.findMany({
    where: {
      status: "pending",
      expiresAt: { lte: now },
    },
    take: 100,
  });

  for (const wt of expired) {
    await prisma.$transaction(async (tx) => {
      await tx.waitToken.update({
        where: { id: wt.id },
        data: { status: "expired", completedAt: now },
      });

      const run = await tx.run.findUnique({ where: { id: wt.runId } });
      if (run && run.status === "waiting") {
        const error = {
          message: "Wait token expired",
          name: "WaitTokenExpired",
          nonRetryable: true,
        };
        await tx.run.update({
          where: { id: run.id },
          data: {
            status: "failed",
            error: error as unknown as Prisma.InputJsonValue,
            lockedByWorkerId: null,
            lockedUntil: null,
            wakeAt: null,
            nextRetryAt: null,
            completedAt: now,
          },
        });
      }
    });
    stats.expiredTokens += 1;
  }

  // 3. Stale workers
  const staleBefore = new Date(now.getTime() - BETA_LIMITS.workerStaleAfterMs);
  const stale = await prisma.workerSession.updateMany({
    where: {
      active: true,
      lastHeartbeatAt: { lt: staleBefore },
    },
    data: { active: false },
  });
  stats.staleWorkers = stale.count;

  // 4. Expired leases → re-queue
  const leases = await prisma.run.updateMany({
    where: {
      status: "running",
      lockedUntil: { lt: now },
    },
    data: {
      status: "queued",
      lockedByWorkerId: null,
      lockedUntil: null,
    },
  });
  stats.expiredLeases = leases.count;

  // 5. Soft retention: delete terminal runs older than runRetentionDays
  const cutoff = new Date(
    now.getTime() - BETA_LIMITS.runRetentionDays * 24 * 60 * 60 * 1000,
  );
  const pruned = await prisma.run.deleteMany({
    where: {
      status: { in: ["completed", "failed"] },
      completedAt: { lt: cutoff },
    },
  });
  stats.prunedRuns = pruned.count;

  return stats;
}

let timer: ReturnType<typeof setInterval> | null = null;

export function startScheduler(intervalMs = 1000) {
  if (timer) return;
  timer = setInterval(() => {
    runSchedulerTick().catch((err) => {
      console.error("[scheduler] tick failed", err);
    });
  }, intervalMs);
  // Don't keep process alive solely for scheduler in tests if unref available
  if (typeof timer === "object" && timer && "unref" in timer) {
    (timer as NodeJS.Timeout).unref?.();
  }
  console.log(`[scheduler] started (every ${intervalMs}ms)`);
}

export function stopScheduler() {
  if (timer) {
    clearInterval(timer);
    timer = null;
  }
}
