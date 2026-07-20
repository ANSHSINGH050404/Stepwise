import { createApp } from "./app";
import { config } from "./config";
import { prisma } from "@stepwise/db";
import { startScheduler, stopScheduler } from "./services/scheduler";

const app = createApp();

const server = Bun.serve({
  port: config.port,
  fetch: app.fetch,
});

startScheduler(1000);

console.log(
  `stepwise control-api listening on http://localhost:${server.port}`,
);

async function shutdown() {
  console.log("shutting down…");
  stopScheduler();
  await prisma.$disconnect();
  process.exit(0);
}

process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
