/** 404 页面：无效的作品 / 实物 / 地点链接。 */

import { Link } from "react-router-dom";
import { useLocale } from "../i18n/use-locale";

// 当 workId / objectId / placeId 为空或不存在时渲染此页面

export function NotFoundPage() {
  const { t } = useLocale();
  return (
    <article className="max-w-[920px] mx-auto text-center py-12">
      <h1 className="font-zh text-4xl text-accent mb-2">{t.notFoundTitle}</h1>
      <p className="font-kai text-ink-2">{t.notFoundHint}</p>
      <p className="mt-4">
        <Link to="/" className="font-kai text-accent hover:underline">
          {t.backHome}
        </Link>
      </p>
    </article>
  );
}
