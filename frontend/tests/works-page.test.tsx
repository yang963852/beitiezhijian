/**
 * WorksPage: shareable URL filters, normalized params and history semantics.
 */

import type { ReactNode } from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter, useLocation, useNavigate } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import { LocaleProvider } from "../src/i18n";
import { WorksPage } from "../src/pages/WorksPage";
import { usePlaceFilter, useSelectedPlace } from "../src/lib/url-params";

const dynasties = [
  { id: "tang", zh: "唐", en: "Tang", start_year: 618, end_year: 907, sort_order: 1 },
];
const works = [
  {
    id: "jiuchenggong",
    title_zh: "九成宫醴泉铭",
    title_en: null,
    study_category: "bei",
    dynasty_id: "tang",
    dynasty_qualifier: null,
    composition_date: {},
    script: "楷书",
    object_count: 1,
    surviving_object_count: 1,
  },
];

function jsonResponse(body: unknown) {
  return new Response(JSON.stringify(body), {
    status: 200,
    headers: { "Content-Type": "application/json" },
  });
}

function LocationProbe() {
  const location = useLocation();
  return <output data-testid="location">{`${location.pathname}${location.search}`}</output>;
}

function BackButton() {
  const navigate = useNavigate();
  return (
    <button type="button" onClick={() => navigate(-1)}>
      back
    </button>
  );
}

function PlaceProbe() {
  const selected = useSelectedPlace();
  const filter = usePlaceFilter();
  return (
    <output data-testid="place-probe">{`${selected ?? "null"}|${filter.place ?? "none"}`}</output>
  );
}

function renderPage(initialEntries: string[] = ["/works"], extra?: ReactNode) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={queryClient}>
      <LocaleProvider>
        <MemoryRouter initialEntries={initialEntries}>
          <WorksPage />
          <LocationProbe />
          <BackButton />
          {extra}
        </MemoryRouter>
      </LocaleProvider>
    </QueryClientProvider>
  );
}

function locationSearch(): string {
  const text = screen.getByTestId("location").textContent ?? "";
  const index = text.indexOf("?");
  return index === -1 ? "" : text.slice(index + 1);
}

function param(name: string): string | null {
  return new URLSearchParams(locationSearch()).get(name);
}

function mockApi(list: unknown[] = works) {
  return vi.fn((url: string) => {
    if (url.includes("/api/dynasties")) return Promise.resolve(jsonResponse(dynasties));
    if (url.includes("/api/works")) return Promise.resolve(jsonResponse(list));
    return Promise.reject(new Error(`unexpected ${url}`));
  });
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe("WorksPage filter flow", () => {
  it("renders works from the API", async () => {
    vi.stubGlobal("fetch", mockApi());
    renderPage();
    expect(await screen.findByText("九成宫醴泉铭")).toBeInTheDocument();
  });

  it("retries a failed request exactly once and clears the error on success", async () => {
    let workCalls = 0;
    const fetchMock = vi.fn((url: string) => {
      if (url.includes("/api/dynasties")) return Promise.resolve(jsonResponse(dynasties));
      if (url.includes("/api/works")) {
        workCalls += 1;
        if (workCalls === 1) {
          return Promise.resolve(
            new Response(JSON.stringify({ detail: "temporary outage" }), {
              status: 500,
              headers: { "Content-Type": "application/json" },
            })
          );
        }
        return Promise.resolve(jsonResponse(works));
      }
      return Promise.reject(new Error(`unexpected ${url}`));
    });
    vi.stubGlobal("fetch", fetchMock);
    renderPage();

    expect(await screen.findByRole("alert")).toHaveTextContent("temporary outage");
    await userEvent.click(screen.getByRole("button", { name: "重新加载" }));

    expect(await screen.findByText("九成宫醴泉铭")).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(workCalls).toBe(2);
  });

  it("sends the dynasty filter to the backend when the select changes", async () => {
    const fetchMock = mockApi(works);
    vi.stubGlobal("fetch", fetchMock);
    renderPage();

    await screen.findByRole("option", { name: "唐" });
    await userEvent.selectOptions(screen.getByLabelText("朝代"), "tang");

    await waitFor(() => {
      const calls = fetchMock.mock.calls.map((c) => String(c[0] as string));
      expect(calls.some((u) => u.includes("dynasty=tang"))).toBe(true);
      expect(screen.getByText("九成宫醴泉铭")).toBeInTheDocument();
    });
  });

  it("round-trips a Chinese query with an internal space", async () => {
    vi.stubGlobal("fetch", mockApi());
    renderPage();

    await userEvent.type(screen.getByLabelText("搜索作品"), "石门 颂");

    await waitFor(() => {
      const search = locationSearch();
      expect(new URLSearchParams(search).get("q")).toBe("石门 颂");
      // 可复制链接：编码后的查询串能原样解码。
      expect(decodeURIComponent(search.replace(/\+/g, " "))).toContain("石门 颂");
    });
  });

  it("clearing one filter keeps the other filters and unknown parameters", async () => {
    vi.stubGlobal("fetch", mockApi());
    renderPage(["/works?dynasty=tang&category=bei&q=%E7%9F%B3%E9%97%A8&tag=keep"]);

    await userEvent.click(screen.getByRole("button", { name: "碑" }));

    await waitFor(() => {
      expect(param("category")).toBeNull();
      expect(param("dynasty")).toBe("tang");
      expect(param("q")).toBe("石门");
      expect(param("tag")).toBe("keep");
    });
  });

  it("back restores the previous explicit selection", async () => {
    vi.stubGlobal("fetch", mockApi());
    renderPage();

    await screen.findByRole("option", { name: "唐" });
    await userEvent.selectOptions(screen.getByLabelText("朝代"), "tang");
    await waitFor(() => expect(param("dynasty")).toBe("tang"));

    await userEvent.click(screen.getByRole("button", { name: "back" }));
    await waitFor(() => expect(param("dynasty")).toBeNull());
  });

  it("the first keystroke creates a return point; back restores the unfiltered list", async () => {
    vi.stubGlobal("fetch", mockApi());
    renderPage();

    const input = screen.getByLabelText("搜索作品");
    await userEvent.type(input, "石门");
    expect(param("q")).toBe("石门");

    await userEvent.click(screen.getByRole("button", { name: "back" }));

    await waitFor(() => {
      expect(param("q")).toBeNull();
      expect(param("q")).not.toBe("石");
    });
  });

  it("filter -> keyword -> back restores the previous explicit filter", async () => {
    vi.stubGlobal("fetch", mockApi());
    renderPage();

    await screen.findByRole("option", { name: "唐" });
    await userEvent.selectOptions(screen.getByLabelText("朝代"), "tang");
    await waitFor(() => expect(param("dynasty")).toBe("tang"));

    await userEvent.type(screen.getByLabelText("搜索作品"), "石门");
    expect(param("q")).toBe("石门");

    await userEvent.click(screen.getByRole("button", { name: "back" }));
    await waitFor(() => {
      expect(param("dynasty")).toBe("tang");
      expect(param("q")).toBeNull();
    });
  });

  it("does not blur on Enter while an IME composition is active", () => {
    vi.stubGlobal("fetch", mockApi());
    renderPage();

    const input = screen.getByLabelText("搜索作品");
    input.focus();
    fireEvent.keyDown(input, { key: "Enter", isComposing: true });
    expect(input).toHaveFocus();

    fireEvent.keyDown(input, { key: "Enter" });
    expect(input).not.toHaveFocus();
  });

  it("cleans invalid known params, keeps unknown ones and skips page on filter change", async () => {
    vi.stubGlobal("fetch", mockApi());
    renderPage(["/works?category=xxx&page=0&dynasty=tang&tag=keep"]);

    await waitFor(() => {
      expect(param("category")).toBeNull();
      expect(param("page")).toBeNull();
      expect(param("dynasty")).toBe("tang");
      expect(param("tag")).toBe("keep");
    });
  });

  it("resets page when a filter changes", async () => {
    vi.stubGlobal("fetch", mockApi());
    renderPage(["/works?dynasty=tang&page=2"]);

    await userEvent.click(screen.getByRole("button", { name: "碑" }));

    await waitFor(() => {
      expect(param("page")).toBeNull();
      expect(param("dynasty")).toBe("tang");
      expect(param("category")).toBe("bei");
    });
  });

  it("exposes selected-place and place-filter semantics separately", () => {
    renderPage(["/works?place=place-xian-beilin-museum"], <PlaceProbe />);
    expect(screen.getByTestId("place-probe")).toHaveTextContent(
      "place-xian-beilin-museum|place-xian-beilin-museum"
    );
  });
});
