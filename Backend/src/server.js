import app from "./app.js";
import { connectDatabase } from "./config/database.js";
import { config } from "./config/env.js";

async function startServer() {
  await connectDatabase();

  const server = app.listen(config.port, () => {
    console.log(`TenantOS API listening on http://localhost:${config.port}`);
  });

  const shutdown = (signal) => {
    console.log(`${signal} received. Closing HTTP server.`);
    server.close(async (error) => {
      if (error) {
        console.error("Failed to close HTTP server cleanly.", error);
        process.exitCode = 1;
      }

      const mongoose = await import("mongoose");
      await mongoose.default.disconnect();
    });
  };

  process.once("SIGINT", () => shutdown("SIGINT"));
  process.once("SIGTERM", () => shutdown("SIGTERM"));
}

startServer().catch((error) => {
  console.error("Failed to start TenantOS API.", error);
  process.exitCode = 1;
});
