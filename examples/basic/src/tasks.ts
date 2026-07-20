import { task } from "@stepwise/sdk";

/**
 * Simple durable hello — one step, short sleep, another step.
 */
export const helloWorld = task<{ name?: string }, { message: string }>({
  id: "hello-world",
  retry: { maxAttempts: 3, minTimeoutMs: 500 },
  run: async (payload, { step, ctx }) => {
    const name = await step.run("greet-name", async () => {
      return payload.name ?? "world";
    });

    await step.sleep("brief-pause", "2s");

    const message = await step.run("compose", async () => {
      return `Hello, ${name}! (attempt ${ctx.attempt})`;
    });

    return { message };
  },
});

/**
 * Human-in-the-loop style: wait for external token completion.
 */
export const needsApproval = task<
  { item?: string },
  { approved: boolean; item: string; note?: string }
>({
  id: "needs-approval",
  retry: { maxAttempts: 1 },
  run: async (payload, { step }) => {
    const item = await step.run("load-item", async () => {
      return payload.item ?? "untitled";
    });

    const decision = (await step.waitForToken("approval", {
      timeoutMs: 7 * 24 * 60 * 60 * 1000,
    })) as { approved?: boolean; note?: string } | null;

    const approved = Boolean(decision?.approved);

    return {
      approved,
      item,
      note: decision?.note,
    };
  },
});

export const allTasks = [helloWorld, needsApproval];
