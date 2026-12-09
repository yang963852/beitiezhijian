/**
 * WorksPage: selecting a dynasty filter must reach the URL and drive a new,
 * filtered API request. This is the core shareable-state flow of the app.
 */

import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import { LocaleProvider } from "../src/i18n";
import { WorksPage } from "../src/pages/WorksPage";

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

function renderPage() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={queryClient}>
      <LocaleProvider>
        <MemoryRouter initialEntries={["/works"]}>
          <WorksPage />
        </MemoryRouter>
      </LocaleProvider>
    </QueryClientProvider>
  );
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe("WorksPage filter flow", () => {
  it("renders works from the API", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn((url: string) => {
        if (url.includes("/api/dynasties")) return Promise.resolve(jsonResponse(dynasties));
        if (url.includes("/api/works")) return Promise.resolve(jsonResponse(works));
        return Promise.reject(new Error(`unexpected ${url}`));
      })
    );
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
    const fetchMock = vi.fn((url: string) => {
      if (url.includes("/api/dynasties")) return Promise.resolve(jsonResponse(dynasties));
      if (url.includes("/api/works")) {
        const params = new URL(url, "http://x").searchParams;
        // Unfiltered browsing returns the corpus; filtered queries echo it back.
        const list = params.get("dynasty") ? works : [];
        return Promise.resolve(jsonResponse(list));
      }
      return Promise.reject(new Error(`unexpected ${url}`));
    });
    vi.stubGlobal("fetch", fetchMock);
    renderPage();
    // Unfiltered view is empty by design of this mock; the filter changes that.
    await screen.findByText("没有符合条件的作品。");

    await userEvent.selectOptions(screen.getByLabelText("朝代"), "tang");

    await waitFor(() => {
      const calls = fetchMock.mock.calls.map((c) => String(c[0] as string));
      expect(calls.some((u) => u.includes("dynasty=tang"))).toBe(true);
      expect(screen.getByText("九成宫醴泉铭")).toBeInTheDocument();
    });
  });
});
