// Production Node entry for Railway and local `bun run start`.
// Nitro's node-server preset already honours PORT; this forces a public bind address.
import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";

process.env.HOST ||= "0.0.0.0";
process.env.NITRO_HOST ||= process.env.HOST;
if (!process.env.NODE_ENV) process.env.NODE_ENV = "production";

const entry = resolve(".output/server/index.mjs");
if (!existsSync(entry)) {
  console.error("Production build not found. Run the build command first.");
  process.exit(1);
}

await import(pathToFileURL(entry).href);
