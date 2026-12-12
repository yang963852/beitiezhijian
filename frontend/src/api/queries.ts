/**
 * 服务端状态 hooks：所有数据读取都经过 TanStack Query，
 * 加载/错误/空态/重新获取处理在这里统一编写，而非在每个页面重复。
 * Query key 包含筛选参数，使缓存标识明确，避免跨筛选的过期结果。
 */

import {
  keepPreviousData,
  useInfiniteQuery,
  useQuery,
  type QueryClient,
  type UseQueryResult,
} from "@tanstack/react-query";
import {
  api,
  type NoteDetail,
  type NotePage,
  type PersonPage,
  type PersonSummary,
  type WorkPage,
  type WorkSummary,
} from "./client";

export type { UseQueryResult };

/** useWorks 的规范化结果：裸数组与分页信封在这里统一为同一形态。 */
export interface WorkListResult {
  items: WorkSummary[];
  total: number;
  page: number;
  limit: number;
  /** true 表示后端返回了分页信封（请求带 page）；total 为筛选全集。 */
  paged: boolean;
}

/**
 * 作品列表的唯一响应解析点（T13 §4.1 / §9.1）。
 *
 * 不传 page 的旧调用形态返回裸数组，此时 total 只能是本页长度；
 * 传 page 时返回信封，total 为满足条件的去重作品总数。
 */
function normalizeWorkList(
  data: WorkSummary[] | WorkPage,
  params: Record<string, string | number>
): WorkListResult {
  if (Array.isArray(data)) {
    const limit = typeof params.limit === "number" ? params.limit : data.length;
    return { items: data, total: data.length, page: 1, limit, paged: false };
  }
  return { ...data, paged: true };
}

/** usePeople 的规范化结果：裸数组与分页信封在这里统一为同一形态（T16 §3.2）。 */
export interface PersonListResult {
  items: PersonSummary[];
  total: number;
  page: number;
  limit: number;
  /** true 表示后端返回了分页信封（请求带 page）；total 为筛选全集。 */
  paged: boolean;
}

/**
 * 人物列表的唯一响应解析点。
 *
 * 不传 page 的旧调用形态返回裸数组，此时 total 只能是本页长度；
 * 传 page 时返回信封，total 为满足条件的去重人物总数。
 */
function normalizePersonList(
  data: PersonSummary[] | PersonPage,
  params: Record<string, string | number>
): PersonListResult {
  if (Array.isArray(data)) {
    const limit = typeof params.limit === "number" ? params.limit : data.length;
    return { items: data, total: data.length, page: 1, limit, paged: false };
  }
  return { ...data, paged: true };
}

/** Query key 工厂：每个 key 对应一个后端端点，含参数时附加参数对象 */
export const queryKeys = {
  dynasties: ["dynasties"] as const, // 朝代表（无参数）
  works: (params: Record<string, string | number>) => ["works", params] as const, // 作品列表（含筛选参数）
  work: (id: string) => ["work", id] as const, // 作品详情
  objects: (params: Record<string, string | number>) => ["objects", params] as const, // 实物列表（含筛选参数）
  object: (id: string) => ["object", id] as const, // 实物详情
  regions: ["regions"] as const, // 省市选项（无参数）
  places: (params: Record<string, string | number>) => ["places", params] as const, // 地点列表（含筛选参数）
  place: (id: string) => ["place", id] as const, // 地点详情
  people: (params: Record<string, string | number>) => ["people", params] as const, // 人物列表（含搜索参数）
  person: (id: string) => ["person", id] as const, // 人物详情
  notes: (params: Record<string, string | number>) => ["notes", params] as const, // 公开笔记列表
  note: (id: string) => ["note", id] as const, // 公开笔记详情
};

/**
 * 预取作品窗口（T19 §6 / T56）：只写 Query 缓存，不产生 UI 状态。
 * 参数必须与 useWorks 完全一致，命中同一 query key 时由缓存复用。
 */
export function prefetchWorks(
  queryClient: QueryClient,
  params: Record<string, string | number>
): Promise<void> {
  return queryClient.prefetchQuery({
    queryKey: queryKeys.works(params),
    queryFn: async () => normalizeWorkList(await api.works(params), params),
  });
}

/** 朝代表 hook */
export function useDynasties(): UseQueryResult<Awaited<ReturnType<typeof api.dynasties>>> {
  return useQuery({ queryKey: queryKeys.dynasties, queryFn: api.dynasties });
}

/** 编年沿用服务端稳定顺序，批次只用于传输，不进入阅读链接。 */
export function useChronologyWorks(filters: Record<string, string | number>, retain: boolean) {
  return useInfiniteQuery({
    queryKey: ["chronology", filters],
    initialPageParam: 1,
    queryFn: async ({ pageParam }) => {
      const params = { ...filters, page: pageParam, limit: 500 };
      return normalizeWorkList(await api.works(params), params);
    },
    getNextPageParam: (last) =>
      last.paged && last.items.length && last.page * last.limit < last.total
        ? last.page + 1
        : undefined,
    placeholderData: retain ? keepPreviousData : undefined,
  });
}

/**
 * 作品列表 hook：params 包含 dynasty / category / person / place / q /
 * date_kind / year_start / year_end / page / limit。
 * options.enabled=false 时不发请求（三维窗口未确定时使用）。
 * options.keepPreviousData 让换筛选参数时保留上一批结果，
 * 使依赖该结果的派生状态（如圆柱片段）在请求途中不消失。
 */
export function useWorks(
  params: Record<string, string | number> = {},
  options: { enabled?: boolean; keepPreviousData?: boolean } = {}
): UseQueryResult<WorkListResult> {
  return useQuery({
    queryKey: queryKeys.works(params),
    queryFn: async () => normalizeWorkList(await api.works(params), params),
    enabled: options.enabled ?? true,
    placeholderData: options.keepPreviousData ? keepPreviousData : undefined,
  });
}

/** 作品详情 hook：id 为 undefined 时不发起请求（enabled: false） */
export function useWork(
  id: string | undefined
): UseQueryResult<Awaited<ReturnType<typeof api.work>>> {
  return useQuery({
    queryKey: queryKeys.work(id ?? ""),
    queryFn: () => api.work(id ?? ""),
    enabled: Boolean(id), // 仅当 id 存在时才发起请求
  });
}

/**
 * 实物列表 hook：params 包含 work_id / object_type / place_id / survival / q 等。
 * options.enabled=false 时不发请求（作品详情页在没有 workId 时必须禁用）。
 */
export function useObjects(
  params: Record<string, string | number> = {},
  options: { enabled?: boolean } = {}
): UseQueryResult<Awaited<ReturnType<typeof api.objects>>> {
  return useQuery({
    queryKey: queryKeys.objects(params),
    queryFn: () => api.objects(params),
    enabled: options.enabled ?? true,
  });
}

/** 实物详情 hook */
export function useObject(
  id: string | undefined
): UseQueryResult<Awaited<ReturnType<typeof api.object>>> {
  return useQuery({
    queryKey: queryKeys.object(id ?? ""),
    queryFn: () => api.object(id ?? ""),
    enabled: Boolean(id),
  });
}

/** 省市选项 hook（T32）：一次返回 provinces 与按省分组的 cities */
export function useRegions(): UseQueryResult<Awaited<ReturnType<typeof api.regions>>> {
  return useQuery({ queryKey: queryKeys.regions, queryFn: api.regions });
}

/** 地点列表 hook：params 包含 province / city / kind / q / bounds 等 */
export function usePlaces(
  params: Record<string, string | number> = {}
): UseQueryResult<Awaited<ReturnType<typeof api.places>>> {
  return useQuery({ queryKey: queryKeys.places(params), queryFn: () => api.places(params) });
}

/** 地点详情 hook */
export function usePlace(
  id: string | undefined
): UseQueryResult<Awaited<ReturnType<typeof api.place>>> {
  return useQuery({
    queryKey: queryKeys.place(id ?? ""),
    queryFn: () => api.place(id ?? ""),
    enabled: Boolean(id),
  });
}

/**
 * 人物列表 hook：params 包含 q / dynasty / scope / page / limit。
 * 与 useWorks 一致，在这里统一裸数组与分页信封两种形态。
 */
export function usePeople(
  params: Record<string, string | number> = {}
): UseQueryResult<PersonListResult> {
  return useQuery({
    queryKey: queryKeys.people(params),
    queryFn: async () => normalizePersonList(await api.people(params), params),
  });
}

/** 人物详情 hook */
export function usePerson(
  id: string | undefined
): UseQueryResult<Awaited<ReturnType<typeof api.person>>> {
  return useQuery({
    queryKey: queryKeys.person(id ?? ""),
    queryFn: () => api.person(id ?? ""),
    enabled: Boolean(id),
  });
}

/** 公开笔记列表 hook：params 包含 q / page / limit；响应始终是分页信封。 */
export function useNotes(params: Record<string, string | number> = {}): UseQueryResult<NotePage> {
  return useQuery({
    queryKey: queryKeys.notes(params),
    queryFn: () => api.notes(params),
  });
}

/** 公开笔记详情 hook；未公开与不存在统一由后端返回 404。 */
export function useNote(id: string | undefined): UseQueryResult<NoteDetail> {
  return useQuery({
    queryKey: queryKeys.note(id ?? ""),
    queryFn: () => api.note(id ?? ""),
    enabled: Boolean(id),
  });
}
