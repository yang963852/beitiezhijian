/**
 * 笔记阅读页（T65）：安全渲染中英文 Markdown 正文。
 *
 * 数据流：useParams() 获取 :noteId → useNote(noteId) → NoteDetail。
 * 私有、草稿、无日期、未来日期与不存在的 ID 由后端统一返回 404，
 * 前端使用与其它详情页一致的 NotFoundPage，不展示存在性差异。
 *
 * 正文回退（T17 §6.3）：
 * - 当前语言有正文：直接显示；
 * - 当前语言缺失但另一语言有：显示另一语言并明确提示“缺译”；
 * - 两种语言都空：显示“暂无正文”，与缺译文案区分。
 *
 * 安全渲染规则集中在 MarkdownNote（T17 §5）：原始 HTML 不执行、
 * 链接/图片协议白名单、外链统一 target/rel、图片 lazy/async。
 */

import { useParams } from "react-router-dom";
import { ApiError } from "../api/client";
import { useNote } from "../api/queries";
import { useLocale } from "../i18n/use-locale";
import { NotFoundPage } from "./NotFoundPage";
import { BackLink, ErrorNotice, ArticleSkeleton, Tag } from "../components/ui";
import { MarkdownNote } from "../components/MarkdownNote";
import { formatPublishedDate } from "../lib/dates";

export function NoteDetailPage() {
  const { t, locale } = useLocale();
  const { noteId } = useParams();
  const query = useNote(noteId);

  if (!noteId) return <NotFoundPage backTo="/notes" backLabel={t.notesTitle} />;
  if (query.isError) {
    if (query.error instanceof ApiError && query.error.status === 404) {
      return <NotFoundPage backTo="/notes" backLabel={t.notesTitle} />;
    }
    return <ErrorNotice message={String(query.error)} onRetry={() => query.refetch()} />;
  }
  if (!query.data) return <ArticleSkeleton />;
  const note = query.data;

  const primaryTitle = locale === "en" && note.title_en ? note.title_en : note.title_zh;
  const secondaryTitle = primaryTitle === note.title_zh ? note.title_en : note.title_zh;

  const zh = note.zh?.trim() ? note.zh : null;
  const en = note.en?.trim() ? note.en : null;
  const body = (() => {
    if (locale === "zh") {
      if (zh) return { text: zh, lang: "zh-Hans" as const, missing: null };
      if (en) return { text: en, lang: "en" as const, missing: t.noteMissingZh };
    } else {
      if (en) return { text: en, lang: "en" as const, missing: null };
      if (zh) return { text: zh, lang: "zh-Hans" as const, missing: t.noteMissingEn };
    }
    return null;
  })();

  return (
    <article className="max-w-[920px] mx-auto">
      <header className="mb-5">
        <h1
          lang={primaryTitle === note.title_zh ? "zh-Hans" : "en"}
          className="font-zh font-semibold text-display leading-[1.28] tracking-[0.015em] m-0"
        >
          {primaryTitle}
        </h1>
        {secondaryTitle && secondaryTitle !== primaryTitle && (
          <p
            lang={secondaryTitle === note.title_zh ? "zh-Hans" : "en"}
            className="mt-1 text-ink-3 text-label leading-[1.45]"
          >
            {secondaryTitle}
          </p>
        )}
        <p className="mt-2 mb-0 font-kai text-caption text-ink-4">
          <time dateTime={note.published_at}>{formatPublishedDate(note.published_at, locale)}</time>
        </p>
      </header>

      {body ? (
        <>
          {body.missing && (
            <p className="mb-4">
              <Tag variant="warn">{body.missing}</Tag>
            </p>
          )}
          <MarkdownNote markdown={body.text} lang={body.lang} />
        </>
      ) : (
        <p className="font-kai text-body text-ink-3">{t.noteNoBody}</p>
      )}

      <BackLink to="/notes" label={t.notesTitle} />
    </article>
  );
}
