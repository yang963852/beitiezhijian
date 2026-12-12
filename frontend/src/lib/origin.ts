/**
 * 来路（§02 从人读到帖）。
 *
 * 读者从书家页进入作品或实物时，标题上方只留一行回到书家的入口。
 * 来路经路由 state 传递，不写 URL：分享链接与外部直达链接没有 state，
 * 因此不给它们编造来路，页面末尾的真实上级目录仍然可用。
 */

export interface PersonOrigin {
  personId: string;
  /** 人物名只供读屏补充；可见文案保持「回到书家 · 朝代」一行。 */
  name: string;
  /** 已按界面语言取好的朝代名；未知时为 null。 */
  dynasty: string | null;
}

export interface OriginState {
  origin?: PersonOrigin;
}

/** 只接受本应用写入的形状；任意或残缺的 state 不产生来路。 */
export function readPersonOrigin(state: unknown): PersonOrigin | null {
  if (!state || typeof state !== "object") return null;
  const origin = (state as Record<string, unknown>).origin;
  if (!origin || typeof origin !== "object") return null;
  const { personId, name, dynasty } = origin as Record<string, unknown>;
  if (typeof personId !== "string" || !personId) return null;
  if (typeof name !== "string" || !name) return null;
  return { personId, name, dynasty: typeof dynasty === "string" && dynasty ? dynasty : null };
}
