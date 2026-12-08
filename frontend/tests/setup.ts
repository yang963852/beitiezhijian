// Vitest 测试全局设置文件
import "@testing-library/jest-dom/vitest";  // DOM 匹配器扩展（toBeInTheDocument 等）
import { cleanup } from "@testing-library/react";  // React Testing Library 清理
import { afterEach } from "vitest";

// RTL 不会在测试框架注入钩子时自动清理，需手动注册
afterEach(() => {
  cleanup();  // 每个测试后卸载 React 组件，避免状态泄漏
});
