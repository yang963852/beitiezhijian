/**
 * 从书家或检索结果进入作品、实物时的来路。
 *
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
  worksList?: string;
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

/** 只允许回到本站作品列表，保留原始查询串和锚点，不把任意地址交给 Link。 */
export function readOriginState(state: unknown): OriginState | undefined {
  const origin = readPersonOrigin(state);
  if (origin) return { origin };
  if (!state || typeof state !== "object" || !("worksList" in state)) return;
  const { worksList } = state;
  if (typeof worksList === "string" && /^\/works(?:[?#]|$)/.test(worksList)) {
    return { worksList };
  }
}
