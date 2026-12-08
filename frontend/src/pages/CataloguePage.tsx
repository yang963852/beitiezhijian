/**
 * 编年目录：按朝代浏览全部碑帖作品。
 *
 * 桌面端（≥lg）多栏目录：朝代标尺 sticky 跟随阅读位置，
 * 每个朝代是一个 ruled 区段，纸片（作品行）在区段内依次排列。
 * 移动端单列挂轴：同一序列垂直排列，交互一致。
 *
 * 每张纸片显示：作品名、日期、书体；目录记录存世实物的
 * 标朱砂「石」字（与原始设计一致）。
 *
 * 数据流：useDynasties() + useWorks({limit:500}) → 按朝代分组 → 渲染。
 */

import { useMemo } from "react";
import { Link } from "react-router-dom";
import { useDynasties, useWorks } from "../api/queries";
import { useLocale } from "../i18n/use-locale";
import { Empty, ErrorNotice, Loading } from "../components/ui";

/** 作品日期主文本：composition_date 是异构 JSON 块，取可展示部分。 */
function dateText(composition_date: Record<string, unknown> | null): string {
  if (!composition_date) return "";
  const year = composition_date.year;
  if (year != null) return String(year);
  const raw = composition_date.raw;
  return typeof raw === "string" ? raw : "";
}

export function CataloguePage() {
  const { t, locale } = useLocale();
  const dynastiesQuery = useDynasties();
  const worksQuery = useWorks({ limit: 500 });

  /** 朝代 → 作品列表，按朝代 sort_order 排列 */
  const grouped = useMemo(() => {
    const works = worksQuery.data ?? [];
    const byDynasty = new Map<string, typeof works>();
    for (const w of works) {
      const list = byDynasty.get(w.dynasty_id);
      if (list) list.push(w);
      else byDynasty.set(w.dynasty_id, [w]);
    }
    const order = new Map<string, number>();
    for (const d of dynastiesQuery.data ?? []) order.set(d.id, d.sort_order);
    return (dynastiesQuery.data ?? [])
      .filter((d) => byDynasty.has(d.id))
      .map((d) => ({
        dynasty: d,
        works: (byDynasty.get(d.id) ?? []).slice().sort((a, b) => a.id.localeCompare(b.id)),
      }));
  }, [dynastiesQuery.data, worksQuery.data]);

  if (dynastiesQuery.isError) {
    return (
      <ErrorNotice
        message={String(dynastiesQuery.error)}
        onRetry={() => dynastiesQuery.refetch()}
      />
    );
  }
  if (worksQuery.isError) {
    return <ErrorNotice message={String(worksQuery.error)} onRetry={() => worksQuery.refetch()} />;
  }

  const total = (worksQuery.data ?? []).length;

  return (
    <div className="max-w-[1720px] mx-auto">
      <header className="px-1 mb-4">
        <h1 className="font-zh text-[26px] font-semibold tracking-[0.03em] mt-0 mb-1">
          {t.catalogueTitle}
        </h1>
        <p className="font-kai text-sm text-ink-3">{t.catalogueHint}</p>
      </header>

      {dynastiesQuery.isLoading || worksQuery.isLoading ? <Loading /> : null}

      {total === 0 && !worksQuery.isLoading && <Empty label={t.noWorks} />}

      {total > 0 && (
        <>
          {/* 朝代标尺：跟随阅读位置（scroll-driven 无 JS，仅桌面 sticky） */}
          <div className="hidden lg:flex sticky top-[68px] z-30 items-center gap-1 overflow-x-auto py-2 mb-3 border-y border-line bg-[#f9f3e6]/95 backdrop-blur[1px]">
            {grouped.map(({ dynasty }) => (
              <span
                key={dynasty.id}
                className="shrink-0 px-3 py-1 font-zh text-[13px] text-ink-3 border border-line-soft rounded-sm bg-surface"
              >
                {locale === "zh" ? dynasty.zh : dynasty.en}
              </span>
            ))}
          </div>

          {/* 目录主体：桌面多栏，移动端单列挂轴 */}
          <div className="grid gap-x-6 lg:grid-cols-2 xl:grid-cols-3">
            {grouped.map(({ dynasty, works }) => (
              <section
                key={dynasty.id}
                role="group"
                aria-label={locale === "zh" ? dynasty.zh : dynasty.en}
                className="min-w-0 lg:col-span-2 xl:col-span-3"
              >
                <h2 className="font-zh text-lg font-semibold tracking-[0.1em] text-accent mb-1 pb-1.5 border-b-2 border-line">
                  {locale === "zh" ? dynasty.zh : dynasty.en}
                  <span className="ml-2 align-middle text-xs font-kai text-ink-4 border-0 bg-transparent">
                    {works.length} {t.dynastyCountLabel}
                  </span>
                </h2>

                {/* 纸片行：区段内的作品行 */}
                <ul className="list-none p-0 m-0 grid gap-1.5">
                  {works.map((w) => {
                    const hasStone = w.surviving_object_count > 0;
                    return (
                      <li key={w.id} className="min-w-0">
                        <Link
                          to={`/work/${w.id}`}
                          className="group block p-[10px_14px] border border-line-soft rounded-sm bg-surface hover:border-line hover:bg-surface-hover transition-colors"
                        >
                          <span className="flex items-baseline gap-2 min-w-0">
                            {hasStone && (
                              <span
                                aria-label={locale === "zh" ? "存世原石" : "surviving original"}
                                className="shrink-0 grid place-items-center w-[1.35rem] h-[1.35rem] rounded-[3px] bg-accent text-[#faf3e3] font-kai text-[0.72rem] font-semibold leading-none"
                              >
                                石
                              </span>
                            )}
                            <span
                              lang="zh-Hans"
                              className="font-zh font-medium text-[15px] text-ink leading-[1.5] block"
                            >
                              {w.title_zh}
                            </span>
                          </span>
                          <span className="block mt-1 flex flex-wrap items-baseline gap-x-2 gap-y-0.5 text-xs text-ink-3 font-kai">
                            {dateText(w.composition_date) && (
                              <span className="tabular-nums">{dateText(w.composition_date)}</span>
                            )}
                            {w.script && <span>{w.script}</span>}
                            {w.title_en && (
                              <span lang="en" className="font-sans text-[11px] text-ink-4">
                                {w.title_en}
                              </span>
                            )}
                          </span>
                        </Link>
                      </li>
                    );
                  })}
                </ul>
              </section>
            ))}
          </div>
        </>
      )}
    </div>
  );
}
