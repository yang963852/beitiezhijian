/**
 * 展卷（§03）：题名按钮、单击预览再点进详情、键盘浏览、转动与时间形态。
 * 投影使用真实纯函数；jsdom 没有布局，舞台取默认尺寸。
 */

import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { LocaleProvider } from "../src/i18n";
import { ThemeProvider } from "../src/theme";
import { ScrollTimeline } from "../src/features/chronology/ScrollTimeline";
import type { ChronologyMarker } from "../src/features/chronology/timeline-data";

const timelineWindow = { startYear: 700, endYear: 800 };

function marker(workId: string, overrides: Partial<ChronologyMarker> = {}): ChronologyMarker {
  return {
    workId,
    title: `作品${workId}`,
    titleEn: null,
    kind: "certain",
    startYear: 750,
    endYear: 750,
    isRange: false,
    openStart: false,
    openEnd: false,
    ...overrides,
  };
}

function renderTimeline(
  markers: ChronologyMarker[],
  overrides: Partial<React.ComponentProps<typeof ScrollTimeline>> = {}
) {
  localStorage.setItem("beitie.locale", "zh");
  const onSelectWork = vi.fn();
  const onOpenWork = vi.fn();
  const result = render(
    <LocaleProvider>
      <ThemeProvider>
        <ScrollTimeline
          window={timelineWindow}
          markers={markers}
          label="展卷"
          onSelectWork={onSelectWork}
          onOpenWork={onOpenWork}
          {...overrides}
        />
      </ThemeProvider>
    </LocaleProvider>
  );
  return { ...result, onSelectWork, onOpenWork };
}

function marks(container: HTMLElement): SVGGElement[] {
  return [...container.querySelectorAll<SVGGElement>(".scroll-marker")];
}

function markX(container: HTMLElement, index: number): number {
  const hit = marks(container)[index].querySelector('circle[fill="transparent"]');
  return Number(hit?.getAttribute("cx"));
}

function pointer(type: string, clientX: number, clientY: number) {
  return new PointerEvent(type, {
    pointerId: 1,
    pointerType: "mouse",
    isPrimary: true,
    button: 0,
    buttons: type === "pointerup" ? 0 : 1,
    clientX,
    clientY,
    bubbles: true,
  });
}

describe("ScrollTimeline", () => {
  it("does not count a year zero or turn ranges into precise year differences", () => {
    const { unmount } = renderTimeline(
      [marker("a", { startYear: -1, endYear: -1 }), marker("b", { startYear: 1, endYear: 1 })],
      { window: { startYear: -5, endYear: 5 } }
    );
    expect(screen.getByText("前后相距 1 年")).toBeInTheDocument();
    unmount();
    renderTimeline([marker("a"), marker("b", { kind: "range", isRange: true, endYear: 790 })]);
    expect(screen.queryByText(/前后相距/)).not.toBeInTheDocument();
  });

  it("shows nearby years once and keeps the selected year on the ruler", () => {
    const { container } = renderTimeline(
      [marker("a"), marker("b", { startYear: 751, endYear: 751 })],
      { selectedWorkId: "b" }
    );
    expect(screen.getAllByText("750")).toHaveLength(1);
    expect(marks(container)[0]).toHaveTextContent("750");
    expect(screen.getByText("751").closest("g")).toHaveAttribute("aria-hidden", "true");
  });

  it("shows one focusable mark per compared work and keeps at most three layers", () => {
    const { container } = renderTimeline([
      marker("a", { startYear: 720, endYear: 720 }),
      marker("b", { startYear: 740, endYear: 740 }),
      marker("c", { startYear: 760, endYear: 760 }),
      marker("d", { startYear: 780, endYear: 780 }),
    ]);

    expect(marks(container)).toHaveLength(3);
    expect(screen.getByRole("button", { name: "作品a" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "作品d" })).not.toBeInTheDocument();
    expect(screen.getByText("前后相距 40 年")).toBeInTheDocument();
  });

  it("selects on the first click and opens the work on the second", async () => {
    const { container, onSelectWork, onOpenWork, rerender } = renderTimeline([marker("a")]);

    await userEvent.click(marks(container)[0]);
    expect(onSelectWork).toHaveBeenCalledWith("a");
    expect(onOpenWork).not.toHaveBeenCalled();

    rerender(
      <LocaleProvider>
        <ThemeProvider>
          <ScrollTimeline
            window={timelineWindow}
            markers={[marker("a")]}
            label="展卷"
            selectedWorkId="a"
            onSelectWork={onSelectWork}
            onOpenWork={onOpenWork}
          />
        </ThemeProvider>
      </LocaleProvider>
    );

    await userEvent.click(marks(container)[0]);
    expect(onOpenWork).toHaveBeenCalledWith("a");
    expect(onSelectWork).toHaveBeenCalledTimes(1);
    expect(marks(container)[0]).toHaveAttribute("aria-current", "true");
  });

  it("browses the marks with the keyboard and leaves the scene on Escape", async () => {
    const { container, onSelectWork } = renderTimeline([
      marker("a", { startYear: 720, endYear: 720 }),
      marker("b", { startYear: 780, endYear: 780 }),
    ]);

    const [first, second] = marks(container);
    first.focus();
    await userEvent.keyboard("{ArrowRight}");
    expect(second).toHaveFocus();
    await userEvent.keyboard("{Enter}");
    expect(onSelectWork).toHaveBeenCalledWith("b");
    await userEvent.keyboard("{Escape}");
    expect(second).not.toHaveFocus();
  });

  it("turns the papers on a horizontal drag without selecting, and leaves vertical drags to the page", () => {
    const { container, onSelectWork } = renderTimeline([marker("a")]);
    const stage = container.querySelector(".scroll-timeline-stage")!;
    const before = markX(container, 0);

    fireEvent(stage, pointer("pointerdown", 400, 300));
    fireEvent(window, pointer("pointermove", 520, 300));
    fireEvent(window, pointer("pointerup", 520, 300));
    expect(markX(container, 0)).not.toBe(before);
    // 拖动结束后的 click 不是一次点选。
    fireEvent.click(marks(container)[0]);
    expect(onSelectWork).not.toHaveBeenCalled();

    const turned = markX(container, 0);
    fireEvent(stage, pointer("pointerdown", 400, 300));
    fireEvent(window, pointer("pointermove", 400, 420));
    fireEvent(window, pointer("pointerup", 400, 420));
    expect(markX(container, 0)).toBe(turned);
  });

  it("still activates from the keyboard after a drag that ended without a click", async () => {
    const { container, onSelectWork } = renderTimeline([marker("a")]);
    const stage = container.querySelector(".scroll-timeline-stage")!;

    fireEvent(stage, pointer("pointerdown", 400, 300));
    fireEvent(window, pointer("pointermove", 520, 300));
    fireEvent(window, pointer("pointerup", 520, 300));

    // 拖动结束在别处时浏览器不会补发 click；键盘操作不该被那次“没有补发”吞掉。
    marks(container)[0].focus();
    await userEvent.keyboard("{Enter}");

    expect(onSelectWork).toHaveBeenCalledWith("a");
  });

  it("counts a click as a selection again once the drag's follow-up window has passed", () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    try {
      const { container, onSelectWork } = renderTimeline([marker("a")]);
      const stage = container.querySelector(".scroll-timeline-stage")!;

      fireEvent(stage, pointer("pointerdown", 400, 300));
      fireEvent(window, pointer("pointermove", 520, 300));
      fireEvent(window, pointer("pointerup", 520, 300));

      // 过了补发 click 的时间窗，之后的点击就是一次真正的点选。
      vi.advanceTimersByTime(300);
      fireEvent.click(marks(container)[0]);

      expect(onSelectWork).toHaveBeenCalledWith("a");
    } finally {
      vi.useRealTimers();
    }
  });

  it("selects from the year mark on the ruler as well", () => {
    const { container, onSelectWork } = renderTimeline([
      marker("a", { startYear: 750, endYear: 750 }),
    ]);

    // 年尺上的年标是给指针的捷径；读屏仍走圆点按钮。
    const yearMark = container.querySelector<SVGGElement>('g[aria-hidden="true"]')!;
    fireEvent.click(yearMark);

    expect(onSelectWork).toHaveBeenCalledWith("a");
  });

  it("switches between the front and the side view", async () => {
    const { container } = renderTimeline([marker("a")]);
    const front = screen.getByRole("button", { name: "正面看" });
    const side = screen.getByRole("button", { name: "侧面看" });
    expect(side).toHaveAttribute("aria-pressed", "true");

    await userEvent.click(front);
    expect(front).toHaveAttribute("aria-pressed", "true");
    expect(markX(container, 0)).toBeCloseTo(400);

    await userEvent.click(side);
    expect(side).toHaveAttribute("aria-pressed", "true");
  });

  it("marks an approximate year with 约 and a hollow circle", () => {
    const { container } = renderTimeline([
      marker("a", { kind: "approximate", startYear: 750, endYear: 750 }),
    ]);

    expect(screen.getByText("约")).toBeInTheDocument();
    // 约年画成空心圆（纸面底色 + 墨线）；确年是实心圆点。
    const hollow = marks(container)[0].querySelector(".scroll-marker-dot");
    expect(hollow).toHaveAttribute("r", "6");
    expect(hollow).toHaveClass("fill-surface", "stroke-ink");

    renderTimeline([marker("b")]);
    const solid = document.querySelectorAll(".scroll-marker-dot")[1];
    expect(solid).toHaveAttribute("r", "5");
    expect(solid).toHaveClass("fill-ink");
  });

  it("draws a range as a segment and an open end as an arrow", () => {
    const { container } = renderTimeline([
      marker("a", { kind: "range", isRange: true, startYear: 720, endYear: 760 }),
      marker("b", {
        kind: "range",
        isRange: true,
        startYear: 700,
        endYear: 760,
        openStart: true,
      }),
    ]);

    expect(container.querySelectorAll('path[stroke-width="3"]')).toHaveLength(2);
    // 只有开放的一端画箭头。
    expect(container.querySelectorAll("path.fill-ink")).toHaveLength(1);
  });
});
