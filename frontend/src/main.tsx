/**
 * 应用入口：挂载 #root，挂载全局样式。
 * Tailwind 通过 CSS @import 引入，无需 JS 侧注册。
 */
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App";
import "./styles/index.css";

const container = document.getElementById("root");
if (!container) throw new Error("#root missing from index.html");

createRoot(container).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
