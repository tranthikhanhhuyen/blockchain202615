import path from "path";
import fs from "fs";
import express from "express";
import cors from "cors";
import helmet from "helmet";
import { env } from "./config/env";
import { runMigrations } from "./db/migrate";
import { db } from "./db/client";
import authRoutes from "./routes/auth.routes";
import publicRoutes from "./routes/public.routes";
import adminRoutes from "./routes/admin.routes";
import manufacturerRoutes from "./routes/manufacturer.routes";
import uploadsRoutes from "./routes/uploads.routes";

export function createApp() {
  const app = express();

  app.use(
    helmet({
      crossOriginResourcePolicy: { policy: "cross-origin" }
    })
  );
  app.use(
    cors({
      origin:
        env.CORS_ORIGIN === "*"
          ? true
          : env.CORS_ORIGIN.split(",").map((s) => s.trim()),
      credentials: true
    })
  );
  app.use(express.json({ limit: "5mb" }));
  app.use(express.urlencoded({ extended: true }));

  fs.mkdirSync(env.UPLOADS_DIR, { recursive: true });
  app.use("/uploads", express.static(env.UPLOADS_DIR));
  const bundledUploadsDir = path.resolve(__dirname, "../uploads");
  if (bundledUploadsDir !== env.UPLOADS_DIR && fs.existsSync(bundledUploadsDir)) {
    app.use("/uploads", express.static(bundledUploadsDir));
  }

  app.use("/api/auth", authRoutes);
  app.use("/api/public", publicRoutes);
  app.use("/api/admin", adminRoutes);
  app.use("/api/manufacturer", manufacturerRoutes);
  app.use("/api/uploads", uploadsRoutes);

  app.use((_req, res) => {
    res.status(404).json({ error: "API endpoint not found" });
  });

  app.use(
    (err: any, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
      console.error("[unhandled error]", err);
      res.status(err?.status || 500).json({
        error: err?.message || "Internal server error"
      });
    }
  );

  return app;
}

async function bootstrap() {
  await runMigrations();
  const app = createApp();
  app.listen(env.PORT, () => {
    console.log(
      `[TRUSTCHAIN API] Listening on http://localhost:${env.PORT} (${db.getDriverName()})`
    );
  });
}

if (require.main === module) {
  bootstrap().catch((err) => {
    console.error("[TRUSTCHAIN API] Failed to start:", err);
    process.exit(1);
  });
}
