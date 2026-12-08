#!/usr/bin/env node
/**
 * Regenerates src/api/schema.ts from the FastAPI OpenAPI contract.
 *
 * The backend is the single source of truth for the API shape; this script
 * re-derives the TypeScript types instead of hand-editing them. Run it after
 * any backend API change:
 *
 *   backend running on 127.0.0.1:8000, then:  npm run gen:api
 *
 * Usage: node scripts/gen-api.mjs [openapi-url]
 */
import { execFileSync } from "node:child_process";
import { writeFileSync, mkdirSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, "..");

const specUrl = process.argv[2] ?? "http://127.0.0.1:8000/api/openapi.json";

console.log(`Fetching OpenAPI spec from ${specUrl}`);
const spec = await fetch(specUrl).then((res) => {
  if (!res.ok) throw new Error(`OpenAPI fetch failed: HTTP ${res.status}`);
  return res.json();
});

// Keep the raw spec next to the generated file so types can be reviewed and
// diffed without hitting the backend.
const specPath = resolve(root, "openapi.json");
mkdirSync(dirname(specPath), { recursive: true });
writeFileSync(specPath, JSON.stringify(spec, null, 2) + "\n", "utf8");

const out = resolve(root, "src/api/schema.ts");
execFileSync("npx", ["openapi-typescript", specPath, "-o", out], { cwd: root, stdio: "inherit" });
console.log(`Wrote ${out}`);
