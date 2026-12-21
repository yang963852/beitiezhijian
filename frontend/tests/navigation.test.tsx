/**
 * T29 navigation: exactly one active column (including detail-page ownership),
 * all four columns reachable by keyboard, and language/theme operable by keyboard.
 */

import { Suspense } from "react";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createMemoryRouter, RouterProvider } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import { LocaleProvider } from "../src/i18n";
import { ThemeProvider } from "../src/theme";
import { routes } from "../src/router";
import mpsFilingIcon from "../src/assets/mps-filing.png";

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

function emptyApi() {
  return vi.fn((url: string) => {
    if (
      url.includes("/api/works/") ||
      url.includes("/api/objects/") ||
      url.includes("/api/places/")
    ) {
      return Promise.resolve(jsonResponse({ detail: "not found" }, 404));
    }
    if (url.includes("/api/people/")) {
      return Promise.resolve(jsonResponse({ detail: "not found" }, 404));
    }
    return Promise.resolve(jsonResponse([]));
  });
}

function renderAt(path: string) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  const router = createMemoryRouter(routes, { initialEntries: [path] });
  render(
    <QueryClientProvider client={queryClient}>
      <LocaleProvider>
        <ThemeProvider>
          <Suspense fallback={<div>route-loading</div>}>
            <RouterProvider router={router} />
          </Suspense>
        </ThemeProvider>
      </LocaleProvider>
    </QueryClientProvider>
  );
  return router;
}

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  localStorage.clear();
  delete document.documentElement.dataset.theme;
});

describe("active column", () => {
  it.each([
    ["/", "访碑"],
    ["/works", "访碑"],
    ["/works/w1", "访碑"],
    ["/objects/o1", "访碑"],
    ["/places/p1", "访碑"],
    ["/chronology", "编年"],
    ["/persons", "书家"],
    ["/persons/p1", "书家"],
    ["/notes", "笔记"],
    ["/notes/n1", "笔记"],
    ["/Chronology", "编年"],
    ["/Notes/n1", "笔记"],
    ["/not-a-route", null],
  ])("%s highlights %s", async (path, expected) => {
    vi.stubGlobal("fetch", emptyApi());
    renderAt(path);

    await waitFor(() => {
      const current = screen
        .getAllByRole("link")
        .filter((link) => link.getAttribute("aria-current") === "page");
      expect(current).toHaveLength(expected ? 1 : 0);
      if (expected) expect(current[0]).toHaveTextContent(expected);
      expect(document.title).toBe(expected ? `碑帖之间 · ${expected}` : "碑帖之间");
    });
  });
});

it.each(["/", "/en"])("links both website filings in the %s footer", async (path) => {
  vi.stubGlobal("fetch", emptyApi());
  renderAt(path);

  const footer = await screen.findByRole("contentinfo");
  const icp = within(footer).getByRole("link", { name: "京ICP备2026089753号-1" });
  expect(icp).toHaveAttribute("href", "https://beian.miit.gov.cn/");
  expect(icp).toHaveAttribute("lang", "zh-Hans");

  const mps = within(footer).getByRole("link", { name: "京公网安备11010802051799号" });
  expect(mps).toHaveAttribute(
    "href",
    "https://beian.mps.gov.cn/#/query/webSearch?code=11010802051799"
  );
  expect(mps).toHaveAttribute("lang", "zh-Hans");
  const icon = within(mps).getByAltText("");
  expect(icon).toHaveAttribute("src", mpsFilingIcon);
  icp.focus();
  await userEvent.tab();
  expect(mps).toHaveFocus();
});

describe("keyboard operation", () => {
  it("reaches the columns, language controls, GitHub and theme by Tab", async () => {
    vi.stubGlobal("fetch", emptyApi());
    renderAt("/");
    await screen.findByRole("link", { name: "编年" });

    // DOM order: brand, four nav links, 中文, EN, GitHub, theme.
    await userEvent.tab();
    const home = screen.getByRole("link", { name: "碑帖之间" });
    expect(home).toHaveFocus();
    expect(home).toHaveAttribute("href", "/");
    const seal = home.querySelector("img");
    expect(seal).toHaveAttribute("src", "/favicon.svg");
    expect(seal).toHaveAttribute("alt", "");
    for (const label of ["访碑", "编年", "书家", "笔记"]) {
      await userEvent.tab();
      expect(document.activeElement).toHaveTextContent(label);
      expect(document.activeElement).toHaveAccessibleName(label);
    }
    await userEvent.tab();
    expect(document.activeElement).toHaveTextContent("中文");
    await userEvent.tab();
    expect(document.activeElement).toHaveTextContent("EN");
    await userEvent.tab();
    expect(document.activeElement).toHaveAccessibleName("GitHub 项目仓库");
    expect(document.activeElement).toHaveAttribute(
      "href",
      "https://github.com/yang963852/beitiezhijian"
    );
    await userEvent.tab();
    expect(document.activeElement).toHaveAccessibleName(/主题/);
  });

  it("switches column, language and theme with Enter", async () => {
    vi.stubGlobal("fetch", emptyApi());
    const router = renderAt("/");
    await screen.findByRole("link", { name: "编年" });

    screen.getByRole("link", { name: "编年" }).focus();
    await userEvent.keyboard("{Enter}");
    await waitFor(() => expect(router.state.location.pathname).toBe("/chronology"));
    await waitFor(() => expect(document.title).toBe("碑帖之间 · 编年"));

    const en = screen.getByRole("button", { name: "EN" });
    en.focus();
    await userEvent.keyboard("{Enter}");
    await waitFor(() => expect(screen.getByText("Between Steles")).toBeInTheDocument());
    await waitFor(() => expect(document.title).toBe("Between Steles · Chronology"));
    expect(screen.getByRole("link", { name: "GitHub repository" })).toBeInTheDocument();

    const theme = screen.getByRole("button", { name: /主题|Theme/ });
    theme.focus();
    await userEvent.keyboard("{Enter}");
    await waitFor(() => expect(document.documentElement.dataset.theme).toBe("dark"));
  });
});
