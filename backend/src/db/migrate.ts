import fs from "fs";
import path from "path";
import { db } from "./client";

export async function runMigrations(): Promise<void> {
  const migrationsDir = path.resolve(__dirname, "../../migrations");
  const files = fs
    .readdirSync(migrationsDir)
    .filter((f) => f.endsWith(".sql"))
    .sort();

  await db.exec(`
    CREATE TABLE IF NOT EXISTS _migrations (
      filename VARCHAR(255) PRIMARY KEY,
      applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
  `);

  const applied = await db.query<{ filename: string }>("SELECT filename FROM _migrations");
  const appliedSet = new Set(applied.rows.map((r) => r.filename));

  for (const file of files) {
    if (appliedSet.has(file)) continue;
    const sql = fs.readFileSync(path.join(migrationsDir, file), "utf-8");
    await db.exec(sql);
    await db.query("INSERT INTO _migrations (filename) VALUES ($1)", [file]);
    console.log(`[db:migrate] Applied ${file}`);
  }
}

if (require.main === module) {
  runMigrations()
    .then(async () => {
      console.log(`[db:migrate] Complete (${db.getDriverName()})`);
      await db.close();
    })
    .catch(async (err) => {
      console.error("[db:migrate] Failed:", err);
      await db.close();
      process.exit(1);
    });
}
