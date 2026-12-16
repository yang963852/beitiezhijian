/**
 * 碑帖作品检索页（T46）。
 *
 * 顶部：碑/帖切换 + 朝代与纪年 + 关键词 + 书家/地点筛选回显。
 * 列表：共享 WorkCard（T45），整行为作品详情链接。
 * 分页：后端 page 信封提供 total；翻页只改 URL 的 page，筛选变化回到第一页。
 *
 * 筛选状态全部在 URL 中（?dynasty=&category=&date_kind=&q=&person=&place=&page=&limit=），
 * 可分享可恢复。person/place 通常由书家页、地点页或地图预览带入。
 */

import { useEffect, useMemo, useRef } from "react";
import { useLocation, useNavigationType } from "react-router-dom";
import { COMPOSITION_KINDS } from "../lib/dates";
import type { OriginState } from "../lib/origin";
import { stripLocalePrefix } from "../lib/paths";
import { useDynasties, usePerson, usePlace, useWorks } from "../api/queries";
import { useLocale, type Locale } from "../i18n/use-locale";
import {
  compactParams,
  useListParams,
  WORKS_PARAM_SPEC,
  type WorksParams,
} from "../lib/url-params";
import { WorkCard } from "../components/WorkCard";
import { Pagination } from "../components/Pagination";
import {
  Button,
  Empty,
  ErrorNotice,
  CollectionHeading,
  ListSkeleton,
  Select,
  SearchInput,
} from "../components/ui";
import { CloseIcon } from "../components/icons";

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

function catalogNumber(index: number, locale: Locale): string {
  // 中文目录用汉字序号；英文界面用阿拉伯数字，避免在英文正文中出现汉字编号。
  if (locale === "en") return String(index + 1);
  return CJK_NUMS[index] ?? String(index + 1);
}

export function WorksPage() {
  const { t, locale } = useLocale();
  const { values, set } = useListParams<WorksParams>(WORKS_PARAM_SPEC);
  const location = useLocation();
  const navigationType = useNavigationType();
  // 来路只记录中文基准路径，返回时由 LocalLink 按当前语言补 /en 前缀。
  const originState: OriginState = {
    worksList: `${stripLocalePrefix(location.pathname)}${location.search}${location.hash}`,
  };
  const returnRow = useRef<HTMLAnchorElement>(null);
  const allCategories = useRef<HTMLButtonElement>(null);

  const dynasty = values.dynasty ?? "";
  const category = values.category ?? "";
  const q = values.q ?? "";
  const page = values.page ?? 1;
  const limit = values.limit ?? 100;
  const hasFilters = Boolean(
    category || dynasty || values.date_kind || q || values.person || values.place
  );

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
  const offset = data?.paged ? (page - 1) * limit : 0;
  const emptyPage = page > 1 && total > 0 && items.length === 0;

  // 仅在主动返回结果时定位原行。浏览器前进、后退由 Shell 恢复滚动，
  // 等待数据时读者已移到其他控件，也不再抢回焦点。
  useEffect(() => {
    if (navigationType === "PUSH" && query.isSuccess && document.activeElement === document.body) {
      returnRow.current?.focus();
    }
  }, [location.key, navigationType, query.isSuccess]);

  function goToPage(next: number) {
    const target = Math.min(Math.max(next, 1), totalPages);
    // 第一页是默认值，URL 中省略 page，保持分享链接规范。
    set({ page: target <= 1 ? undefined : target }, { history: "push" });
  }

  function clearFilters() {
    // 只清除检索条件。沿用原链接的每页条数、排序和未知参数，页码由 set 重置。
    set(
      {
        category: undefined,
        dynasty: undefined,
        date_kind: undefined,
        q: undefined,
        person: undefined,
        place: undefined,
      },
      { history: "push" }
    );
    allCategories.current?.focus();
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
    <div className="page">
      <CollectionHeading title={t.worksTitle} hint={t.worksHint} />

      <div>
        <div className="works-filters">
          <div role="group" aria-label={t.workCategory} className="chronology-mode">
            <button
              ref={allCategories}
              type="button"
              aria-pressed={!category}
              onClick={() => category && set({ category: undefined }, { history: "push" })}
              className="font-zh text-note"
            >
              {t.studyAll}
            </button>
            {(["bei", "tie"] as const).map((c) => (
              <button
                type="button"
                key={c}
                aria-pressed={category === c}
                onClick={() =>
                  set({ category: category === c ? undefined : c }, { history: "push" })
                }
                className="font-zh text-note"
              >
                {c === "bei" ? t.studyBei : t.studyTie}
              </button>
            ))}
          </div>

          <div className="works-period">
            <Select
              value={dynasty}
              onChange={(e) => set({ dynasty: e.target.value || undefined }, { history: "push" })}
              aria-label={t.dynastyLabel}
            >
              <option value="">{t.dynastyAll}</option>
              {dynasty && !dynastiesQuery.data?.some((d) => d.id === dynasty) && (
                <option value={dynasty}>{dynasty}</option>
              )}
              {dynastiesQuery.data?.map((d) => (
                <option key={d.id} value={d.id}>
                  {locale === "zh" ? d.zh : d.en}
                </option>
              ))}
            </Select>
            <Select
              value={values.date_kind ?? ""}
              onChange={(e) =>
                set(
                  { date_kind: WORKS_PARAM_SPEC.date_kind.parse(e.target.value) },
                  { history: "push" }
                )
              }
              aria-label={t.dateKindLabel}
            >
              <option value="">{t.dateKindAll}</option>
              {COMPOSITION_KINDS.map((kind) => (
                <option key={kind} value={kind}>
                  {t.dateKinds[kind]}
                </option>
              ))}
            </Select>
          </div>
          <SearchInput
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
          />
        </div>
        <div className="flex min-h-[44px] flex-wrap items-center justify-between gap-x-3 border-b border-line font-kai text-note">
          <span role="status" aria-atomic="true" className="text-ink-2 tabular-nums">
            {data?.paged &&
              (totalPages > 1 && items.length > 0
                ? t.workRange(offset + 1, offset + items.length, total)
                : t.chronologyTotal(total))}
          </span>
          {hasFilters && (
            <button
              type="button"
              onClick={clearFilters}
              className="inline-flex min-h-[44px] cursor-pointer items-center gap-1 text-accent hover:underline"
            >
              <CloseIcon />
              {t.clearWorkFilters}
            </button>
          )}
        </div>
        {/* ── 书家 / 地点筛选回显（来自深链接或跨栏目跳转） ── */}
        {(personLabel || placeLabel) && (
          <div
            role="group"
            aria-label={t.filtersActiveLabel}
            className="flex flex-wrap gap-2 my-2 wrap-anywhere"
          >
            {personLabel && personName && (
              <button
                type="button"
                aria-label={t.clearFilterFor(t.personTitle, personName)}
                onClick={() => set({ person: undefined }, { history: "push" })}
                className="inline-flex items-center gap-1.5 min-h-[44px] px-3 rounded-full border border-line-soft bg-surface-sunken font-kai text-note text-ink-2 hover:bg-surface-hover hover:text-accent-strong"
              >
                <span>{personLabel}</span>
                <CloseIcon className="text-[0.85em] opacity-70" />
              </button>
            )}
            {placeLabel && placeName && (
              <button
                type="button"
                aria-label={t.clearFilterFor(t.placesTitle, placeName)}
                onClick={() => set({ place: undefined }, { history: "push" })}
                className="inline-flex items-center gap-1.5 min-h-[44px] px-3 rounded-full border border-line-soft bg-surface-sunken font-kai text-note text-ink-2 hover:bg-surface-hover hover:text-accent-strong"
              >
                <span>{placeLabel}</span>
                <CloseIcon className="text-[0.85em] opacity-70" />
              </button>
            )}
          </div>
        )}

        {/* ── 状态 ─────────────────────────────────────────── */}
        {query.isLoading && <ListSkeleton rows={8} />}
        {query.isError && (
          <ErrorNotice message={String(query.error)} onRetry={() => query.refetch()} />
        )}
        {dynastiesQuery.isError && (
          <ErrorNotice
            message={String(dynastiesQuery.error)}
            onRetry={() => dynastiesQuery.refetch()}
          />
        )}
        {emptyPage && (
          <div role="status" className="py-3">
            <p className="m-0 font-kai text-note text-ink-3">{t.emptyPage}</p>
            <Button variant="quiet" className="mt-2" onClick={() => goToPage(1)}>
              {t.backToFirstPage}
            </Button>
          </div>
        )}
        {data && items.length === 0 && !emptyPage && (
          <Empty label={hasFilters ? t.noWorks : t.emptyWorksCatalogue} />
        )}

        {/* ── 作品目录：共享 WorkCard ──────────────────────── */}
        {items.length > 0 && (
          <ol className="works-list list-none p-0 m-0">
            {items.map((work, index) => (
              <li key={work.id}>
                <WorkCard
                  work={work}
                  locale={locale}
                  showDate
                  showCategory
                  state={originState}
                  ref={work.id === location.state?.returnWorkId ? returnRow : undefined}
                  indexLabel={catalogNumber(offset + index, locale)}
                />
              </li>
            ))}
          </ol>
        )}

        {/* ── 分页 ─────────────────────────────────────────── */}
        {!emptyPage && <Pagination page={page} totalPages={totalPages} onChange={goToPage} />}
      </div>
    </div>
  );
}
