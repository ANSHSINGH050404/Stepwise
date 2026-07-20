/**
 * Start a Stepwise worker for the basic examples.
 *
 *   STEPWISE_API_URL=http://localhost:4100 \
 *   STEPWISE_WORKER_TOKEN=wk_dev_… \
 *   bun run examples/basic/src/worker.ts
 */
import { startWorker } from "@stepwise/worker";
import { allTasks } from "./tasks";

const baseUrl = process.env.STEPWISE_API_URL ?? "http://localhost:4100";
const workerToken = process.env.STEPWISE_WORKER_TOKEN;

if (!workerToken) {
  console.error("Set STEPWISE_WORKER_TOKEN (wk_… from project create/rotate)");
  process.exit(1);
}

const worker = await startWorker({
  baseUrl,
  workerToken,
  tasks: allTasks,
  maxConcurrent: 2,
  version: "0.0.1",
});

console.log(`basic worker running as ${worker.id}`);

function shutdown() {
  worker.stop();
  process.exit(0);
}

process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
