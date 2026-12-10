/// <reference types="vitest" />
import tailwindcss from "@tailwindcss/vite"; // Tailwind CSS v4 Vite 插件
import react from "@vitejs/plugin-react"; // React JSX 转换插件
import { defineConfig } from "vite";

// 开发：浏览器访问 Vite 5173，/api 代理到 FastAPI 8000（无跨域问题）。
// 生产：Nginx 静态托管 + /api 反向代理。
export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    proxy: {
      // 开发时将 /api 请求代理到后端，前端无需处理跨域
      "/api": { target: "http://127.0.0.1:8000", changeOrigin: true },
    },
  },
  test: {
    environment: "jsdom", // 测试环境：浏览器 DOM 模拟
    setupFiles: ["./tests/setup.ts"], // 测试全局设置
    // Node 26 默认开启内置 Web Storage；未提供 --localstorage-file 时 localStorage
    // 为 undefined，并会遮蔽 jsdom 注入的同名全局。测试进程关闭该特性，改用 jsdom 实现。
    execArgv: ["--no-experimental-webstorage"],
  },
});
