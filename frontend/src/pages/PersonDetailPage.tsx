/**
 * 书家详情：简介、署名的作品与实物。
 *
 * 布局与作品详情一致：徽章 → 标题 → 事实表 → 分节段落。
 * 作品与实物列表链接到各自详情页。
 *
 * 数据流：useParams() 获取 :personId → usePerson(personId)
 *         useDynasties() 把 dynasty_id 映射为朝代名。
 */

import { Link, useParams } from "react-router-dom";
import { ApiError } from "../api/client";
import { useDynasties, usePerson } from "../api/queries";
import { useLocale } from "../i18n/use-locale";
import { NotFoundPage } from "./NotFoundPage";
import { Badge, BackLink, Empty, ErrorNotice, Fact, Loading, Section } from "../components/ui";

export function PersonDetailPage() {
  const { t, locale } = useLocale();
  const { personId } = useParams();
  const query = usePerson(personId);
  const dynastiesQuery = useDynasties();

  if (!personId) return <NotFoundPage backTo="/persons" backLabel={t.navPersons} />;
  if (query.isError) {
    if (query.error instanceof ApiError && query.error.status === 404) {
      return <NotFoundPage backTo="/persons" backLabel={t.navPersons} />;
    }
    return <ErrorNotice message={String(query.error)} onRetry={() => query.refetch()} />;
  }
  if (!query.data) return <Loading />;
  const person = query.data;

  const dynastyName = (() => {
    if (!person.dynasty_id) return null;
    const d = (dynastiesQuery.data ?? []).find((x) => x.id === person.dynasty_id);
    return d ? (locale === "zh" ? d.zh : d.en) : person.dynasty_id;
  })();

  return (
    <article className="max-w-[920px] mx-auto">
      <header className="grid gap-1">
        <p className="m-0 mb-2.5 flex flex-wrap items-center gap-1.5">
          <Badge>{t.personTitle}</Badge>
          {person.state === "draft" && <Badge variant="draft">{t.reviewNoteLabel}</Badge>}
        </p>
        <h1
          lang="zh-Hans"
          className="font-zh font-semibold text-[clamp(25px,2.1vw,31px)] leading-[1.28] tracking-[0.015em] m-0"
        >
          {person.title_zh}
        </h1>
        {person.title_en && (
          <p lang="en" className="mt-1 text-ink-3 text-[13.5px] leading-[1.45]">
            {person.title_en}
          </p>
        )}
        {person.aliases.length > 0 && (
          <p className="mt-1 font-kai text-sm text-ink-3">
            {t.personAliasLabel}：{person.aliases.join(" · ")}
          </p>
        )}
      </header>

      <dl className="mt-5 pt-4 border-t border-line-soft">
        {dynastyName && <Fact term={t.personDynastyLabel}>{dynastyName}</Fact>}
      </dl>

      {(person.zh || person.en) && (
        <Section title={t.personBioLabel}>
          {person.zh && (
            <p lang="zh-Hans" className="mt-2 max-w-[72ch] text-ink-2 text-[14.5px] leading-[1.75]">
              {person.zh}
            </p>
          )}
          {person.en && (
            <p lang="en" className="mt-2 max-w-[72ch] text-ink-3 text-[14px] leading-[1.7]">
              {person.en}
            </p>
          )}
        </Section>
      )}

      <Section title={t.personWorksLabel}>
        {person.works.length === 0 ? (
          <Empty label={t.noWorks} />
        ) : (
          <ul className="list-none mt-2 p-0 grid gap-1">
            {person.works.map((w) => (
              <li key={w.id}>
                <Link
                  to={`/works/${w.id}`}
                  className="block py-[9px] px-1 text-[15px] hover:bg-surface-hover rounded-sm"
                >
                  {w.title_zh}
                </Link>
              </li>
            ))}
          </ul>
        )}
      </Section>

      <Section title={t.personObjectsLabel}>
        {person.objects.length === 0 ? (
          <Empty label={t.noObjects} />
        ) : (
          <ul className="list-none mt-2 p-0 grid gap-1">
            {person.objects.map((o) => (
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

      <BackLink to="/persons" label={t.navPersons} />
    </article>
  );
}
