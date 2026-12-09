/**
 * 笔记栏目（第四栏目）。
 *
 * T64/T65 之前的真实建设状态：不伪造文章列表，明确告知建设中，
 * 并提供其余三个栏目的入口，避免死胡同。
 */

import { Link } from "react-router-dom";
import { useLocale } from "../i18n/use-locale";

export function NotesPage() {
  const { t } = useLocale();

  return (
    <div className="max-w-[920px] mx-auto">
      <header className="mb-6">
        <h1 className="font-zh text-[26px] font-semibold tracking-[0.03em] mt-0 mb-1">
          {t.notesTitle}
        </h1>
        <p className="font-kai text-sm text-ink-3">{t.notesHint}</p>
      </header>

      <section className="rounded-lg border border-line-soft bg-surface p-6 text-center shadow-sm">
        <h2 className="font-zh text-xl font-semibold text-ink m-0">{t.underConstructionTitle}</h2>
        <p className="mt-2 max-w-[52ch] mx-auto font-kai text-sm text-ink-3 leading-[1.7]">
          {t.underConstructionHint}
        </p>
        <nav
          aria-label={t.notesTitle}
          className="mt-5 flex flex-wrap justify-center gap-x-5 gap-y-2 font-kai text-sm"
        >
          <Link to="/" className="text-accent hover:underline">
            {t.navMap}
          </Link>
          <Link to="/chronology" className="text-accent hover:underline">
            {t.navChronology}
          </Link>
          <Link to="/persons" className="text-accent hover:underline">
            {t.navPersons}
          </Link>
        </nav>
      </section>
    </div>
  );
}
