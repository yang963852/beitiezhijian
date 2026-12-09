/**
 * 笔记详情占位页（T28 注册路由，T65 接入真实内容）。
 * 不展示虚构正文；只说明尚未开放并返回笔记列表。
 */

import { useParams } from "react-router-dom";
import { useLocale } from "../i18n/use-locale";
import { BackLink } from "../components/ui";

export function NoteDetailPage() {
  const { t } = useLocale();
  const { noteId } = useParams();

  return (
    <article className="max-w-[920px] mx-auto text-center py-12">
      <h1 className="font-zh text-[26px] font-semibold tracking-[0.03em] mt-0 mb-2">
        {t.notesTitle}
      </h1>
      <p className="font-kai text-sm text-ink-3">{t.noteDetailUnavailable}</p>
      {noteId && <p className="mt-2 font-mono text-xs text-ink-4">{noteId}</p>}
      <BackLink to="/notes" label={t.notesTitle} />
    </article>
  );
}
