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
 *
 * 默认地址是 FastAPI 的应用级规范路径 /openapi.json。
 * 后端 docs_url 为 /api/docs，但规范本身不在 /api 前缀下（/api/openapi.json 会 404）。
 */
import { execFileSync } from "node:child_process";
import { writeFileSync, mkdirSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, "..");

const specUrl = process.argv[2] ?? "http://127.0.0.1:8000/openapi.json";

console.log(`Fetching OpenAPI spec from ${specUrl}`);
const response = await fetch(specUrl);
if (!response.ok) {
  throw new Error(`OpenAPI fetch failed: HTTP ${response.status} (${specUrl})`);
}

// 错误地址可能返回 HTML（例如 SPA 回退页）。先看响应体能否解析为 JSON，
// 避免把 HTML 写进快照后再由类型生成器给出难以定位的报错。
const body = await response.text();
let spec;
try {
  spec = JSON.parse(body);
} catch {
  const preview = body.slice(0, 120).replace(/\s+/g, " ");
  throw new Error(`OpenAPI response is not JSON (${specUrl}): ${preview}`);
}
if (typeof spec !== "object" || spec === null || !("openapi" in spec)) {
  throw new Error(`OpenAPI response is missing the "openapi" field (${specUrl})`);
}

// Keep the raw spec next to the generated file so types can be reviewed and
// diffed without hitting the backend.
const specPath = resolve(root, "openapi.json");
mkdirSync(dirname(specPath), { recursive: true });
writeFileSync(specPath, JSON.stringify(spec, null, 2) + "\n", "utf8");

const out = resolve(root, "src/api/schema.ts");
// 直接用当前 Node 运行本地依赖的入口，而不是 `npx`：Windows 上 Node 不允许
// 不经 shell 启动 npx.cmd（EINVAL），这样写也不依赖网络或全局安装。
const nodeModules = resolve(root, "node_modules");
const run = (entry, args) =>
  execFileSync(process.execPath, [resolve(nodeModules, entry), ...args], {
    cwd: root,
    stdio: "inherit",
  });
run("openapi-typescript/bin/cli.js", [specPath, "-o", out]);

// 生成器输出与仓库 Prettier 风格对齐，保证连续两次生成得到相同产物，
// 也避免 format:check 把生成文件计为未格式化。
run("prettier/bin/prettier.cjs", ["--write", specPath, out]);
console.log(`Wrote ${out}`);
