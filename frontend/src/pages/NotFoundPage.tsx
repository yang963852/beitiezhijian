/** 404 页面：无效路径或详情页中不存在的实体。 */

import { LocalLink } from "../components/LocalLink";
import { useLocale } from "../i18n/use-locale";

/**
 * 通配路由直接渲染默认返回首页。
 * 详情页在实体 404 时可传入回所属栏目的链接，避免用户困在死胡同。
 */
export function NotFoundPage({
  backTo = "/",
  backLabel,
}: {
  backTo?: string;
  backLabel?: string;
} = {}) {
  const { t } = useLocale();
  return (
    <article className="page py-16 text-center">
      <p className="m-0 font-mono text-caption tracking-[0.32em] text-ink-4">404</p>
      <h1 className="mt-3 font-zh text-display font-semibold tracking-[0.04em] text-ink">
        {t.notFoundTitle}
      </h1>
      <p className="mt-3 font-kai text-body text-ink-3">{t.notFoundHint}</p>
      <p className="mt-6">
        <LocalLink to={backTo} className="font-kai text-note text-accent hover:underline">
          {backLabel ?? t.backHome}
        </LocalLink>
      </p>
    </article>
  );
}
