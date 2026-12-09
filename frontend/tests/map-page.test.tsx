/** T35：双栏地图页、地图容器非零结构、窄屏列表折叠。 */

import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import { LocaleProvider } from "../src/i18n";
import { MapPage } from "../src/pages/MapPage";

const places = [
  {
    id: "p1",
    name_zh: "西安碑林博物馆",
    name_en: "Xi'an Beilin Museum",
    kind: "institution",
    province: "陕西",
    city: "西安",
    longitude: 108.95,
    latitude: 34.23,
    object_count: 12,
    coords_state: "secondary",
  },
  {
    id: "p2",
    name_zh: "无坐标遗址",
    name_en: null,
    kind: "historical-site",
    province: "陕西",
    city: null,
    longitude: null,
    latitude: null,
    object_count: 0,
    coords_state: "unknown",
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
        <MemoryRouter initialEntries={["/"]}>
          <MapPage />
        </MemoryRouter>
      </LocaleProvider>
    </QueryClientProvider>
  );
}

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("MapPage layout", () => {
  it("renders the map and list as two columns with a works entry", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn((url: string) => {
        if (url.includes("/api/places")) return Promise.resolve(jsonResponse(places));
        return Promise.reject(new Error(`unexpected ${url}`));
      })
    );
    renderPage();

    expect(await screen.findByText("西安碑林博物馆")).toBeInTheDocument();
    expect(screen.getByRole("region", { name: "天地图" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "收藏地点" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /碑帖作品/ })).toHaveAttribute("href", "/works");
    expect(screen.getByTestId("atlas-map")).toBeInTheDocument();
  });

  it("collapses and expands the list on narrow screens without losing the toggle", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(() => Promise.resolve(jsonResponse(places)))
    );
    renderPage();
    await screen.findByText("西安碑林博物馆");

    const toggle = screen.getByRole("button", { name: "收起地点列表" });
    expect(toggle).toHaveAttribute("aria-expanded", "true");

    await userEvent.click(toggle);
    await waitFor(() => {
      expect(screen.getByRole("button", { name: "展开地点列表" })).toHaveAttribute(
        "aria-expanded",
        "false"
      );
      expect(document.getElementById("place-list")?.className).toContain("hidden");
    });
  });
});
