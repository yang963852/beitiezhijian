/**
 * 列表页 URL 参数读写工具（T27）。
 *
 * 契约见 docs/DESIGN-T10-状态归属与URL参数设计.md：
 * - URL 是列表筛选的唯一权威来源，页面不镜像进 useState；
 * - 读取时清理空值与非法值，保留未知参数（兼容旧分享链接）；
 * - 文本输入逐键 replace，明确选择 / 失焦确认 push；
 * - 换筛选条件时清除 page，回到第一页。
 *
 * 详情路由不使用本工具（T10 §9.3：透传查询串，不清理）。
 */

import { useCallback, useEffect, useMemo } from "react";
import { useSearchParams } from "react-router-dom";

/** 单个参数的解析与序列化。serialize 返回 undefined 表示删除该键。 */
export interface ParamCodec<T> {
  parse: (raw: string | null) => T | undefined;
  serialize: (value: T) => string | undefined;
}

export type ParamSpec<T extends object> = {
  [K in keyof T]-?: ParamCodec<NonNullable<T[K]>>;
};

export type ParamValue = string | number | undefined;

export type ParamUpdates<T> = Partial<{ [K in keyof T]: T[K] | undefined }>;

export interface WriteOptions {
  /** 默认 replace（连续输入）；明确选择或确认动作传 "push"。 */
  history?: "push" | "replace";
}

const stringCodec: ParamCodec<string> = {
  parse: (raw) => (raw ? raw : undefined),
  serialize: (value) => (value ? value : undefined),
};

function enumCodec<const T extends string>(allowed: readonly T[]): ParamCodec<T> {
  return {
    parse: (raw) => (raw && (allowed as readonly string[]).includes(raw) ? (raw as T) : undefined),
    serialize: (value) => ((allowed as readonly string[]).includes(value) ? value : undefined),
  };
}

function positiveIntCodec(min: number, max: number): ParamCodec<number> {
  return {
    parse: (raw) => {
      if (!raw || !/^\d+$/.test(raw)) return undefined;
      const value = Number(raw);
      return Number.isSafeInteger(value) && value >= min && value <= max ? value : undefined;
    },
    serialize: (value) =>
      Number.isSafeInteger(value) && value >= min && value <= max ? String(value) : undefined,
  };
}

/** 从查询串读取并校验参数；空值与非法值不进入返回值。 */
export function readListParams<T extends object>(
  searchParams: URLSearchParams,
  spec: ParamSpec<T>
): T {
  const values: Record<string, unknown> = {};
  for (const [key, codec] of Object.entries(spec) as [string, ParamCodec<unknown>][]) {
    const parsed = codec.parse(searchParams.get(key));
    if (parsed !== undefined) values[key] = parsed;
  }
  return values as T;
}

/** 清理 URL 中本页已知参数：删除空值/非法值，统一编码；未知参数原样保留。 */
export function cleanListParams<T extends object>(
  searchParams: URLSearchParams,
  spec: ParamSpec<T>
): URLSearchParams {
  const next = new URLSearchParams();
  const known = new Map(Object.entries(spec));

  // 保持原有参数顺序与控制字符编码；只改本页认识的键。
  for (const [key, raw] of searchParams.entries()) {
    const codec = known.get(key) as ParamCodec<unknown> | undefined;
    if (!codec) {
      next.append(key, raw);
      continue;
    }
    const parsed = codec.parse(raw);
    const serialized = parsed === undefined ? undefined : codec.serialize(parsed);
    if (serialized !== undefined) next.append(key, serialized);
  }

  // 已知键若在 URL 中完全缺失，无需处理；未知键已保留。
  return next;
}

/** 判断清理是否改变了查询串（用于避免无意义的历史写入）。 */
export function isListParamsClean<T extends object>(
  searchParams: URLSearchParams,
  spec: ParamSpec<T>
): boolean {
  return cleanListParams(searchParams, spec).toString() === searchParams.toString();
}

/** 将类型化值压缩为 API/查询键参数对象，保持 spec 的键顺序并剔除空值。 */
export function compactParams<T extends object>(values: T): Record<string, string | number> {
  const out: Record<string, string | number> = {};
  for (const [key, value] of Object.entries(values)) {
    if (value !== undefined) out[key] = value as string | number;
  }
  return out;
}

export interface ListParamsController<T extends object> {
  values: T;
  /** 写入若干参数；未提供的键不变。默认 replace。 */
  set: (updates: ParamUpdates<T>, options?: WriteOptions) => void;
  /** 把当前查询串压入历史（文本失焦/回车确认终态）。 */
  pushCurrent: () => void;
}

/**
 * 列表页参数 hook。
 *
 * spec 必须是模块级常量或稳定引用——它决定读取、清理与写回的全部规则。
 */
export function useListParams<T extends object>(spec: ParamSpec<T>): ListParamsController<T> {
  const [searchParams, setSearchParams] = useSearchParams();

  const values = useMemo(() => readListParams(searchParams, spec), [searchParams, spec]);

  // 读取侧清理：非法/空值静默移除，用 replace 避免污染历史。
  useEffect(() => {
    if (!isListParamsClean(searchParams, spec)) {
      setSearchParams(cleanListParams(searchParams, spec), { replace: true });
    }
  }, [searchParams, setSearchParams, spec]);

  const set = useCallback(
    (updates: ParamUpdates<T>, options?: WriteOptions) => {
      setSearchParams(
        (prev) => {
          const next = new URLSearchParams(prev);
          const keys = Object.keys(updates) as (keyof T & string)[];

          for (const key of keys) {
            const codec = spec[key] as ParamCodec<unknown> | undefined;
            if (!codec) continue;
            const value = updates[key];
            const serialized =
              value === undefined ? undefined : codec.serialize(value as NonNullable<unknown>);
            if (serialized === undefined) next.delete(key);
            else next.set(key, serialized);
          }

          // 任一筛选变化回到第一页（翻页本身不触发删除）。
          const changesFilter = keys.some((key) => key !== "page" && key !== "limit");
          if (changesFilter && !("page" in updates)) next.delete("page");

          return next;
        },
        { replace: options?.history !== "push" }
      );
    },
    [setSearchParams, spec]
  );

  const pushCurrent = useCallback(() => {
    setSearchParams((prev) => new URLSearchParams(prev), { replace: false });
  }, [setSearchParams]);

  return { values, set, pushCurrent };
}

/* ── 作品页参数契约（T10 §3.3） ─────────────────────────────────────── */

export interface WorksParams {
  dynasty?: string;
  category?: "bei" | "tie";
  q?: string;
  person?: string;
  place?: string;
  page?: number;
  limit?: number;
}

export const WORKS_PARAM_SPEC: ParamSpec<WorksParams> = {
  dynasty: stringCodec,
  category: enumCodec(["bei", "tie"] as const),
  q: stringCodec,
  person: stringCodec,
  place: stringCodec,
  page: positiveIntCodec(1, 100_000),
  limit: positiveIntCodec(1, 500),
};

/* ── 同名词的类型化隔离（T10 §9.4） ────────────────────────────────── */

/** 访碑页专用：当前选中/聚焦的地点，仅 UI 状态，不进查询键。 */
export function useSelectedPlace(): string | null {
  const [searchParams] = useSearchParams();
  return searchParams.get("place") || null;
}

/** 作品页专用：地点筛选，进查询键。 */
export function usePlaceFilter(): { place?: string } {
  const place = useSelectedPlace();
  return place ? { place } : {};
}
