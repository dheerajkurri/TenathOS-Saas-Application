import cors from "cors";
import express from "express";
import helmet from "helmet";
import { config } from "./config/env.js";
import { errorHandler } from "./middleware/errorHandler.js";
import { requestId } from "./middleware/requestId.js";
import authRoutes from "./routes/authRoutes.js";
import organizationRoutes from "./routes/organizationRoutes.js";
import dashboardRoutes from "./routes/dashboardRoutes.js";

const app = express();

app.use(requestId);
app.use(helmet());
app.use(
  cors({
    origin: config.clientOrigin,
    methods: ["GET", "POST", "PATCH"],
    exposedHeaders: ["X-Request-ID"],
  })
);
app.use(express.json({ limit: "10kb" }));

app.get("/api/health", (req, res) => {
  res.status(200).json({ status: "ok" });
});

app.use("/api/auth", authRoutes);
app.use("/api/organizations", organizationRoutes);
app.use("/api/dashboard", dashboardRoutes);
app.use((req, res) => {
  res.status(404).json({ message: "Route not found.", requestId: req.requestId });
});
app.use(errorHandler);

export default app;
