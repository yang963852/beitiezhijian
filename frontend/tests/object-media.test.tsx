/**
 * 实物图像（T49）。
 *
 * 页面默认不展示任何图片：授权是显式白名单，而不是 rights_evidence 非空。
 * MediaFigure 的展示路径用 approved=true 单独验证：延迟加载、尺寸、替代文字、
 * 来源信息、协议白名单与加载失败回退。
 */

import type { ReactNode } from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ObjectDetailPage } from "../src/pages/ObjectDetailPage";
import { MediaFigure } from "../src/components/MediaFigure";
import { LocaleContext } from "../src/i18n/use-locale";
import { zhStrings } from "../src/i18n/zh";
import type { Media } from "../src/api/client";

const work = { id: "w1", title_zh: "曹全碑", title_en: "Cao Quan Bei" };

const publicMedia: Media = {
  id: "m1",
  asset_path_or_url: "https://example.org/scan.jpg",
  width: 1200,
  height: 800,
  creator: "摄影者",
  license: "CC BY 4.0",
  credit: "某馆",
  rights_evidence: "馆方书面许可",
  acquired_at: "2026-01-01",
};

const baseObject = {
  id: "o1",
  work_id: "w1",
  object_type: "rubbing",
  title_zh: "曹全碑拓本",
  title_en: "Rubbing of Cao Quan Bei",
  production_date: {},
  catalog_number: null,
  survival_status: "surviving",
  collection_kind: "collection-institution",
  collection_place: null,
  dimensions_raw: null,
  dimensions_note: null,
  collection_note_zh: null,
  collection_note_en: null,
  provenance_events: [],
  relationships: [],
  media: [],
  claims: [],
  review_state: "reviewed",
  notes_zh: [],
  notes_en: [],
  sources: [],
};

function jsonResponse(body: unknown) {
  return new Response(JSON.stringify(body), {
    status: 200,
    headers: { "Content-Type": "application/json" },
  });
}

function mockApi(object: unknown) {
  return vi.fn((url: string) => {
    if (url.includes("/api/objects/o1")) return Promise.resolve(jsonResponse(object));
    if (url.includes("/api/works/w1")) return Promise.resolve(jsonResponse(work));
    return Promise.reject(new Error(`unexpected ${url}`));
  });
}

function renderPage() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <LocaleContext.Provider value={{ locale: "zh", t: zhStrings, setLocale: () => {} }}>
        <MemoryRouter initialEntries={["/objects/o1"]}>
          <Routes>
            <Route path="/objects/:objectId" element={<ObjectDetailPage />} />
          </Routes>
        </MemoryRouter>
      </LocaleContext.Provider>
    </QueryClientProvider>
  );
}

function FigureWrapper({ children }: { children: ReactNode }) {
  return (
    <LocaleContext.Provider value={{ locale: "zh", t: zhStrings, setLocale: () => {} }}>
      {children}
    </LocaleContext.Provider>
  );
}

function renderFigure(media: Media, approved = true, alt = "曹全碑拓本") {
  return render(
    <FigureWrapper>
      <MediaFigure media={media} approved={approved} alt={alt} />
    </FigureWrapper>
  );
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe("object media page gate", () => {
  it("does not load a public-looking image until it is explicitly approved", async () => {
    vi.stubGlobal("fetch", mockApi({ ...baseObject, media: [publicMedia] }));
    renderPage();

    expect(await screen.findByText("图像尚未通过公开审核，暂不加载。")).toBeInTheDocument();
    expect(screen.queryByRole("img")).not.toBeInTheDocument();
    // 来源信息仍可供读者核对。
    expect(screen.getByText(/许可：CC BY 4.0/)).toBeInTheDocument();
  });

  it("renders no image section when there is no media", async () => {
    vi.stubGlobal("fetch", mockApi({ ...baseObject, media: [] }));
    renderPage();

    expect(await screen.findByRole("heading", { name: "曹全碑拓本" })).toBeInTheDocument();
    expect(screen.queryByText("图像")).not.toBeInTheDocument();
  });
});

describe("MediaFigure when approved", () => {
  it("renders lazily with alt, dimensions and full source information", () => {
    renderFigure(publicMedia);

    const image = screen.getByRole("img");
    expect(image).toHaveAttribute("src", "https://example.org/scan.jpg");
    expect(image).toHaveAttribute("alt", "曹全碑拓本");
    expect(image).toHaveAttribute("width", "1200");
    expect(image).toHaveAttribute("height", "800");
    expect(image).toHaveAttribute("loading", "lazy");
    expect(image).toHaveAttribute("decoding", "async");
    expect(screen.getByText(/署名：摄影者/)).toBeInTheDocument();
    expect(screen.getByText(/许可：CC BY 4.0/)).toBeInTheDocument();
    expect(screen.getByText(/获取日期：2026-01-01/)).toBeInTheDocument();
    // rights_evidence 是内部审核依据，不在公开页面原样展示。
    expect(screen.queryByText(/馆方书面许可/)).not.toBeInTheDocument();
  });

  it("does not render invalid dimensions", () => {
    renderFigure({ ...publicMedia, width: 0, height: -3 });

    const image = screen.getByRole("img");
    expect(image).not.toHaveAttribute("width");
    expect(image).not.toHaveAttribute("height");
  });

  it("falls back to a localized alt when the caller passes an empty or whitespace string", () => {
    const { unmount } = renderFigure(publicMedia, true, "");
    expect(screen.getByRole("img")).toHaveAttribute("alt", "图像");
    unmount();

    renderFigure(publicMedia, true, "   ");
    expect(screen.getByRole("img")).toHaveAttribute("alt", "图像");
  });

  it("does not create an image when rights evidence is missing", () => {
    renderFigure({ ...publicMedia, rights_evidence: null });

    expect(screen.getByText("未提供公开授权依据，暂不加载图像。")).toBeInTheDocument();
    expect(screen.queryByRole("img")).not.toBeInTheDocument();
  });

  it.each([
    "javascript:alert(1)",
    "data:image/svg+xml,<svg></svg>",
    "http://example.org/scan.jpg",
    "//evil.example/scan.jpg",
  ])("rejects unsafe asset scheme %s", (asset) => {
    renderFigure({ ...publicMedia, asset_path_or_url: asset });

    expect(screen.getByText("未提供公开授权依据，暂不加载图像。")).toBeInTheDocument();
    expect(screen.queryByRole("img")).not.toBeInTheDocument();
  });

  it("replaces a broken image with a text fallback", () => {
    renderFigure(publicMedia);

    fireEvent.error(screen.getByRole("img"));

    expect(screen.getByText("图像加载失败。")).toBeInTheDocument();
    expect(screen.queryByRole("img")).not.toBeInTheDocument();
  });
});
