import path from "path";
import dotenv from "dotenv";

dotenv.config({ path: path.resolve(__dirname, "../../.env") });
dotenv.config({ path: path.resolve(__dirname, "../../../.env") });

const IS_VERCEL = Boolean(process.env.VERCEL);

export const env = {
  IS_VERCEL,
  NODE_ENV: process.env.NODE_ENV || (IS_VERCEL ? "production" : "development"),
  PORT: Number(process.env.PORT || 4001),
  CORS_ORIGIN: process.env.CORS_ORIGIN || (IS_VERCEL ? "*" : "http://localhost:5173"),
  PUBLIC_APP_URL:
    process.env.PUBLIC_APP_URL ||
    (process.env.VERCEL_PROJECT_PRODUCTION_URL
      ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`
      : process.env.VERCEL_URL
      ? `https://${process.env.VERCEL_URL}`
      : "http://localhost:5173"),
  JWT_SECRET: process.env.JWT_SECRET || "trustchain-local-dev-jwt-secret-change-in-prod",
  JWT_EXPIRES_IN: process.env.JWT_EXPIRES_IN || "12h",
  DB_DRIVER: (process.env.DB_DRIVER || (process.env.DATABASE_URL ? "postgres" : "pglite")) as
    | "postgres"
    | "pglite",
  DATABASE_URL: process.env.DATABASE_URL || "",
  PGLITE_DATA_DIR: process.env.PGLITE_DATA_DIR
    ? path.resolve(__dirname, "../../", process.env.PGLITE_DATA_DIR)
    : IS_VERCEL
    ? "/tmp/trustchain-pgdata"
    : path.resolve(__dirname, "../.././data/pgdata"),
  UPLOADS_DIR: process.env.UPLOADS_DIR
    ? path.resolve(__dirname, "../../", process.env.UPLOADS_DIR)
    : IS_VERCEL
    ? "/tmp/trustchain-uploads"
    : path.resolve(__dirname, "../../uploads"),
  BLOCKCHAIN_MODE: (
    process.env.BLOCKCHAIN_MODE || (IS_VERCEL && !process.env.BLOCKCHAIN_RPC_URL ? "simulated" : "rpc")
  ) as "rpc" | "simulated",
  BLOCKCHAIN_RPC_URL: process.env.BLOCKCHAIN_RPC_URL || "http://127.0.0.1:8545",
  BLOCKCHAIN_CHAIN_ID: Number(process.env.BLOCKCHAIN_CHAIN_ID || 31337),
  CONTRACTS_DEPLOYMENT_FILE: path.resolve(
    __dirname,
    "../../",
    process.env.CONTRACTS_DEPLOYMENT_FILE || "../blockchain/deployments/localhost.json"
  ),
  SEED_ADMIN_EMAIL: process.env.SEED_ADMIN_EMAIL || "admin@trustchain.io",
  SEED_ADMIN_PASSWORD: process.env.SEED_ADMIN_PASSWORD || "TrustAdmin!2026",
  SEED_MFG_PASSWORD: process.env.SEED_MFG_PASSWORD || "TrustMfg!2026",
  SEED_CONSUMER_EMAIL: process.env.SEED_CONSUMER_EMAIL || "consumer@trustchain.example",
  SEED_CONSUMER_PASSWORD: process.env.SEED_CONSUMER_PASSWORD || "TrustConsumer!2026"
};
