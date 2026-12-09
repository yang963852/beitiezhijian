/**
 * 旧路径 → 新路径重定向。
 * 保留查询串、hash 与 state，replace 不新增历史，避免后退回到旧地址。
 */

import { Navigate, useLocation, useParams } from "react-router-dom";

type LegacyParams = Readonly<Record<string, string | undefined>>;

export function LegacyRedirect({ build }: { build: (params: LegacyParams) => string }) {
  const params = useParams();
  const { search, hash, state } = useLocation();
  return <Navigate to={{ pathname: build(params), search, hash }} replace state={state} />;
}
