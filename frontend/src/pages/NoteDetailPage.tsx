/**
 * 笔记阅读页（T65）：安全渲染中英文 Markdown 正文。
 *
 * 数据流：useParams() 获取 :noteId → useNote(noteId) → NoteDetail。
 * 私有、草稿、无日期、未来日期与不存在的 ID 由后端统一返回 404，
 * 前端使用与其它详情页一致的 NotFoundPage，不展示存在性差异。
 *
 * 正文回退（T17 §6.3）：
 * - 当前语言有正文：直接显示；
 * - 中文缺译时可读英文；英文缺译时仅显示提示；
 * - 两种语言都空：显示“暂无正文”，与缺译文案区分。
 *
 * 安全渲染规则集中在 MarkdownNote（T17 §5）：原始 HTML 不执行、
 * 链接/图片协议白名单、外链统一 target/rel、图片 lazy/async。
 */

import { useCallback, useEffect, useState } from "react";
import { useLocation, useParams } from "react-router-dom";
import { ApiError } from "../api/client";
import { useNote } from "../api/queries";
import { useLocale } from "../i18n/use-locale";
import { NotFoundPage } from "./NotFoundPage";
import { LocalLink } from "../components/LocalLink";
import { ErrorNotice, ArticleSkeleton, Tag } from "../components/ui";
import { MarkdownNote } from "../components/MarkdownNote";
import { formatPublishedDate } from "../lib/dates";
import { entityLang, entityName } from "../lib/localized";

interface NoteHeading {
  id: string;
  title: string;
  level: number;
}

export function NoteDetailPage() {
  const { t, locale } = useLocale();
  const { noteId } = useParams();
  const query = useNote(noteId);
  const location = useLocation();
  const search = location.state?.notesSearch;
  const backTo = "/notes" + (typeof search === "string" && search.startsWith("?") ? search : "");
  const [headings, setHeadings] = useState<NoteHeading[]>([]);

  // 只读已安全渲染的正文标题，避免把代码块、引文或 Markdown 链接语法抄进目录。
  const collectHeadings = useCallback((node: HTMLDivElement | null) => {
    if (!node) return;
    const items: NoteHeading[] = [];
    for (const heading of node.querySelectorAll<HTMLElement>(
      ".note-markdown > :is(h2, h3, h4, h5, h6)"
    )) {
      const title = heading.textContent.trim();
      if (!title) continue;
      heading.id = `note-section-${items.length + 1}`;
      heading.tabIndex = -1;
      items.push({ id: heading.id, title, level: Number(heading.tagName[1]) });
    }
    setHeadings(items);
  }, []);

  // 深链接首次打开时正文异步到达，等目录也占好位置再滚动。
  useEffect(() => {
    if (!headings.length || !/^#note-(contents|section-\d+)$/.test(location.hash)) return;
    const target = document.getElementById(location.hash.slice(1));
    target?.focus({ preventScroll: true });
    target?.scrollIntoView?.({ block: "start" });
  }, [headings, location.hash, location.key]);

  if (!noteId) return <NotFoundPage backTo={backTo} backLabel={t.notesTitle} />;
  if (query.isError) {
    if (query.error instanceof ApiError && query.error.status === 404) {
      return <NotFoundPage backTo={backTo} backLabel={t.notesTitle} />;
    }
    return (
      <div className="page">
        <LocalLink to={backTo}>{t.backToNotes}</LocalLink>
        <ErrorNotice message={String(query.error)} onRetry={() => query.refetch()} />
      </div>
    );
  }
  if (!query.data) return <ArticleSkeleton />;
  const note = query.data;

  // 标题只显示当前语言；英文缺译时用笔记 ID 的拼音 slug 替代。
  const title = entityName(note, locale);

  const zh = note.zh?.trim() ? note.zh : null;
  const en = note.en?.trim() ? note.en : null;
  // 正文与界面语言分离：英文页缺译时不回退中文，只显示缺译标记。
  const body = (() => {
    if (locale === "zh") {
      if (zh) return { text: zh, lang: "zh-Hans" as const, missing: null };
      if (en) return { text: en, lang: "en" as const, missing: t.noteMissingZh };
      return null;
    }
    if (en) return { text: en, lang: "en" as const, missing: null };
    if (zh) return { text: null, lang: "en" as const, missing: t.noteMissingEn };
    return null;
  })();

  const hasContents = body?.text && headings.length > 1;
  const mainLevel = Math.min(...headings.map((heading) => heading.level));
  const sectionLink = (id: string) => ({
    to: { hash: "#" + id, search: location.search },
    state: location.state,
  });

  return (
    <article className="page note-page">
      <div className="note-tools font-sans text-note">
        <LocalLink to={backTo}>
          <span aria-hidden="true">←</span> {t.backToNotes}
        </LocalLink>
        {hasContents && (
          <LocalLink {...sectionLink("note-contents")}>
            <span aria-hidden="true">☰</span> {t.noteContents}
          </LocalLink>
        )}
      </div>
      <header className="mb-5">
        <h1
          lang={entityLang(locale)}
          className="font-zh font-semibold text-display leading-[1.28] tracking-[0.015em] m-0"
        >
          {title}
        </h1>
        <p className="mt-2 mb-0 font-kai text-caption text-ink-4">
          <time dateTime={note.published_at}>{formatPublishedDate(note.published_at, locale)}</time>
        </p>
      </header>

      {hasContents && (
        <nav id="note-contents" aria-label={t.noteContents} tabIndex={-1}>
          <ul>
            {headings.map(({ id, title, level }, index) => (
              <li
                key={id}
                className={
                  level === mainLevel && headings[index + 1]?.level > level
                    ? "note-group"
                    : undefined
                }
              >
                <LocalLink {...sectionLink(id)}>{title}</LocalLink>
              </li>
            ))}
          </ul>
        </nav>
      )}
      {body ? (
        <>
          {body.missing && (
            <p className="mb-4">
              <Tag variant="warn">{body.missing}</Tag>
            </p>
          )}
          {body.text && (
            <div key={body.text} ref={collectHeadings}>
              <MarkdownNote markdown={body.text} lang={body.lang} />
            </div>
          )}
        </>
      ) : (
        <p className="font-kai text-body text-ink-3">{t.noteNoBody}</p>
      )}
    </article>
  );
}
