/**
 * 公共状态组件：重试只触发一次、无回调不显示按钮、站内返回走路由。
 */

import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import { LocaleProvider } from "../src/i18n";
import { BackLink, Empty, ErrorNotice } from "../src/components/ui";

function LocationProbe() {
  const location = useLocation();
  return <output data-testid="location">{location.pathname}</output>;
}

function wrap(ui: React.ReactNode, initialEntries: string[] = ["/"]) {
  return render(
    <LocaleProvider>
      <MemoryRouter initialEntries={initialEntries}>{ui}</MemoryRouter>
    </LocaleProvider>
  );
}

describe("ErrorNotice", () => {
  it("calls onRetry exactly once per click", async () => {
    const onRetry = vi.fn();
    wrap(<ErrorNotice message="网络中断" onRetry={onRetry} />);

    await userEvent.click(screen.getByRole("button", { name: "重新加载" }));
    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  it("renders no retry button without a callback", () => {
    wrap(<ErrorNotice message="网络中断" />);

    expect(screen.getByRole("alert")).toHaveTextContent("数据加载失败：网络中断");
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
  });
});

describe("Empty", () => {
  it("shows the active filter detail below the label", () => {
    wrap(<Empty label="没有符合条件的作品。" detail="朝代：唐 · 类别：碑" />);

    expect(screen.getByText("没有符合条件的作品。")).toBeInTheDocument();
    expect(screen.getByText("朝代：唐 · 类别：碑")).toBeInTheDocument();
  });
});

describe("BackLink", () => {
  it("navigates client-side through the router", async () => {
    wrap(
      <Routes>
        <Route
          path="/works/:workId"
          element={
            <>
              <BackLink to="/works" label="返回作品列表" />
              <LocationProbe />
            </>
          }
        />
        <Route path="/works" element={<LocationProbe />} />
      </Routes>,
      ["/works/cao-quan-bei"]
    );

    expect(screen.getByTestId("location")).toHaveTextContent("/works/cao-quan-bei");
    await userEvent.click(screen.getByRole("link", { name: "返回作品列表" }));
    await waitFor(() => expect(screen.getByTestId("location")).toHaveTextContent("/works"));
  });
});
