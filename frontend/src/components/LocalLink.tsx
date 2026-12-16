/**
 * 语言感知的站内链接：按当前界面语言给中文基准路径加 /en 前缀。
 *
 * 只处理站内根路径；外链、相对路径和对象形式的查询更新保持原样。
 */

import type { ComponentProps } from "react";
import { Link } from "react-router-dom";
import { useLocale } from "../i18n/use-locale";
import { localePath } from "../lib/paths";

type LinkProps = ComponentProps<typeof Link>;

export function LocalLink({ to, ...rest }: LinkProps) {
  const { locale } = useLocale();
  const localized =
    typeof to === "string"
      ? localePath(to, locale)
      : to.pathname
        ? { ...to, pathname: localePath(to.pathname, locale) }
        : to;
  return <Link to={localized} {...rest} />;
}
