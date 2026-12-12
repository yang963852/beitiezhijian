/**
 * 编年圆柱入口、时间范围、目录同步与二维列表回退。
 * Timeline3D 被替换为 stub；真实场景在 timeline-scene.test.ts 验证。
 */

import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter, Route, Routes, useLocation, useNavigate } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { LocaleProvider } from "../src/i18n";
import { ThemeProvider } from "../src/theme";
import { CataloguePage } from "../src/pages/CataloguePage";

const timelineImportState = vi.hoisted(() => ({ count: 0 }));
const webglState = vi.hoisted(() => ({ supported: true }));

vi.mock("../src/features/chronology/webgl-support", () => ({
  supportsWebgl2: () => webglState.supported,
}));

vi.mock("../src/features/chronology/Timeline3D", async () => {
  const React = await import("react");
  timelineImportState.count += 1;
  return {
    default: (props: {
      window: { startYear: number; endYear: number };
      onFailure?: (error: Error) => void;
      onSelectWork?: (workId: string) => void;
      onOpenWork?: (workId: string) => void;
    }) =>
      React.createElement(
        "div",
        {
          "data-testid": "timeline-stub",
          "data-window": `${props.window.startYear}-${props.window.endYear}`,
        },
        React.createElement(
          "button",
          {
            type: "button",
            "data-testid": "timeline-fail",
            onClick: () => props.onFailure?.(new Error("low-fps")),
          },
          "fail"
        ),
        React.createElement(
          "button",
          {
            type: "button",
            "data-testid": "timeline-select",
            onClick: () => props.onSelectWork?.("w1"),
          },
          "select"
        ),
        React.createElement(
          "button",
          {
            type: "button",
            "data-testid": "timeline-open",
            onClick: () => props.onOpenWork?.("w1"),
          },
          "open"
        )
      ),
  };
});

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

function mockApi(items: unknown[] = [work]) {
  return vi.fn((url: string) => {
    if (url.includes("/api/dynasties")) return Promise.resolve(jsonResponse(dynasties));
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

function param(name: string): string | null {
  const text = screen.getByTestId("location").textContent ?? "";
  const index = text.indexOf("?");
  return new URLSearchParams(index === -1 ? "" : text.slice(index + 1)).get(name);
}

function directory(container: HTMLElement) {
  return within(container.querySelector(".timeline-directory") as HTMLElement);
}

function renderPage(initialEntries: string[]) {
  localStorage.setItem("beitie.locale", "zh");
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

describe("CataloguePage 3D entry", () => {
  it("loads the cylinder directly and only when requested", async () => {
    vi.stubGlobal("fetch", mockApi());
    renderPage(["/chronology?year=779"]);

    expect(await screen.findByText("九成宫醴泉铭")).toBeInTheDocument();
    expect(timelineImportState.count).toBe(0);

    await userEvent.click(screen.getByRole("button", { name: "三维圆柱" }));

    const stub = await screen.findByTestId("timeline-stub");
    expect(stub).toHaveAttribute("data-window", "754-804");
    expect(timelineImportState.count).toBe(1);

    await userEvent.click(screen.getByRole("button", { name: "二维列表" }));
    await waitFor(() => expect(screen.getByText("九成宫醴泉铭")).toBeInTheDocument());
    expect(screen.queryByTestId("timeline-stub")).not.toBeInTheDocument();
  });

  it("opens a readable fragment from the first certain-year work when nothing is selected", async () => {
    vi.stubGlobal("fetch", mockApi());
    renderPage(["/chronology"]);

    await screen.findByText("九成宫醴泉铭");
    await userEvent.click(screen.getByRole("button", { name: "三维圆柱" }));

    expect(await screen.findByText("从此处展开，前后各 25 年")).toBeInTheDocument();

    expect(await screen.findByTestId("timeline-stub")).toHaveAttribute("data-window", "607-657");
  });

  it("keeps the list and offers periods in place when no work can be placed on the axis", async () => {
    vi.stubGlobal("fetch", mockApi([pendingWork]));
    renderPage(["/chronology"]);

    await screen.findByText("九成宫醴泉铭");
    const before = timelineImportState.count;
    await userEvent.click(screen.getByRole("button", { name: "三维圆柱" }));

    expect(screen.getByText(/当前列表没有可上轴的作品/)).toBeInTheDocument();
    expect(screen.getByText("九成宫醴泉铭")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "开放" })).not.toBeInTheDocument();
    expect(screen.queryByTestId("timeline-stub")).not.toBeInTheDocument();
    expect(timelineImportState.count).toBe(before);

    await userEvent.click(await screen.findByRole("button", { name: "唐" }));
    expect(param("dynasty")).toBe("tang");
  });

  it("keeps the reader in the cylinder when a directory row is chosen", async () => {
    vi.stubGlobal("fetch", mockApi());
    const { container } = renderPage(["/chronology"]);

    await screen.findByText("九成宫醴泉铭");
    await userEvent.click(screen.getByRole("button", { name: "三维圆柱" }));
    await screen.findByTestId("timeline-stub");

    // 单击目录只同步当前项，不跳转（§03：单击预览，再点题名进详情）。
    const row = directory(container).getByRole("button", { name: /九成宫醴泉铭/ });
    row.focus();
    await userEvent.keyboard("{Enter}");

    expect(screen.getByTestId("location").textContent).toBe("/chronology");
    expect(row.closest("li")).toHaveAttribute("aria-current", "true");

    await userEvent.click(screen.getByRole("link", { name: /九成宫醴泉铭 · 详情/ }));
    await waitFor(() => expect(screen.getByTestId("location").textContent).toBe("/works/w1"));
  });

  it("marks the directory row when a marker is picked in the cylinder", async () => {
    vi.stubGlobal("fetch", mockApi());
    const { container } = renderPage(["/chronology"]);

    await screen.findByText("九成宫醴泉铭");
    await userEvent.click(screen.getByRole("button", { name: "三维圆柱" }));
    await screen.findByTestId("timeline-stub");

    await userEvent.click(screen.getByTestId("timeline-select"));

    expect(screen.getByTestId("location").textContent).toBe("/chronology");
    expect(
      directory(container)
        .getByRole("button", { name: /九成宫醴泉铭/ })
        .closest("li")
    ).toHaveAttribute("aria-current", "true");
  });

  it("returns to the cylinder with the same current item after opening a work", async () => {
    vi.stubGlobal("fetch", mockApi());
    const { container } = renderPage(["/chronology"]);

    await screen.findByText("九成宫醴泉铭");
    await userEvent.click(screen.getByRole("button", { name: "三维圆柱" }));
    await screen.findByTestId("timeline-stub");
    await userEvent.click(directory(container).getByRole("button", { name: /九成宫醴泉铭/ }));
    await userEvent.click(screen.getByRole("link", { name: /九成宫醴泉铭 · 详情/ }));
    await waitFor(() => expect(screen.getByTestId("location").textContent).toBe("/works/w1"));

    await userEvent.click(screen.getByRole("button", { name: "back" }));

    // 回到圆柱视图，而不是从头回到列表（§06 随时能回到刚才读到的地方）。
    await waitFor(() =>
      expect(screen.getByTestId("location").textContent).toBe("/chronology#work-w1")
    );
    expect(await screen.findByTestId("timeline-stub")).toBeInTheDocument();
    expect(
      directory(container)
        .getByRole("button", { name: /九成宫醴泉铭/ })
        .closest("li")
    ).toHaveAttribute("aria-current", "true");
  });

  it("uses the selected dynasty range as the 3D window", async () => {
    vi.stubGlobal("fetch", mockApi());
    renderPage(["/chronology?dynasty=tang"]);

    await screen.findByRole("option", { name: "唐" });
    await userEvent.click(screen.getByRole("button", { name: "三维圆柱" }));

    expect(await screen.findByTestId("timeline-stub")).toHaveAttribute("data-window", "618-907");
  });

  it("restores the cylinder scale on Back without changing the query", async () => {
    vi.stubGlobal("fetch", mockApi());
    renderPage(["/chronology?dynasty=tang"]);
    await screen.findByText("九成宫醴泉铭");
    await userEvent.click(screen.getByRole("button", { name: "三维圆柱" }));
    await userEvent.click(screen.getByRole("button", { name: "十年" }));
    expect(await screen.findByTestId("timeline-stub")).toHaveAttribute("data-window", "627-637");
    await userEvent.click(screen.getByTestId("timeline-open"));
    await screen.findByText("作品详情");
    await userEvent.click(screen.getByRole("button", { name: "back" }));
    expect(await screen.findByTestId("timeline-stub")).toHaveAttribute("data-window", "627-637");
    expect(screen.getByTestId("location")).toHaveTextContent("/chronology?dynasty=tang#work-w1");
    await userEvent.click(screen.getByRole("button", { name: "五十年" }));
    expect(await screen.findByTestId("timeline-stub")).toHaveAttribute("data-window", "607-657");
    await userEvent.click(screen.getByRole("button", { name: "本朝" }));
    expect(await screen.findByTestId("timeline-stub")).toHaveAttribute("data-window", "618-907");
  });

  it("keeps the cylinder window when a year has no works and does not guess a dynasty", async () => {
    vi.stubGlobal("fetch", mockApi([]));
    renderPage(["/chronology?year=650"]);
    await userEvent.click(screen.getByRole("button", { name: "三维圆柱" }));
    expect(await screen.findByText(/该窗口没有可上轴的作品/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "本朝" })).toBeDisabled();
    await userEvent.click(screen.getByRole("button", { name: "十年" }));
    expect(await screen.findByText("645–655")).toBeInTheDocument();
  });

  it("returns to the same year and focuses its work after leaving 3D", async () => {
    const atYear = {
      ...work,
      chronology: { kind: "certain", start_year: 779, end_year: 779 },
    };
    vi.stubGlobal("fetch", mockApi([atYear]));
    renderPage(["/chronology?year=779"]);

    expect(await screen.findByText("九成宫醴泉铭")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "三维圆柱" }));
    await screen.findByTestId("timeline-stub");
    await userEvent.click(screen.getByRole("button", { name: "二维列表" }));

    await waitFor(() => {
      expect(param("year")).toBe("779");
      expect(screen.getByText("九成宫醴泉铭").closest("li")).toHaveAttribute(
        "aria-current",
        "location"
      );
    });
  });

  it("keeps the list and does not import the cylinder when WebGL2 is unavailable", async () => {
    webglState.supported = false;
    vi.stubGlobal("fetch", mockApi());
    renderPage(["/chronology?year=779"]);

    await screen.findByText("九成宫醴泉铭");
    const before = timelineImportState.count;
    await userEvent.click(screen.getByRole("button", { name: "三维圆柱" }));

    expect(await screen.findByText(/浏览器不支持 WebGL 2/)).toBeInTheDocument();
    expect(screen.getByText("九成宫醴泉铭")).toBeInTheDocument();
    expect(screen.queryByTestId("timeline-stub")).not.toBeInTheDocument();
    expect(timelineImportState.count).toBe(before);
  });

  it("prefetches the adjacent year windows when 3D opens", async () => {
    const fetchMock = mockApi();
    vi.stubGlobal("fetch", fetchMock);
    renderPage(["/chronology?year=779"]);

    await screen.findByText("九成宫醴泉铭");
    await userEvent.click(screen.getByRole("button", { name: "三维圆柱" }));
    await screen.findByTestId("timeline-stub");

    await waitFor(() => {
      const urls = fetchMock.mock.calls.map((call) => String(call[0]));
      expect(
        urls.some((url) => url.includes("year_start=703") && url.includes("year_end=753"))
      ).toBe(true);
      expect(
        urls.some((url) => url.includes("year_start=805") && url.includes("year_end=855"))
      ).toBe(true);
    });
  });

  it("falls back to the list when the cylinder degrades on low frame rate", async () => {
    const atYear = {
      ...work,
      chronology: { kind: "certain", start_year: 779, end_year: 779 },
    };
    vi.stubGlobal("fetch", mockApi([atYear]));
    renderPage(["/chronology?year=779"]);

    await screen.findByText("九成宫醴泉铭");
    await userEvent.click(screen.getByRole("button", { name: "三维圆柱" }));
    await screen.findByTestId("timeline-stub");
    await userEvent.click(screen.getByTestId("timeline-fail"));

    expect(await screen.findByText(/圆柱画面帧率不足/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "二维列表" })).toHaveAttribute(
      "aria-pressed",
      "true"
    );
    expect(screen.getByText("九成宫醴泉铭")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "重新加载" }));
    expect(await screen.findByTestId("timeline-stub")).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(param("year")).toBe("779");
  });

  it("writes the selected work hash before opening detail and restores focus on back", async () => {
    const atYear = {
      ...work,
      chronology: { kind: "certain", start_year: 779, end_year: 779 },
    };
    vi.stubGlobal("fetch", mockApi([atYear]));
    Object.defineProperty(Element.prototype, "scrollIntoView", {
      configurable: true,
      value: vi.fn(),
    });
    renderPage(["/chronology?year=779"]);

    await screen.findByText("九成宫醴泉铭");
    await userEvent.click(screen.getByRole("button", { name: "三维圆柱" }));
    await screen.findByTestId("timeline-stub");
    await userEvent.click(screen.getByTestId("timeline-open"));

    await waitFor(() => expect(screen.getByTestId("location").textContent).toBe("/works/w1"));

    await userEvent.click(screen.getByRole("button", { name: "back" }));
    await waitFor(() =>
      expect(screen.getByTestId("location").textContent).toBe("/chronology?year=779#work-w1")
    );

    // 后退回到圆柱：阅读方式也写回了返回点。
    expect(await screen.findByTestId("timeline-stub")).toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: "二维列表" }));
    await waitFor(() =>
      expect(screen.getByText("九成宫醴泉铭").closest("li")).toHaveAttribute(
        "aria-current",
        "location"
      )
    );

    Reflect.deleteProperty(Element.prototype, "scrollIntoView");
  });

  it("explains an open-ended dynasty instead of inventing an end year", async () => {
    vi.stubGlobal("fetch", mockApi([pendingWork]));
    renderPage(["/chronology?dynasty=open"]);

    const before = timelineImportState.count;
    await userEvent.click(screen.getByRole("button", { name: "三维圆柱" }));

    expect(screen.getByText(/该朝代没有确定结束年/)).toBeInTheDocument();
    expect(screen.queryByTestId("timeline-stub")).not.toBeInTheDocument();
    expect(timelineImportState.count).toBe(before);
  });

  it("writes both counts and offers a way back to all results", async () => {
    vi.stubGlobal("fetch", mockApi());
    renderPage(["/chronology?year=779"]);

    await screen.findByText("九成宫醴泉铭");
    await userEvent.click(screen.getByRole("button", { name: "三维圆柱" }));
    await screen.findByTestId("timeline-stub");

    expect(await screen.findByText(/筛选结果 1 件\s当前时间窗 1 件/)).toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: "查看全部结果" }));
    await waitFor(() => expect(param("year")).toBeNull());
    expect(screen.getByText("九成宫醴泉铭")).toBeInTheDocument();
  });
});
