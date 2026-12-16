/**
 * 书家详情（T60）：生平、生卒、主要署名作品、其他关联、实物与来源。
 *
 * 契约要点（T16 §5）：
 * - 只有 primary_attribution=true 的作品进入“主要署名作品”；
 * - 争议署名与其它角色放在“其他关联”，并保留原始角色/确定度标签；
 * - 不把自动关联写成“代表作”；
 * - 缺生卒信息显示“生卒待考”，不从简介或朝代起止年推断；
 * - 书家 → 作品 → 实物、书家 → 编年、书家 → 返回图录均可走通。
 *
 * 数据流：useParams() 获取 :personId → usePerson(personId)；
 *         useDynasties() 把 dynasty_id 映射为朝代名。
 */

import { useLocation, useParams } from "react-router-dom";
import { LocalLink } from "../components/LocalLink";
import { ApiError, type AttributionRef } from "../api/client";
import { useDynasties, usePerson } from "../api/queries";
import { useLocale } from "../i18n/use-locale";
import { NotFoundPage } from "./NotFoundPage";
import {
  Badge,
  BackLink,
  Empty,
  ErrorNotice,
  Fact,
  ArticleSkeleton,
  Section,
  Tag,
} from "../components/ui";
import { WorkCard } from "../components/WorkCard";
import { MarkdownProse } from "../components/MarkdownProse";
import { formatPersonLifeDates } from "../lib/dates";
import type { OriginState } from "../lib/origin";
import { isSafeSourceUrl } from "../lib/url-safety";
import {
  attributionRolesEn,
  attributionRolesZh,
  calligrapherStatesEn,
  calligrapherStatesZh,
  certaintyEn,
  certaintyZh,
  collectionKindsEn,
  collectionKindsZh,
  labelOf,
  objectTypesEn,
  objectTypesZh,
  survivalEn,
  survivalZh,
} from "../lib/labels";

export function PersonDetailPage() {
  const { t, locale } = useLocale();
  const { personId } = useParams();
  const { state } = useLocation();
  const starSearch =
    typeof state?.starSearch === "string" && state.starSearch.startsWith("?")
      ? state.starSearch
      : "";
  const query = usePerson(personId);
  const dynastiesQuery = useDynasties();

  if (!personId) return <NotFoundPage backTo="/persons" backLabel={t.navPersons} />;
  if (query.isError) {
    if (query.error instanceof ApiError && query.error.status === 404) {
      return <NotFoundPage backTo="/persons" backLabel={t.navPersons} />;
    }
    return <ErrorNotice message={String(query.error)} onRetry={() => query.refetch()} />;
  }
  if (!query.data) return <ArticleSkeleton />;
  const person = query.data;

  const dynastyName = (() => {
    if (!person.dynasty_id) return null;
    const dynasty = (dynastiesQuery.data ?? []).find((item) => item.id === person.dynasty_id);
    return dynasty ? (locale === "zh" ? dynasty.zh : dynasty.en) : null;
  })();

  const stateLabels = locale === "zh" ? calligrapherStatesZh : calligrapherStatesEn;
  const roleLabels = locale === "zh" ? attributionRolesZh : attributionRolesEn;
  const certaintyLabels = locale === "zh" ? certaintyZh : certaintyEn;
  const objectTypeLabels = locale === "zh" ? objectTypesZh : objectTypesEn;
  const survivalLabels = locale === "zh" ? survivalZh : survivalEn;
  const collectionKindLabels = locale === "zh" ? collectionKindsZh : collectionKindsEn;

  const isCalligrapher = ["documented", "approximate", "disputed"].includes(
    person.calligrapher_state
  );
  const primaryName = locale === "en" && person.title_en ? person.title_en : person.title_zh;
  const secondaryName = primaryName === person.title_zh ? person.title_en : person.title_zh;

  // §02 从人读到帖：来路经路由 state 传给作品与实物，不写 URL。
  const originState: OriginState = {
    origin: { personId: person.id, name: primaryName, dynasty: dynastyName },
  };

  const workLinks = person.work_links ?? [];
  const primaryWorks = workLinks.filter((link) => link.primary_attribution);
  const otherWorks = workLinks.filter((link) => !link.primary_attribution);
  const roles = person.roles ?? [];
  const sources = person.sources ?? [];
  // T58 验收：缺来源不显示确定结论。生卒信息只有在人物级来源存在时展示，
  // 否则回退为“生卒待考”；数据仍保留在 API 中，待编辑补来源后再呈现。
  // 有来源的小传可能保留纪年，未单独著录不等于史料中未载。不要从正文抽取数值。
  const lifeDates =
    !person.life_dates && sources.length > 0 && (person.zh?.trim() || person.en?.trim())
      ? t.lifeDatesUnrecorded
      : formatPersonLifeDates(sources.length > 0 ? person.life_dates : null, locale);
  const objectLinks = person.object_links ?? [];
  const objectItems =
    objectLinks.length > 0
      ? objectLinks
      : (person.objects ?? []).map((object) => ({
          object,
          attributions: [] as AttributionRef[],
          primary_attribution: false,
        }));

  const attributionText = (attributions: AttributionRef[]) =>
    attributions
      .map(
        (attribution) =>
          `${labelOf(roleLabels, attribution.role)} · ${labelOf(
            certaintyLabels,
            attribution.certainty,
            attribution.certainty
          )}`
      )
      .join(locale === "zh" ? "；" : "; ");

  const renderWorks = (links: typeof workLinks) => (
    <ul className="list-none mt-2 p-0">
      {links.map((link) => (
        <li key={link.work.id}>
          <WorkCard work={link.work} locale={locale} showDate state={originState} />
          <p className="mt-0.5 mb-2 font-kai text-caption text-ink-3">
            {attributionText(link.attributions)}
          </p>
        </li>
      ))}
    </ul>
  );

  return (
    <article className="page">
      <header className="grid gap-1">
        <p className="m-0 mb-2.5 flex flex-wrap items-center gap-1.5">
          <Badge>{isCalligrapher ? t.personTitle : t.personRecordTitle}</Badge>
          <Tag
            variant={
              person.calligrapher_state === "documented"
                ? "ok"
                : person.calligrapher_state === "none"
                  ? "default"
                  : "warn"
            }
          >
            {labelOf(stateLabels, person.calligrapher_state)}
          </Tag>
          {person.state === "draft" && <Badge variant="draft">{t.draftLabel}</Badge>}
        </p>
        <h1
          lang={primaryName === person.title_zh ? "zh-Hans" : "en"}
          className="font-zh font-semibold text-display leading-[1.28] tracking-[0.015em] m-0"
        >
          {primaryName}
        </h1>
        {secondaryName && (
          <p
            lang={secondaryName === person.title_zh ? "zh-Hans" : "en"}
            className="mt-1 text-ink-3 text-label leading-[1.45]"
          >
            {secondaryName}
          </p>
        )}
        {person.aliases.length > 0 && (
          <p className="mt-1 font-kai text-body text-ink-3">
            {t.personAliasLabel}
            {t.labelSeparator}
            <span lang="zh-Hans">{person.aliases.join(" · ")}</span>
          </p>
        )}
      </header>

      {dynastiesQuery.isError && (
        <ErrorNotice
          message={String(dynastiesQuery.error)}
          onRetry={() => dynastiesQuery.refetch()}
        />
      )}

      <dl className="rule-above">
        <Fact term={t.personDynastyLabel}>
          {dynastyName ??
            (person.dynasty_id
              ? dynastiesQuery.isLoading
                ? t.loading
                : t.dynastyNameUnavailable
              : t.periodUnknownLabel)}
          {person.dynasty_id && (
            <span className="block mt-0.5">
              <LocalLink
                to={`/chronology?dynasty=${encodeURIComponent(person.dynasty_id)}`}
                className="font-kai text-caption text-accent no-underline hover:underline"
              >
                {t.chronologyViewDynasty}
              </LocalLink>
            </span>
          )}
        </Fact>
        <Fact term={t.personLifeLabel}>{lifeDates}</Fact>
        {roles.length > 0 && (
          <Fact term={t.personRolesLabel}>
            {roles.map((role) => labelOf(roleLabels, role)).join(" · ")}
          </Fact>
        )}
      </dl>

      {(person.zh || person.en) && (
        <Section title={t.personBioLabel}>
          {(locale === "zh"
            ? [
                { text: person.zh, lang: "zh-Hans" as const, muted: false },
                { text: person.en, lang: "en" as const, muted: true },
              ]
            : [
                { text: person.en, lang: "en" as const, muted: false },
                { text: person.zh, lang: "zh-Hans" as const, muted: true },
              ]
          )
            .filter((entry) => entry.text)
            .map((entry) => (
              <MarkdownProse
                key={entry.lang}
                markdown={entry.text ?? ""}
                lang={entry.lang}
                muted={entry.muted}
                barePersonLinks
              />
            ))}
        </Section>
      )}

      {workLinks.length === 0 && (
        <Section title={t.personWorksLabel}>
          <Empty label={t.personWorksEmpty} />
        </Section>
      )}

      {primaryWorks.length > 0 && (
        <Section title={t.personPrimaryWorksLabel}>{renderWorks(primaryWorks)}</Section>
      )}

      {otherWorks.length > 0 && (
        <Section title={t.personOtherWorksLabel}>{renderWorks(otherWorks)}</Section>
      )}

      <Section title={t.personObjectsLabel}>
        {objectItems.length === 0 ? (
          <Empty label={t.noObjects} />
        ) : (
          <ul className="list-none mt-2 p-0 grid gap-1">
            {objectItems.map((item) => {
              const placeName = item.object.collection_place
                ? locale === "zh"
                  ? item.object.collection_place.name_zh
                  : (item.object.collection_place.name_en ?? item.object.collection_place.name_zh)
                : null;
              const meta = [
                labelOf(objectTypeLabels, item.object.object_type),
                labelOf(survivalLabels, item.object.survival_status),
                placeName
                  ? `${labelOf(collectionKindLabels, item.object.collection_kind)} · ${placeName}`
                  : labelOf(collectionKindLabels, item.object.collection_kind),
              ].filter(Boolean);
              return (
                <li key={item.object.id} className="border-b border-line-soft last:border-b-0">
                  <LocalLink
                    to={`/objects/${item.object.id}`}
                    state={originState}
                    className="block py-[9px] px-1 hover:bg-surface-hover rounded-sm"
                  >
                    <span lang="zh-Hans" className="block text-lead text-ink">
                      {item.object.title_zh}
                    </span>
                    {item.object.title_en && (
                      <span lang="en" className="block font-sans text-caption text-ink-3">
                        {item.object.title_en}
                      </span>
                    )}
                    <span className="block mt-0.5 font-kai text-caption text-ink-3">
                      {meta.join(" · ")}
                    </span>
                  </LocalLink>
                  {item.attributions.length > 0 && (
                    <p className="mt-0.5 mb-2 font-kai text-caption text-ink-3">
                      {attributionText(item.attributions)}
                    </p>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </Section>

      {sources.length > 0 && (
        <Section title={t.sourcesLabel}>
          <ul className="list-none mt-2 p-0 grid gap-2.5">
            {sources.map((source) => (
              <li
                key={source.id}
                className="min-w-0 wrap-anywhere text-ink-2 text-caption leading-[1.55]"
              >
                <span className="text-ink">{source.title}</span>
                {source.publisher && <span> · {source.publisher}</span>}
                {source.locator && <span> · {source.locator}</span>}
                {source.url &&
                  (isSafeSourceUrl(source.url) ? (
                    <a
                      href={source.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-accent no-underline hover:underline ml-1"
                    >
                      {source.url}
                    </a>
                  ) : (
                    <span className="ml-1 font-mono text-micro text-ink-4">{source.url}</span>
                  ))}
                <span className="block text-ink-4">
                  {t.accessedAtLabel}
                  {t.labelSeparator}
                  <time dateTime={source.accessed_at}>{source.accessed_at}</time>
                </span>
              </li>
            ))}
          </ul>
        </Section>
      )}

      <BackLink to={"/persons" + starSearch} label={starSearch ? t.starMap : t.navPersons} />
    </article>
  );
}
