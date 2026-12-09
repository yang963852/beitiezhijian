/**
 * 作品详情页：背景、撰书者、考证、传世实物与文献来源。
 * 使用 .detail 样式：徽章 → 标题 → 事实表 → 分节段落（.section）。
 * 每个 section 有菱形标题标记与分隔线，与原始设计一致。
 *
 * 数据流：useParams() 获取 :workId → useWork(workId) 获取作品详情
 *         useObjects({work_id}) 获取传世实物列表
 */

import { Link, useParams } from "react-router-dom";
import { ApiError } from "../api/client";
import { useWork, useObjects } from "../api/queries";
import { useLocale } from "../i18n/use-locale";
import { NotFoundPage } from "./NotFoundPage";
import { Badge, BackLink, Empty, ErrorNotice, Fact, Loading, Section } from "../components/ui";

export function WorkDetailPage() {
  const { t } = useLocale();
  const { workId } = useParams();
  const workQuery = useWork(workId);
  const objectsQuery = useObjects({ work_id: workId ?? "" });

  if (!workId) return <NotFoundPage backTo="/works" backLabel={t.backToWorks} />;
  if (workQuery.isError) {
    if (workQuery.error instanceof ApiError && workQuery.error.status === 404) {
      return <NotFoundPage backTo="/works" backLabel={t.backToWorks} />;
    }
    return <ErrorNotice message={String(workQuery.error)} onRetry={() => workQuery.refetch()} />;
  }
  if (!workQuery.data) return <Loading />;
  const work = workQuery.data;

  return (
    <article className="max-w-[920px] mx-auto">
      <header className="grid gap-1">
        <p className="m-0 mb-2.5 flex flex-wrap items-center gap-1.5">
          <Badge>{work.study_category === "bei" ? t.studyBei : t.studyTie}</Badge>
        </p>
        <h1
          lang="zh-Hans"
          className="font-zh font-semibold text-[clamp(25px,2.1vw,31px)] leading-[1.28] tracking-[0.015em] m-0"
        >
          {work.title_zh}
        </h1>
        {work.title_en && (
          <p lang="en" className="mt-1 text-ink-3 text-[13.5px] leading-[1.45]">
            {work.title_en}
          </p>
        )}
      </header>

      <dl className="mt-5 pt-4 border-t border-line-soft">
        <Fact term={t.dynastyLabel}>{work.dynasty_qualifier ?? work.dynasty_id}</Fact>
        {work.script && <Fact term={t.scriptLabel}>{work.script}</Fact>}
      </dl>

      {work.background_zh && (
        <Section title={t.backgroundLabel}>
          <p lang="zh-Hans" className="mt-2 max-w-[72ch] text-ink-2 text-[14.5px] leading-[1.75]">
            {work.background_zh}
          </p>
          {work.background_en && (
            <p lang="en" className="mt-2 max-w-[72ch] text-ink-3 text-[14px] leading-[1.7]">
              {work.background_en}
            </p>
          )}
        </Section>
      )}

      {work.attributions.length > 0 && (
        <Section title={t.attributionLabel}>
          <ul className="list-none mt-3 p-0 grid gap-2.5">
            {work.attributions.map((a, i) => (
              <li key={i} className="flex flex-wrap items-baseline gap-1">
                <span className="min-w-[5em] text-ink-4 text-[11.5px] tracking-[0.04em] font-kai">
                  [{a.role}]
                </span>
                <span lang="zh-Hans" className="font-zh text-[15px] text-ink">
                  {a.name_zh}
                </span>
                {a.name_en && (
                  <span lang="en" className="text-xs text-ink-4">
                    {" "}
                    · {a.name_en}
                  </span>
                )}
              </li>
            ))}
          </ul>
        </Section>
      )}

      {work.claims.length > 0 && (
        <Section title={t.claimsLabel}>
          <ul className="list-none mt-3 p-0 grid gap-3.5">
            {work.claims.map((c) => (
              <li key={c.id} className="border-l-2 border-line pl-3">
                <p className="m-[3px_0] font-reading text-ink">{c.value}</p>
                <span className="block mt-1 font-kai text-xs text-ink-3">
                  [{c.kind}] · {c.voice ?? "—"} · {c.locator}
                </span>
              </li>
            ))}
          </ul>
        </Section>
      )}

      <Section title={t.objectsLabel}>
        {objectsQuery.isLoading && <Loading />}
        {objectsQuery.isError && (
          <ErrorNotice
            message={String(objectsQuery.error)}
            onRetry={() => objectsQuery.refetch()}
          />
        )}
        {objectsQuery.data && objectsQuery.data.length === 0 && <Empty label={t.noObjects} />}
        {objectsQuery.data && objectsQuery.data.length > 0 && (
          <ul className="list-none mt-2 p-0 grid gap-1">
            {objectsQuery.data.map((o) => (
              <li key={o.id}>
                <Link
                  to={`/objects/${o.id}`}
                  className="block py-[9px] px-1 text-[15px] hover:bg-surface-hover rounded-sm"
                >
                  {o.title_zh}
                </Link>
              </li>
            ))}
          </ul>
        )}
      </Section>

      {work.sources.length > 0 && (
        <details className="mt-3.5">
          <summary className="cursor-pointer text-accent font-kai text-[12.5px]">
            {t.sourcesLabel}
          </summary>
          <ul className="list-none mt-2 p-0 grid gap-2.5">
            {work.sources.map((s) => (
              <li key={s.id} className="text-ink-2 text-[12.5px] leading-[1.55]">
                <span className="text-ink">{s.title}</span>
                {s.url && (
                  <a
                    href={s.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-accent no-underline hover:underline ml-1"
                  >
                    {s.url}
                  </a>
                )}
              </li>
            ))}
          </ul>
        </details>
      )}

      {(work.review_note_zh || work.notes_zh.length > 0) && (
        <details className="mt-3.5">
          <summary className="cursor-pointer text-accent font-kai text-[12.5px]">
            {t.reviewNoteLabel} / {t.notesLabel}
          </summary>
          {work.review_note_zh && (
            <p className="mt-2 text-sm text-ink-2 bg-accent-wash p-2.5 rounded-sm">
              {work.review_note_zh}
            </p>
          )}
          {work.notes_zh.length > 0 && (
            <ul className="mt-2 pl-[18px] text-[13.5px] text-ink-2 font-reading leading-[1.62] space-y-2">
              {work.notes_zh.map((n, i) => (
                <li key={i}>{n}</li>
              ))}
            </ul>
          )}
        </details>
      )}

      <BackLink to="/works" label={t.backToWorks} />
    </article>
  );
}
