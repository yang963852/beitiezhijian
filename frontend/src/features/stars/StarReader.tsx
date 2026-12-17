/**
 * 星图右侧书家阅读面板：人物卡片、带出处的关系列表与详情页入口。
 *
 * 关系另一端始终从完整书家目录索引，不受当前搜索筛选影响；常规浏览时
 * 与 StarAtlas 共享同一查询缓存。窄屏下面板位于星图下方，打开时自动
 * 滚入视野；关闭时把焦点还给原星点，方便键盘连续浏览。
 */

import { useEffect, useRef } from "react";
import { useLocation } from "react-router-dom";
import { LocalLink } from "../../components/LocalLink";
import type { PersonSummary } from "../../api/client";
import { usePeople, usePersonRelations } from "../../api/queries";
import { PersonCard } from "../../components/PersonCard";
import { useLocale } from "../../i18n/use-locale";
import { citationLabel } from "../../lib/labels";
import { entityName } from "../../lib/localized";
import { isSafeSourceUrl } from "../../lib/url-safety";

interface Props {
  person: PersonSummary;
  onVisit: (person: PersonSummary) => void;
  onClose: () => void;
}

export function StarReader({ person, onVisit, onClose }: Props) {
  const { t, locale } = useLocale();
  const { search } = useLocation();
  // 搜索会缩小图上的范围，关系另一端仍从完整图录索引。常规浏览复用同一个查询。
  const people = usePeople({ scope: "calligrapher" });
  const relations = usePersonRelations();
  const panel = useRef<HTMLElement>(null);
  const byId = new Map(people.data?.items.map((item) => [item.id, item]));
  // 关系有方向，但面板要列出“与当前书家相连的人”：按 from/to 判断另一端，
  // 另一端不在完整目录中（例如数据缺失）就不展示，避免生成死链接。
  const connected = (relations.data ?? []).flatMap((rel) => {
    const otherId =
      rel.from_id === person.id ? rel.to_id : rel.to_id === person.id ? rel.from_id : undefined;
    const other = otherId && byId.get(otherId);
    return other ? [{ rel, other }] : [];
  });
  useEffect(() => {
    // 窄屏（≤900px）阅读面板排在星图下方，选中后滚动到面板顶部。
    const reader = panel.current;
    if (reader && window.innerWidth <= 900) {
      reader.scrollIntoView?.({ block: "start" });
    }
  }, []);
  return (
    <aside className="star-reader" ref={panel} aria-label={entityName(person, locale)}>
      <header>
        <LocalLink
          to={"/persons/" + person.id}
          state={{ starSearch: search }}
          className="text-accent-strong font-kai"
        >
          {t.starProfile} →
        </LocalLink>
        <button
          type="button"
          onClick={() => {
            // 关闭前把焦点还给被选中的星点并滚到视口中间，避免焦点丢到 body。
            const selected = panel.current?.parentElement?.querySelector<HTMLButtonElement>(
              ".planet[aria-pressed=true]"
            );
            selected?.focus({ preventScroll: true });
            selected?.scrollIntoView?.({ block: "center" });
            onClose();
          }}
          aria-label={t.starClose}
        >
          ×
        </button>
      </header>
      <PersonCard person={person} locale={locale} showDynasty={false} starSearch={search} />
      <h3 className="font-zh">{t.starLinks}</h3>
      {/* 加载与失败状态各自提供重试；只修数据源错误，不做局部静默回退。 */}
      {people.isError || relations.isError ? (
        <button onClick={() => (people.isError ? people.refetch() : relations.refetch())}>
          {t.starFailed} · {t.retry}
        </button>
      ) : people.isLoading || relations.isLoading ? (
        <p>{t.loading}</p>
      ) : !connected.length ? (
        <p>{t.starNone}</p>
      ) : (
        <ul>
          {connected.map(({ rel, other }) => {
            // 关系标签只显示当前语言；英文缺译时用中性标签，不回退中文。
            const text =
              locale === "zh" ? (rel.label_zh ?? t.starUnknown) : (rel.label_en ?? t.starUnknown);
            return (
              <li key={rel.from_id + "-" + rel.to_id + "-" + rel.type}>
                <button type="button" className="text-accent-strong" onClick={() => onVisit(other)}>
                  {entityName(other, locale)} →
                </button>
                {rel.state === "draft" && <small className="text-draft">{t.draftLabel}</small>}
                <p className="font-kai">{text}</p>
                {rel.sources.map((source) => (
                  <div className="star-citation" key={source.id}>
                    {t.starSource}
                    {t.labelSeparator}
                    {source.url && isSafeSourceUrl(source.url) ? (
                      <a href={source.url} target="_blank" rel="noopener noreferrer">
                        {citationLabel(source.title, locale)} ↗
                      </a>
                    ) : (
                      citationLabel(source.title, locale)
                    )}
                  </div>
                ))}
              </li>
            );
          })}
        </ul>
      )}
    </aside>
  );
}
