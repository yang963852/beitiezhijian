/**
 * 应用入口：挂载 #root，挂载全局样式。
 * Tailwind 通过 CSS @import 引入，无需 JS 侧注册。
 */
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App";
// 自托管中文字体：按 unicode-range 分片，浏览器只下载页面用到的字。
// 思源宋体（Noto Serif SC）承担正文与标题；霞鹜文楷承担楷体点缀。
// 两者均为开源字体（SIL OFL），不依赖访客系统是否安装。
import "@fontsource/noto-serif-sc/400.css";
import "@fontsource/noto-serif-sc/600.css";
import "lxgw-wenkai-webfont/lxgwwenkai-regular.css";
import "./styles/index.css";

const container = document.getElementById("root");
if (!container) throw new Error("#root missing from index.html");

createRoot(container).render(
  <StrictMode>
    <App />
  </StrictMode>
);
