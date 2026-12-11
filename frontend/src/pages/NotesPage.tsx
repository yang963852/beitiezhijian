/**
 * 个人笔记目录（T64）：按发布时间倒序阅读作者公开文章。
 *
 * 数据流：URL q / page → useNotes({q, page, limit:20}) → NotePage 信封。
 * 列表只消费 NoteSummary，不请求正文；点击进入 /notes/:id 由 T65 渲染。
 * 空列表与加载失败必须区分（T17 §4.1 / T64 验收）。
 */

import { useMemo, useRef } from "react";
import { Link } from "react-router-dom";
import { useNotes } from "../api/queries";
import { useLocale } from "../i18n/use-locale";
import { NOTES_PARAM_SPEC, useListParams, type NotesParams } from "../lib/url-params";
import { formatPublishedDate } from "../lib/dates";
import { Pagination } from "../components/Pagination";
import { Button, Empty, ErrorNotice, ListSkeleton, TextInput } from "../components/ui";

const PAGE_LIMIT = 20;

export function NotesPage() {
  const { t, locale } = useLocale();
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
      <header className="mb-[var(--stack-4)]">
        <h1 className="font-zh text-heading font-semibold tracking-[0.03em] mt-0 mb-1">
          {t.notesTitle}
        </h1>
        <p className="font-kai text-body text-ink-3 mb-1">{t.notesHint}</p>
        {data && <p className="font-kai text-caption text-ink-4 mt-0">{t.notesTotal(total)}</p>}
      </header>

      {/* 标签栏留空：检索、列表与分页统一挂在正文栏。 */}
      <div className="lanes">
        <div className="flex flex-wrap gap-2 py-3 mb-2">
          <TextInput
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
            className="flex-1"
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
            <ul className="list-none p-0 m-0">
              {notes.map((note) => {
                const primaryTitle =
                  locale === "en" && note.title_en ? note.title_en : note.title_zh;
                const secondaryTitle =
                  primaryTitle === note.title_zh ? note.title_en : note.title_zh;
                // 摘要只由编辑提供；当前语言缺失时不回退到另一种语言（T17 §6.2）。
                const summary = locale === "zh" ? note.summary_zh : note.summary_en;
                return (
                  <li key={note.id}>
                    <Link
                      to={`/notes/${note.id}`}
                      className="row-accent block py-[12px] px-1 border-b border-line-soft"
                    >
                      <span
                        lang={primaryTitle === note.title_zh ? "zh-Hans" : "en"}
                        className="block font-zh font-medium text-base text-ink leading-[1.5] break-words"
                      >
                        {primaryTitle}
                      </span>
                      {secondaryTitle && secondaryTitle !== primaryTitle && (
                        <span
                          lang={secondaryTitle === note.title_zh ? "zh-Hans" : "en"}
                          className="mt-0.5 block text-caption text-ink-3 break-words"
                        >
                          {secondaryTitle}
                        </span>
                      )}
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
                    </Link>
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
