/**
 * 碑帖作品检索页。
 * 顶部：碑/帖切换标签（.study-filter）+ 朝代下拉 + 关键词搜索。
 * 列表：CJK 编号目录行（.result），每行显示标题与馆藏地。
 * 筛选状态全部在 URL 中（?dynasty=&category=&q=），可分享可恢复。
 *
 * 数据流：URL search params → useWorks(params) → TanStack Query → FastAPI
 */

import { useMemo, useRef } from "react";
import { Link } from "react-router-dom";
import { useDynasties, useWorks } from "../api/queries";
import { useLocale } from "../i18n/use-locale";
import {
  compactParams,
  useListParams,
  WORKS_PARAM_SPEC,
  type WorksParams,
} from "../lib/url-params";
import { Empty, ErrorNotice, Loading } from "../components/ui";

// CJK 数字用于目录行编号，超过二十条后回退为阿拉伯数字
const CJK_NUMS = [
  "一",
  "二",
  "三",
  "四",
  "五",
  "六",
  "七",
  "八",
  "九",
  "十",
  "十一",
  "十二",
  "十三",
  "十四",
  "十五",
  "十六",
  "十七",
  "十八",
  "十九",
  "二十",
];

export function WorksPage() {
  const { t, locale } = useLocale();
  const { values, set } = useListParams<WorksParams>(WORKS_PARAM_SPEC);

  const dynasty = values.dynasty ?? "";
  const category = values.category ?? "";
  const q = values.q ?? "";

  // 文本编辑会话：首键 push 一个返回点，其后逐键 replace。
  // 这样后退能回到输入前的筛选，且历史里不会出现半截关键词或重复终态。
  const editPushed = useRef(false);

  const params = useMemo(() => compactParams(values), [values]);
  const dynastiesQuery = useDynasties();
  const query = useWorks(params);

  return (
    <div className="max-w-[920px] mx-auto">
      <h1 className="font-zh text-[26px] font-semibold tracking-[0.03em] mt-0 mb-1">
        {t.worksTitle}
      </h1>
      <p className="font-kai text-sm text-ink-3 mb-4">{t.worksHint}</p>

      {/* ── 碑 / 帖 切换标签 ──────────────────────────────── */}
      <div className="flex gap-[1.3rem] -mb-px border-b border-line-soft mb-4">
        {(["bei", "tie"] as const).map((c) => (
          <button
            key={c}
            aria-pressed={category === c}
            onClick={() => set({ category: category === c ? undefined : c }, { history: "push" })}
            className={`min-h-[44px] px-[0.1rem] border-b-2 border-transparent font-zh font-medium text-[0.95rem] tracking-[0.12em] cursor-pointer transition-colors ${
              category === c
                ? "border-accent text-accent font-semibold bg-transparent"
                : "border-transparent text-ink-3 hover:text-accent"
            }`}
          >
            {c === "bei" ? t.studyBei : t.studyTie}
          </button>
        ))}
      </div>

      {/* ── 朝代 + 搜索 ───────────────────────────────────── */}
      <div className="flex flex-wrap gap-2 py-3 mb-2">
        <select
          value={dynasty}
          onChange={(e) => set({ dynasty: e.target.value || undefined }, { history: "push" })}
          aria-label={t.dynastyLabel}
          className="h-[34px] px-2 rounded-sm border border-line bg-surface text-sm font-zh"
        >
          <option value="">{t.dynastyAll}</option>
          {dynastiesQuery.data?.map((d) => (
            <option key={d.id} value={d.id}>
              {locale === "zh" ? d.zh : d.en}
            </option>
          ))}
        </select>
        <input
          value={q}
          onChange={(e) => {
            const next = e.target.value || undefined;
            if (!editPushed.current) {
              editPushed.current = true;
              set({ q: next }, { history: "push" });
            } else {
              set({ q: next });
            }
          }}
          onFocus={() => {
            editPushed.current = false;
          }}
          onKeyDown={(e) => {
            // 中文输入法用 Enter 确认候选，不应在组合态中失焦。
            if (e.key === "Enter" && !e.nativeEvent.isComposing) {
              e.currentTarget.blur();
            }
          }}
          placeholder={t.searchWorks}
          aria-label={t.searchWorks}
          className="flex-1 min-w-0 h-[34px] px-3 rounded-sm border border-line bg-surface text-sm font-zh"
        />
      </div>

      {/* ── 状态 ─────────────────────────────────────────── */}
      {query.isLoading && <Loading />}
      {query.isError && (
        <ErrorNotice message={String(query.error)} onRetry={() => query.refetch()} />
      )}
      {dynastiesQuery.isError && (
        <ErrorNotice
          message={String(dynastiesQuery.error)}
          onRetry={() => dynastiesQuery.refetch()}
        />
      )}
      {query.data && query.data.items.length === 0 && <Empty label={t.noWorks} />}

      {/* ── 作品目录：CJK 编号行 ────────────────────────── */}
      {query.data && query.data.items.length > 0 && (
        <ol className="list-none p-0 m-0">
          {query.data.items.map((w, i) => (
            <li
              key={w.id}
              className="row-accent grid grid-cols-[1.55rem_minmax(0,1fr)] gap-[0.45rem] py-[0.55rem] pr-[0.55rem] border-b border-line-soft transition-colors"
            >
              <span
                className="text-ink-3 font-kai text-[0.72rem] leading-[1.5] text-right opacity-85"
                aria-hidden
              >
                {CJK_NUMS[i] ?? i + 1}
              </span>
              <Link to={`/works/${w.id}`} className="block">
                <span
                  lang="zh-Hans"
                  className="font-zh font-medium text-base text-ink leading-[1.55] block"
                >
                  {w.title_zh}
                </span>
                {w.title_en && (
                  <span lang="en" className="font-sans text-xs text-ink-3 block mt-0.5">
                    {w.title_en}
                  </span>
                )}
                <span className="font-kai text-[0.78rem] text-ink-3 mt-0.5 block">
                  {w.object_count > 0 &&
                    `${t.survivingLabel} ${w.surviving_object_count}/${w.object_count} · `}
                  {w.script ?? ""}
                </span>
              </Link>
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}
