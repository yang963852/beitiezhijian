/**
 * 碑帖作品检索页（T46）。
 *
 * 顶部：碑/帖切换 + 朝代下拉 + 关键词 + 书家/地点筛选回显。
 * 列表：共享 WorkCard（T45），整行为作品详情链接。
 * 分页：后端 page 信封提供 total；翻页只改 URL 的 page，筛选变化回到第一页。
 *
 * 筛选状态全部在 URL 中（?dynasty=&category=&q=&person=&place=&page=&limit=），
 * 可分享可恢复。person/place 通常由书家页、地点页或地图预览带入。
 */

import { useMemo, useRef } from "react";
import { useDynasties, usePerson, usePlace, useWorks } from "../api/queries";
import { useLocale } from "../i18n/use-locale";
import {
  compactParams,
  useListParams,
  WORKS_PARAM_SPEC,
  type WorksParams,
} from "../lib/url-params";
import { WorkCard } from "../components/WorkCard";
import { Button, Empty, ErrorNotice, Loading } from "../components/ui";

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

function catalogNumber(index: number): string {
  return CJK_NUMS[index] ?? String(index + 1);
}

export function WorksPage() {
  const { t, locale } = useLocale();
  const { values, set } = useListParams<WorksParams>(WORKS_PARAM_SPEC);

  const dynasty = values.dynasty ?? "";
  const category = values.category ?? "";
  const q = values.q ?? "";
  const page = values.page ?? 1;
  const limit = values.limit ?? 100;

  // 文本编辑会话：首键 push 一个返回点，其后逐键 replace。
  // 这样后退能回到输入前的筛选，且历史里不会出现半截关键词或重复终态。
  const editPushed = useRef(false);

  // page/limit 始终进入请求与查询键：page 默认 1、limit 默认 100（T10 §3.3）。
  const params = useMemo(() => ({ ...compactParams(values), page, limit }), [values, page, limit]);
  const dynastiesQuery = useDynasties();
  const query = useWorks(params);

  // 筛选回显：只读取单个实体，用于把 URL 中的 ID 显示为名称；失败时回退 ID。
  const personQuery = usePerson(values.person);
  const placeQuery = usePlace(values.place);

  const data = query.data;
  const items = data?.items ?? [];
  const total = data?.total ?? 0;
  const totalPages = data?.paged ? Math.max(1, Math.ceil(total / limit)) : 1;

  function goToPage(next: number) {
    const target = Math.min(Math.max(next, 1), totalPages);
    // 第一页是默认值，URL 中省略 page，保持分享链接规范。
    set({ page: target <= 1 ? undefined : target }, { history: "push" });
  }

  // 筛选名称按界面语言选择，缺译回退中文，实体加载失败回退 ID。
  const personName = values.person
    ? locale === "zh"
      ? (personQuery.data?.title_zh ?? values.person)
      : (personQuery.data?.title_en ?? personQuery.data?.title_zh ?? values.person)
    : null;
  const placeName = values.place
    ? locale === "zh"
      ? (placeQuery.data?.name_zh ?? values.place)
      : (placeQuery.data?.name_en ?? placeQuery.data?.name_zh ?? values.place)
    : null;
  const personLabel = personName ? t.filterChip(t.personTitle, personName) : null;
  const placeLabel = placeName ? t.filterChip(t.placesTitle, placeName) : null;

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

      {/* ── 书家 / 地点筛选回显（来自深链接或跨栏目跳转） ── */}
      {(personLabel || placeLabel) && (
        <div role="group" aria-label={t.filtersActiveLabel} className="flex flex-wrap gap-2 mb-3">
          {personLabel && personName && (
            <button
              type="button"
              aria-label={t.clearFilterFor(t.personTitle, personName)}
              onClick={() => set({ person: undefined }, { history: "push" })}
              className="inline-flex items-center gap-1.5 min-h-[44px] px-3 rounded-md border border-line-soft bg-surface-sunken font-kai text-[13px] text-ink-2 hover:bg-surface-hover hover:text-accent-strong"
            >
              <span>{personLabel}</span>
              <span aria-hidden>×</span>
            </button>
          )}
          {placeLabel && placeName && (
            <button
              type="button"
              aria-label={t.clearFilterFor(t.placesTitle, placeName)}
              onClick={() => set({ place: undefined }, { history: "push" })}
              className="inline-flex items-center gap-1.5 min-h-[44px] px-3 rounded-md border border-line-soft bg-surface-sunken font-kai text-[13px] text-ink-2 hover:bg-surface-hover hover:text-accent-strong"
            >
              <span>{placeLabel}</span>
              <span aria-hidden>×</span>
            </button>
          )}
        </div>
      )}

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
      {data && items.length === 0 && page > 1 && total > 0 && (
        <div role="status" className="py-3">
          <p className="m-0 font-kai text-[13px] text-ink-3">{t.emptyPage}</p>
          <Button variant="quiet" className="mt-2" onClick={() => goToPage(1)}>
            {t.backToFirstPage}
          </Button>
        </div>
      )}
      {data && items.length === 0 && !(page > 1 && total > 0) && <Empty label={t.noWorks} />}

      {/* ── 作品目录：共享 WorkCard ──────────────────────── */}
      {items.length > 0 && (
        <ol className="list-none p-0 m-0">
          {items.map((work, index) => (
            <li key={work.id}>
              <WorkCard
                work={work}
                locale={locale}
                indexLabel={catalogNumber((page - 1) * limit + index)}
              />
            </li>
          ))}
        </ol>
      )}

      {/* ── 分页 ─────────────────────────────────────────── */}
      {data?.paged && totalPages > 1 && (
        <nav
          aria-label={t.pageStatus(page, totalPages)}
          className="flex items-center justify-between gap-3 mt-5"
        >
          <Button variant="default" disabled={page <= 1} onClick={() => goToPage(page - 1)}>
            {t.pagePrevious}
          </Button>
          <span aria-live="polite" className="font-kai text-[13px] text-ink-3">
            {t.pageStatus(page, totalPages)}
          </span>
          <Button
            variant="default"
            disabled={page >= totalPages}
            onClick={() => goToPage(page + 1)}
          >
            {t.pageNext}
          </Button>
        </nav>
      )}
    </div>
  );
}
