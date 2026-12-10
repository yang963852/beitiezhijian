// Vitest 测试全局设置文件
import "@testing-library/jest-dom/vitest"; // DOM 匹配器扩展（toBeInTheDocument 等）
import { cleanup } from "@testing-library/react"; // React Testing Library 清理
import { afterEach } from "vitest";

// 路由页面是懒加载的：测试中途首次 import 笔记详情页要连带加载 react-markdown 的模块图，
// 冷启动可能超过 Testing Library 默认的 1000ms 异步等待上限，断言就停在 route-loading 上。
// 这里预热 react-markdown，让模块缓存提前就绪；它只在 /notes/:id 的懒加载块里用到，
// 列表页不加载。不改产品代码，也不放宽任何等待上限。
await import("react-markdown");

// RTL 不会在测试框架注入钩子时自动清理，需手动注册
afterEach(() => {
  cleanup(); // 每个测试后卸载 React 组件，避免状态泄漏
});
