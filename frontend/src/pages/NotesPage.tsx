/**
 * 个人笔记目录（T64）：按发布时间倒序阅读作者公开文章。
 *
 * 数据流：URL q / page → useNotes({q, page, limit:20}) → NotePage 信封。
 * 列表只消费 NoteSummary，不请求正文；点击进入 /notes/:id 由 T65 渲染。
 * 空列表与加载失败必须区分（T17 §4.1 / T64 验收）。
 */

import { useMemo, useRef } from "react";
import { useLocation } from "react-router-dom";
import { LocalLink } from "../components/LocalLink";
import { useNotes } from "../api/queries";
import { useLocale } from "../i18n/use-locale";
import { NOTES_PARAM_SPEC, useListParams, type NotesParams } from "../lib/url-params";
import { formatPublishedDate } from "../lib/dates";
import { entityLang, entityName } from "../lib/localized";
import { Pagination } from "../components/Pagination";
import {
  Button,
  Empty,
  ErrorNotice,
  CollectionHeading,
  ListSkeleton,
  SearchInput,
} from "../components/ui";

const PAGE_LIMIT = 20;

export function NotesPage() {
  const { t, locale } = useLocale();
  const { search } = useLocation();
  const { values, set } = useListParams<NotesParams>(NOTES_PARAM_SPEC);

  const q = values.q ?? "";
  const page = values.page ?? 1;
  const editPushed = useRef(false);

  const params = useMemo(() => {
    const out: Record<string, string | number> = { page, limit: PAGE_LIMIT };
    if (q) out.q = q;
    return out;
  }, [q, page]);

  const query = useNotes(params);
  const data = query.data;
  const total = data?.total ?? 0;
  const totalPages = Math.max(1, Math.ceil(total / PAGE_LIMIT));
  const notes = data?.items ?? [];

  function goToPage(next: number) {
    const target = Math.min(Math.max(next, 1), totalPages);
    set({ page: target <= 1 ? undefined : target }, { history: "push" });
  }

  return (
    <div className="page">
      <CollectionHeading
        title={t.notesTitle}
        hint={t.notesHint}
        count={data ? t.notesTotal(total) : undefined}
      />

      <div className="max-w-reading mx-auto">
        <div className="collection-search">
          <SearchInput
            value={q}
            onChange={(event) => {
              const next = event.target.value || undefined;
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
            onKeyDown={(event) => {
              if (event.key === "Enter" && !event.nativeEvent.isComposing) {
                event.currentTarget.blur();
              }
            }}
            placeholder={t.searchNotes}
            aria-label={t.searchNotes}
          />
        </div>

        {query.isLoading && <ListSkeleton rows={6} />}
        {query.isError && (
          <ErrorNotice message={String(query.error)} onRetry={() => query.refetch()} />
        )}
        {data && notes.length === 0 && page > 1 && total > 0 && (
          <div role="status" className="py-3">
            <p className="m-0 font-kai text-note text-ink-3">{t.emptyPage}</p>
            <Button variant="quiet" className="mt-2" onClick={() => set({ page: undefined })}>
              {t.backToFirstPage}
            </Button>
          </div>
        )}
        {!query.isLoading && !query.isError && total === 0 && (
          <Empty label={q ? t.noMatchingNotes : t.noNotes} />
        )}

        {notes.length > 0 && (
          <nav aria-label={t.notesTitle}>
            <ul className="grid gap-4">
              {notes.map((note) => {
                // 标题只显示当前语言；英文缺译时用笔记 ID 的拼音 slug 替代。
                const title = entityName(note, locale);
                // 摘要只由编辑提供；当前语言缺失时不回退到另一种语言（T17 §6.2）。
                const summary = locale === "zh" ? note.summary_zh : note.summary_en;
                return (
                  <li key={note.id}>
                    <LocalLink
                      to={`/notes/${note.id}`}
                      state={{ notesSearch: search }}
                      className="paper-card block p-5 wrap-anywhere hover:text-accent focus-visible:text-accent"
                    >
                      <span
                        lang={entityLang(locale)}
                        className="block font-zh font-semibold text-title leading-[1.5] break-words"
                      >
                        {title}
                      </span>
                      <time
                        dateTime={note.published_at}
                        className="mt-1 block font-kai text-caption text-ink-4"
                      >
                        {formatPublishedDate(note.published_at, locale)}
                      </time>
                      {summary && (
                        <span className="mt-1 block max-w-[72ch] font-kai text-note text-ink-2 leading-[1.65]">
                          {summary}
                        </span>
                      )}
                    </LocalLink>
                  </li>
                );
              })}
            </ul>
          </nav>
        )}

        {totalPages > 1 && <Pagination page={page} totalPages={totalPages} onChange={goToPage} />}
      </div>
    </div>
  );
}
