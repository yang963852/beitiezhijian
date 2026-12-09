/**
 * 语言框架：偏好恢复、无效值与存储异常、<html lang> 同步、切换不改变路由。
 */

import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, useLocation } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import { LocaleProvider } from "../src/i18n";
import { useLocale } from "../src/i18n/use-locale";

function Harness() {
  const { t, locale, setLocale } = useLocale();
  return (
    <div>
      <span data-testid="brand">{t.brand}</span>
      <span data-testid="locale">{locale}</span>
      <button type="button" onClick={() => setLocale(locale === "zh" ? "en" : "zh")}>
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
    <LocaleProvider>
      <MemoryRouter initialEntries={initialEntries}>
        <Harness />
        <LocationProbe />
      </MemoryRouter>
    </LocaleProvider>
  );
}

afterEach(() => {
  vi.restoreAllMocks();
  localStorage.clear();
  document.documentElement.lang = "zh-Hans";
});

describe("LocaleProvider", () => {
  it("restores a stored English preference before first paint", () => {
    localStorage.setItem("beitie.locale", "en");
    renderApp();

    expect(screen.getByTestId("brand")).toHaveTextContent("Between Steles");
    expect(document.documentElement.lang).toBe("en");
  });

  it("falls back to Chinese for an invalid stored value", () => {
    localStorage.setItem("beitie.locale", "fr");
    renderApp();

    expect(screen.getByTestId("brand")).toHaveTextContent("碑帖之间");
    expect(document.documentElement.lang).toBe("zh-Hans");
  });

  it("keeps switching within the session when storage is blocked", async () => {
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("storage disabled");
    });
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("storage disabled");
    });

    renderApp();
    expect(screen.getByTestId("brand")).toHaveTextContent("碑帖之间");

    await userEvent.click(screen.getByRole("button", { name: "toggle" }));
    await waitFor(() => {
      expect(screen.getByTestId("brand")).toHaveTextContent("Between Steles");
      expect(document.documentElement.lang).toBe("en");
    });
  });

  it("switches language without changing the route or query", async () => {
    renderApp(["/works?q=%E7%9F%B3%E9%97%A8"]);
    expect(screen.getByTestId("location")).toHaveTextContent("/works?q=%E7%9F%B3%E9%97%A8");

    await userEvent.click(screen.getByRole("button", { name: "toggle" }));
    expect(screen.getByTestId("location")).toHaveTextContent("/works?q=%E7%9F%B3%E9%97%A8");
    expect(screen.getByTestId("locale")).toHaveTextContent("en");
  });
});
