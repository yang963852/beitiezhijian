/**
 * 旧路径 → 新路径重定向。
 * 保留查询串、hash 与 state，replace 不新增历史，避免后退回到旧地址。
 */

import { Navigate, useLocation, useParams } from "react-router-dom";
import { localeFromPath, localePath } from "../lib/paths";

type LegacyParams = Readonly<Record<string, string | undefined>>;

export function LegacyRedirect({ build }: { build: (params: LegacyParams) => string }) {
  const params = useParams();
  const { pathname, search, hash, state } = useLocation();
  // 旧路径同样分语言：/en/catalogue 回到 /en/chronology，中文旧路径不变。
  const target = localePath(build(params), localeFromPath(pathname));
  return <Navigate to={{ pathname: target, search, hash }} replace state={state} />;
}
