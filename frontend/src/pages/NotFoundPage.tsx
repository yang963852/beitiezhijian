/** 404 页面：无效路径或详情页中不存在的实体。 */

import { Link } from "react-router-dom";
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
    <article className="max-w-[920px] mx-auto text-center py-12">
      <h1 className="font-zh text-4xl text-accent mb-2">{t.notFoundTitle}</h1>
      <p className="font-kai text-ink-2">{t.notFoundHint}</p>
      <p className="mt-4">
        <Link to={backTo} className="font-kai text-accent hover:underline">
          {backLabel ?? t.backHome}
        </Link>
      </p>
    </article>
  );
}
