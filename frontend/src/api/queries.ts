/**
 * 服务端状态 hooks：所有数据读取都经过 TanStack Query，
 * 加载/错误/空态/重新获取处理在这里统一编写，而非在每个页面重复。
 * Query key 包含筛选参数，使缓存标识明确，避免跨筛选的过期结果。
 */

import { useQuery, type UseQueryResult } from "@tanstack/react-query";
import { api } from "./client";

export type { UseQueryResult };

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
};

/** 朝代表 hook */
export function useDynasties(): UseQueryResult<Awaited<ReturnType<typeof api.dynasties>>> {
  return useQuery({ queryKey: queryKeys.dynasties, queryFn: api.dynasties });
}

/** 作品列表 hook：params 包含 dynasty / category / q 等筛选参数 */
export function useWorks(
  params: Record<string, string | number> = {}
): UseQueryResult<Awaited<ReturnType<typeof api.works>>> {
  return useQuery({ queryKey: queryKeys.works(params), queryFn: () => api.works(params) });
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

/** 实物列表 hook：params 包含 work_id / object_type / place_id / survival / q 等 */
export function useObjects(
  params: Record<string, string | number> = {}
): UseQueryResult<Awaited<ReturnType<typeof api.objects>>> {
  return useQuery({
    queryKey: queryKeys.objects(params),
    queryFn: () => api.objects(params),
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

/** 人物列表 hook：params 可包含 q（关键词搜索） */
export function usePeople(
  params: Record<string, string | number> = {}
): UseQueryResult<Awaited<ReturnType<typeof api.people>>> {
  return useQuery({ queryKey: queryKeys.people(params), queryFn: () => api.people(params) });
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
