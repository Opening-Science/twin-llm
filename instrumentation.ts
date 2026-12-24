/**
 * Next.js calls `register` once per server process before it serves anything.
 * Validating the environment here turns a missing or unsafe setting into a
 * named crash at boot rather than an error on the first request. The edge
 * runtime is skipped: it never reaches the database or the providers.
 *
 * The umask comes first, so every file the server writes afterwards is
 * owner-only. Then the storage check (#144): personal mode does not start
 * unless the state folder, env files, mesh files and the database connection
 * are open to the owner's OS user only (`infrastructure/startup-order.ts`).
 * Last, the signed anchors of the audit chain and the disclosure ledger
 * (#300): written while the server runs and once more on shutdown. Then the
 * task scheduler (#54): one tick loop per process that runs the person's
 * scheduled skills through the chat's own turn pipeline. With no task it
 * only reads an empty list. Last, a synthetic server with no demo people
 * loads them in the background from the checked archive, when setup left it
 * on disk (`infrastructure/demo-first-start.ts`).
 */
export const register = async (): Promise<void> => {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    const { runStartup } = await import("./infrastructure/startup-order");
    const storage = await import("./infrastructure/storage-runtime");
    const env = await import("./infrastructure/env");
    await runStartup({
      restrictUmask: storage.restrictUmask,
      readEnvironment: () => {
        env.serverEnv();
      },
      checkStorage: storage.checkStorageAtStartup,
    });
    const anchors = await import("./infrastructure/anchor-runtime");
    anchors.startAnchorWriter();
    const tasks = await import("./features/tasks/scheduler-runtime");
    const turns = await import("./features/compare/scheduled-turn-runtime");
    tasks.startTaskScheduler(turns.runScheduledTurn);
    const demo = await import("./infrastructure/demo-first-start-runtime");
    demo.startDemoFirstStart();
  }
};
