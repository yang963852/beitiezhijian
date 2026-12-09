/**
 * 主题：存储恢复、系统偏好回退、存储异常、刷新一致性与路由不变。
 */

import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, useLocation } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ThemeProvider } from "../src/theme";
import { useTheme } from "../src/theme/use-theme";

function Harness() {
  const { theme, toggleTheme } = useTheme();
  return (
    <div>
      <span data-testid="theme">{theme}</span>
      <button type="button" onClick={toggleTheme}>
        toggle
      </button>
    </div>
  );
}

function LocationProbe() {
  const location = useLocation();
  return <output data-testid="location">{`${location.pathname}${location.search}`}</output>;
}

function renderApp(initialEntries: string[] = ["/"]) {
  return render(
    <ThemeProvider>
      <MemoryRouter initialEntries={initialEntries}>
        <Harness />
        <LocationProbe />
      </MemoryRouter>
    </ThemeProvider>
  );
}

function stubSystemDark(dark: boolean) {
  vi.stubGlobal(
    "matchMedia",
    vi.fn().mockImplementation((query: string) => ({
      matches: dark && query.includes("prefers-color-scheme: dark"),
      media: query,
      addEventListener: () => {},
      removeEventListener: () => {},
    }))
  );
}

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  localStorage.clear();
  delete document.documentElement.dataset.theme;
});

describe("ThemeProvider", () => {
  it("uses a stored explicit theme", () => {
    localStorage.setItem("beitie.theme", "dark");
    renderApp();

    expect(screen.getByTestId("theme")).toHaveTextContent("dark");
    expect(document.documentElement.dataset.theme).toBe("dark");
  });

  it("falls back to the system preference for invalid or missing storage", () => {
    localStorage.setItem("beitie.theme", "sepia");
    stubSystemDark(true);
    renderApp();

    expect(screen.getByTestId("theme")).toHaveTextContent("dark");
  });

  it("toggles and persists even when storage is blocked", async () => {
    stubSystemDark(false);
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("storage disabled");
    });
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("storage disabled");
    });

    renderApp();
    expect(screen.getByTestId("theme")).toHaveTextContent("light");

    await userEvent.click(screen.getByRole("button", { name: "toggle" }));
    await waitFor(() => {
      expect(screen.getByTestId("theme")).toHaveTextContent("dark");
      expect(document.documentElement.dataset.theme).toBe("dark");
    });
  });

  it("restores the toggled theme on a fresh mount (refresh)", async () => {
    stubSystemDark(false);
    const first = renderApp();
    await userEvent.click(screen.getByRole("button", { name: "toggle" }));
    expect(screen.getByTestId("theme")).toHaveTextContent("dark");
    expect(localStorage.getItem("beitie.theme")).toBe("dark");

    // 模拟刷新：卸载组件并清除首屏脚本写入的属性，仅保留存储。
    first.unmount();
    delete document.documentElement.dataset.theme;
    renderApp();
    expect(screen.getByTestId("theme")).toHaveTextContent("dark");
  });

  it("does not change the route or query when toggling", async () => {
    stubSystemDark(false);
    renderApp(["/works?q=%E7%9F%B3%E9%97%A8"]);

    await userEvent.click(screen.getByRole("button", { name: "toggle" }));
    expect(screen.getByTestId("location")).toHaveTextContent("/works?q=%E7%9F%B3%E9%97%A8");
  });
});
