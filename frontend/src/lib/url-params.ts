/**
 * 列表页 URL 参数读写工具（T27）。
 *
 * 各页约定见 docs/ENGINEERING.md。
 * - URL 是列表筛选的唯一权威来源，页面不镜像进 useState；
 * - 读取时清理空值与非法值，保留未知参数（兼容旧分享链接）；
 * - 文本输入逐键 replace，明确选择 / 失焦确认 push；
 * - 换筛选条件时清除 page，回到第一页。
 *
 * 详情路由不使用本工具（T10 §9.3：透传查询串，不清理）。
 */

import { useCallback, useEffect, useMemo } from "react";
import { useLocation, useNavigate, useSearchParams } from "react-router-dom";
import { overseasCountries, type OverseasCountry } from "../config/overseas-places";
import { COMPOSITION_KINDS, type CompositionKind } from "./dates";
import { objectTypesZh, type ObjectType } from "./labels";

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

  return next;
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
}

/**
 * 列表页参数 hook。
 *
 * spec 必须是模块级常量或稳定引用——它决定读取、清理与写回的全部规则。
 */
export function useListParams<T extends object>(spec: ParamSpec<T>): ListParamsController<T> {
  const [searchParams, setSearchParams] = useSearchParams();
  const { hash, state } = useLocation();
  const navigate = useNavigate();

  const values = useMemo(() => readListParams(searchParams, spec), [searchParams, spec]);

  // 清理分享链接时保留作品锚点和阅读状态。setSearchParams 会丢弃 hash。
  useEffect(() => {
    const search = cleanListParams(searchParams, spec).toString();
    if (search !== searchParams.toString()) {
      void navigate({ search, hash }, { replace: true, state });
    }
  }, [searchParams, spec, hash, state, navigate]);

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

  return { values, set };
}

/* ── 作品页参数契约（T10 §3.3） ─────────────────────────────────────── */

export interface WorksParams {
  dynasty?: string;
  category?: "bei" | "tie";
  date_kind?: CompositionKind;
  q?: string;
  person?: string;
  place?: string;
  page?: number;
  limit?: number;
  /** T13 §9.4 兼容参数：旧链接显式要求「朝代 → ID」排序。 */
  sort?: "id";
}

export const WORKS_PARAM_SPEC: ParamSpec<WorksParams> = {
  dynasty: stringCodec,
  category: enumCodec(["bei", "tie"] as const),
  date_kind: enumCodec(COMPOSITION_KINDS),
  q: stringCodec,
  person: stringCodec,
  place: stringCodec,
  page: positiveIntCodec(1, 100_000),
  limit: positiveIntCodec(1, 500),
  sort: enumCodec(["id"] as const),
};

/* ── 编年页参数契约（T10 §3.2 / T15 §5.4） ─────────────────────────── */

export interface ChronologyParams {
  /** 目标年份：只定位，不进入 API；页面换算成内部年份窗口。 */
  year?: number;
  dynasty?: string;
  q?: string;
  page?: number;
}

export const CHRONOLOGY_PARAM_SPEC: ParamSpec<ChronologyParams> = {
  // T10 §6：year 非正整数时删除；公元前作品改用朝代定位。
  year: positiveIntCodec(1, 100_000),
  dynasty: stringCodec,
  q: stringCodec,
  page: positiveIntCodec(1, 100_000),
};

/* ── 笔记页参数契约（T10 §3.5 / T17 §4.1） ─────────────────────────── */

export interface NotesParams {
  q?: string;
  page?: number;
}

export const NOTES_PARAM_SPEC: ParamSpec<NotesParams> = {
  q: stringCodec,
  page: positiveIntCodec(1, 100_000),
};

/* ── 书家页参数契约（T10 §3.4 / T16 §3） ───────────────────────────── */

export interface PersonsParams {
  view?: "stars";
  star?: string;
  q?: string;
  dynasty?: string;
  /** 目录范围：页面默认 calligrapher；显式 scope=all 保留全人物查询。 */
  scope?: "all" | "calligrapher";
  page?: number;
}

export const PERSONS_PARAM_SPEC: ParamSpec<PersonsParams> = {
  view: enumCodec(["stars"] as const),
  star: stringCodec,
  q: stringCodec,
  dynasty: stringCodec,
  scope: enumCodec(["all", "calligrapher"] as const),
  page: positiveIntCodec(1, 100_000),
};

/* ── 访碑页参数契约（T10 §3.1 / T14 §5） ───────────────────────────── */

export type BoundsTuple = readonly [number, number, number, number];

export interface PlacesParams {
  province?: string;
  country?: OverseasCountry;
  object_type?: ObjectType;
  // 识别旧筛选键，打开旧链接时只清理这三个已停用的条件。
  city?: never;
  kind?: never;
  q?: never;
  /** 当前选中地点：仅 UI 状态，不进 API 查询键。 */
  place?: string;
  /** 视野矩形 west,south,east,north：只在“搜索此区域”确认后写入。 */
  bounds?: BoundsTuple;
}

const boundsCodec: ParamCodec<BoundsTuple> = {
  parse: (raw) => {
    if (!raw) return undefined;
    // Number("") 会把缺失值变成合法的零度坐标。
    const parts = raw.split(",").map((part) => (part.trim() ? Number(part) : NaN));
    if (parts.length !== 4 || parts.some((value) => !Number.isFinite(value))) return undefined;
    const [west, south, east, north] = parts as [number, number, number, number];
    if (west < -180 || west > 180 || east < -180 || east > 180) return undefined;
    if (south < -90 || south > 90 || north < -90 || north > 90) return undefined;
    if (west > east || south > north) return undefined;
    return [west, south, east, north] as const;
  },
  serialize: (value) => value.join(","),
};

export const PLACES_PARAM_SPEC: ParamSpec<PlacesParams> = {
  province: stringCodec,
  country: enumCodec(overseasCountries),
  object_type: enumCodec(Object.keys(objectTypesZh) as ObjectType[]),
  city: enumCodec([]),
  kind: enumCodec([]),
  q: enumCodec([]),
  place: stringCodec,
  bounds: boundsCodec,
};

/**
 * 访碑请求参数：排除纯 UI 的 place，把 bounds 拆成 T14 的四个命名参数。
 * 键序固定，供 Query key 与 API URL 共用。
 */
export function placesQueryParams(values: PlacesParams): Record<string, string | number> {
  const out: Record<string, string | number> = {};
  if (values.country) out.province = "overseas";
  else if (values.province) out.province = values.province;
  if (values.bounds) {
    const [west, south, east, north] = values.bounds;
    out.west = west;
    out.south = south;
    out.east = east;
    out.north = north;
  }
  return out;
}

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
