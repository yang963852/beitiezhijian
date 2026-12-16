/**
 * 编年三维朝代树的页面级契约：题签年代格式、近景返回后的滚动与焦点恢复、
 * 仅知朝代的作品可读，以及 WebGL 不可用时回退二维列表并可重新加载。
 * 场景模块被 mock，只验证页面状态与路由配合，不渲染真实 WebGL。
 */

import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter, Route, Routes, useLocation, useNavigate } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { LocaleProvider } from "../src/i18n";
import { ThemeProvider } from "../src/theme";
import { CataloguePage } from "../src/pages/CataloguePage";

const webglState = vi.hoisted(() => ({ supported: true }));

vi.mock("../src/features/chronology/webgl-support", () => ({
  supportsWebgl2: () => webglState.supported,
}));

const scene = vi.hoisted(() => ({ dispose: vi.fn(), rotate: vi.fn() }));
vi.mock("../src/features/chronology/scene", () => ({
  treeHeight: () => 600,
  mountTree: () => ({
    ...scene,
    canvas: document.createElement("canvas"),
    approach: (_: number, done: () => void) => done(),
  }),
}));

const dynasties = [
  { id: "tang", zh: "唐", en: "Tang", start_year: 618, end_year: 907, sort_order: 0 },
  { id: "open", zh: "开放", en: "Open", start_year: 1900, end_year: null, sort_order: 1 },
];

const work = {
  id: "w1",
  title_zh: "九成宫醴泉铭",
  title_en: null,
  study_category: "bei",
  dynasty_id: "tang",
  dynasty_qualifier: null,
  composition_date: {},
  chronology: { kind: "certain", start_year: 632, end_year: 632 },
  script: "楷书",
  object_count: 0,
  surviving_object_count: 0,
  collections: [],
};

/** 年代待考：不能上轴，也不给它们编造窗口。 */
const pendingWork = {
  ...work,
  chronology: { kind: "dynasty", start_year: null, end_year: null },
};

function jsonResponse(body: unknown) {
  return new Response(JSON.stringify(body), {
    status: 200,
    headers: { "Content-Type": "application/json" },
  });
}

function mockApi(items: unknown[] = [work], periods = dynasties) {
  return vi.fn((url: string) => {
    if (url.includes("/api/dynasties")) return Promise.resolve(jsonResponse(periods));
    if (url.includes("/api/works")) {
      return Promise.resolve(jsonResponse({ items, total: items.length, page: 1, limit: 100 }));
    }
    return Promise.reject(new Error(`unexpected ${url}`));
  });
}

function LocationProbe() {
  const location = useLocation();
  return (
    <output data-testid="location">
      {`${location.pathname}${location.search}${location.hash}`}
    </output>
  );
}

function BackButton() {
  const navigate = useNavigate();
  return (
    <button type="button" onClick={() => navigate(-1)}>
      back
    </button>
  );
}

function renderPage(initialEntries: string[], locale = "zh") {
  localStorage.setItem("beitie.locale", locale);
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={queryClient}>
      <LocaleProvider>
        <ThemeProvider>
          <MemoryRouter initialEntries={initialEntries}>
            {/* 作品详情用独立路由：离开编年页会卸载它，后退时才会重新挂载。 */}
            <Routes>
              <Route path="/chronology" element={<CataloguePage />} />
              <Route path="/works/:workId" element={<p>作品详情</p>} />
              <Route path="*" element={<CataloguePage />} />
            </Routes>
            <LocationProbe />
            <BackButton />
          </MemoryRouter>
        </ThemeProvider>
      </LocaleProvider>
    </QueryClientProvider>
  );
}

beforeEach(() => {
  webglState.supported = true;
});

afterEach(() => {
  vi.restoreAllMocks();
  localStorage.clear();
});

async function openTree() {
  await userEvent.click(await screen.findByRole("button", { name: "朝代树" }));
  return screen.findByRole("button", { name: /^唐/ });
}
describe("朝代树", () => {
  it("英文题签缩短公元前区间，跨纪元和读屏标签保留年代标识", async () => {
    vi.stubGlobal(
      "fetch",
      mockApi(
        [],
        [
          { ...dynasties[0], id: "qin", en: "Qin", start_year: -221, end_year: -206 },
          { ...dynasties[1], id: "han", en: "Western Han", start_year: -206, end_year: 9 },
        ]
      )
    );
    renderPage(["/chronology"], "en");
    await userEvent.click(await screen.findByRole("button", { name: "Dynasty tree" }));
    const qin = await screen.findByRole("button", { name: /^Qin 221 BCE–206 BCE/ });
    expect(qin).toHaveTextContent("221–206 BCE");
    expect(screen.getByRole("button", { name: /^Western Han/ })).toHaveTextContent("206 BCE–9");
  });
  it("总览只展示朝代，点选后展示作品，后退保留枝干位置与筛选", async () => {
    vi.stubGlobal("fetch", mockApi());
    renderPage(["/chronology?q=铭"]);
    const tang = await openTree();
    expect(screen.queryByText(work.title_zh)).toBeNull();
    await userEvent.keyboard("{ArrowLeft}");
    await userEvent.click(tang);
    const link = await screen.findByRole("link", { name: /九成宫/ });
    expect(link).toHaveAttribute("href", "/works/w1");
    const pan = link.closest(".tree-pan")!;
    pan.scrollLeft = 123;
    await userEvent.click(link);
    await screen.findByText("作品详情");
    await userEvent.click(screen.getByRole("button", { name: "back" }));
    const restored = await screen.findByRole("link", { name: /九成宫/ });
    expect(restored.closest(".tree-pan")?.scrollLeft).toBe(123);
    expect(restored).toHaveFocus();
    expect(screen.getByTestId("location")).toHaveTextContent("?q=铭#work-w1");
    await userEvent.keyboard("{Escape}");
    expect(await screen.findByRole("button", { name: /^唐/ })).toHaveFocus();
    await userEvent.keyboard("{ArrowRight}");
    expect(scene.rotate).toHaveBeenCalled();
    expect(scene.dispose).toHaveBeenCalled();
  });
  it("仅知朝代的作品也可从枝尾直接打开", async () => {
    vi.stubGlobal("fetch", mockApi([pendingWork]));
    renderPage(["/chronology"]);
    await userEvent.click(await openTree());
    expect(await screen.findByText("纪年未定")).toBeInTheDocument();
    expect(screen.getByText("唐（仅朝代）")).toBeInTheDocument();
    expect(screen.getByText("唐（仅朝代）").closest(".tree-pan")?.scrollLeft).toBeGreaterThan(0);
    expect(screen.getByRole("link", { name: /九成宫/ })).toHaveAttribute("href", "/works/w1");
    await userEvent.click(screen.getByRole("button", { name: /返回全树/ }));
    await userEvent.click(await screen.findByRole("button", { name: /开放/ }));
    expect(screen.getByText("这一朝暂无符合条件的作品。")).toBeInTheDocument();
  });
  it("WebGL 不可用时保留二维列表，恢复后可重试", async () => {
    webglState.supported = false;
    vi.stubGlobal("fetch", mockApi());
    renderPage(["/chronology?year=632"]);
    await userEvent.click(await screen.findByRole("button", { name: "朝代树" }));
    expect(await screen.findByText(/浏览器不支持 WebGL 2/)).toBeInTheDocument();
    expect(screen.getByText(work.title_zh)).toBeInTheDocument();
    webglState.supported = true;
    await userEvent.click(screen.getByRole("button", { name: "重新加载" }));
    expect(await screen.findByRole("button", { name: /^唐/ })).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "二维列表" }));
    expect(screen.getByTestId("location")).toHaveTextContent("year=632");
  });
});
