/**
 * 类型化 HTTP 客户端：封装所有与 FastAPI 后端的通信。
 *
 * 所有类型别名来自 OpenAPI 生成的 schema.ts，确保前端类型不会与后端契约漂移。
 * 后端 API 变更后，运行 `npm run gen:api` 重新生成类型。
 *
 * 失败时抛出 ApiError，携带 HTTP 状态码和后端返回的 detail 消息，
 * 各页面直接渲染该消息。
 */

import { uiMessage } from "../i18n/messages";
import type { components } from "./schema";

// 从 OpenAPI 规范中提取的 schemas 部分，所有响应模型都在这里
type Schema = components["schemas"];

// 以下类型别名全部来自 OpenAPI 生成的 schema，保证前端类型与后端契约一致
export type Dynasty = Schema["Dynasty"]; // 朝代
export type Source = Schema["Source"]; // 文献来源
export type Attribution = Schema["Attribution"]; // 署名归属
export type Claim = Schema["Claim"]; // 考证主张
export type ProvenanceEvent = Schema["ProvenanceEvent"]; // 流传事件
export type Media = Schema["Media"]; // 图像媒体
export type PlaceSummary = Schema["PlaceSummary"]; // 地点摘要
export type RegionOptions = Schema["RegionOptions"]; // 省市选项
export type WorkSummary = Schema["WorkSummary"]; // 作品摘要
export type WorkDetail = Schema["WorkDetail"]; // 作品详情
export type ChronologyBlock = Schema["ChronologyBlock"]; // 派生年代投影（T15 §4）
export type WorkPage = Schema["WorkPage"]; // 作品分页信封（带 page 参数时）
export type ObjectSummary = Schema["ObjectSummary"]; // 实物摘要
export type ObjectDetail = Schema["ObjectDetail"]; // 实物详情
export type PlaceDetail = Schema["PlaceDetail"]; // 地点详情
export type WorkPreview = Schema["WorkPreview"]; // 人物卡片作品预览
export type LifeDateEstimate = Schema["LifeDateEstimate"]; // 单侧生卒年估计
export type PersonLifeDates = Schema["PersonLifeDates"]; // 人物生卒信息
export type PersonSummary = Schema["PersonSummary"]; // 人物摘要
export type PersonRelation = Schema["PersonRelation"];
export type PersonPage = Schema["PersonPage"]; // 人物分页信封（带 page 参数时）
export type PersonDetail = Schema["PersonDetail"]; // 人物详情
export type PersonWorkLink = Schema["PersonWorkLink"]; // 人物—作品关联
export type PersonObjectLink = Schema["PersonObjectLink"]; // 人物—实物关联
export type AttributionRef = Schema["AttributionRef"]; // 人物详情中的署名引用
export type NoteSummary = Schema["NoteSummary"]; // 公开笔记摘要
export type NotePage = Schema["NotePage"]; // 公开笔记分页信封
export type NoteDetail = Schema["NoteDetail"]; // 公开笔记详情（Markdown 源文本）

/** API 错误类：携带 HTTP 状态码和后端返回的 detail 消息 */
export class ApiError extends Error {
  readonly status: number;

  constructor(status: number, message: string) {
    super(message);
    this.name = "ApiError";
    this.status = status;
  }

  /** 页面统一用 String(error) 展示；避免把 "ApiError:" 类名暴露给用户。 */
  toString(): string {
    return this.message;
  }
}

/** 发起 GET 请求并返回 JSON，失败时抛出 ApiError */
async function fetchJson<T>(path: string): Promise<T> {
  let res: Response;
  try {
    res = await fetch(path, { headers: { Accept: "application/json" } });
  } catch {
    // 网络中断/跨域失败等：不把 TypeError 原文暴露到界面。
    throw new ApiError(0, uiMessage("networkError"));
  }
  if (!res.ok) {
    let message = `${res.status} ${res.statusText}`;
    try {
      const body = (await res.json()) as { detail?: unknown };
      // FastAPI 返回的 detail 可能是字符串（自定义错误）或数组（参数校验错误）
      if (typeof body.detail === "string") message = body.detail;
      else if (Array.isArray(body.detail)) message = uiMessage("validationError");
    } catch {
      /* 非 JSON 错误响应：保留状态行 */
    }
    throw new ApiError(res.status, message);
  }
  try {
    return (await res.json()) as T;
  } catch (error) {
    // 代理也可能以 200 返回 HTML，不把解析器截取的响应正文显示到页面。
    if (error instanceof SyntaxError) throw new ApiError(res.status, uiMessage("invalidResponse"));
    throw new ApiError(0, uiMessage("networkError"));
  }
}

/** 将参数对象拼接为查询字符串，返回完整 URL */
function withQuery(path: string, params: Record<string, string | number>): string {
  const qs = new URLSearchParams(Object.entries(params).map(([k, v]) => [k, String(v)])).toString();
  return qs ? `${path}?${qs}` : path;
}

/** API 方法集合：每个方法对应一个后端端点 */
export const api = {
  dynasties: () => fetchJson<Dynasty[]>("/api/dynasties"), // GET /api/dynasties
  works: (params: Record<string, string | number> = {}) =>
    // GET /api/works?dynasty=&category=&person=&place=&q=&page=&limit=
    // 不传 page 时后端返回裸数组；传 page 时返回 {items,total,page,limit}。
    fetchJson<WorkSummary[] | WorkPage>(withQuery("/api/works", params)),
  work: (id: string) => fetchJson<WorkDetail>(`/api/works/${id}`), // GET /api/works/{id}
  objects: (params: Record<string, string | number> = {}) =>
    // GET /api/objects?work_id=&type=&place_id=&survival=&q=
    fetchJson<ObjectSummary[]>(withQuery("/api/objects", params)),
  object: (id: string) => fetchJson<ObjectDetail>(`/api/objects/${id}`), // GET /api/objects/{id}
  regions: () => fetchJson<RegionOptions>("/api/regions"), // GET /api/regions
  places: (params: Record<string, string | number> = {}) =>
    // GET /api/places?province=&city=&kind=&q=&west=&south=&east=&north=
    fetchJson<PlaceSummary[]>(withQuery("/api/places", params)),
  place: (id: string) => fetchJson<PlaceDetail>(`/api/places/${id}`), // GET /api/places/{id}
  personRelations: () => fetchJson<PersonRelation[]>("/api/person-relations"),
  people: (params: Record<string, string | number> = {}) =>
    // GET /api/people?q=&dynasty=&scope=&page=&limit=
    // 不传 page 时后端返回裸数组；传 page 时返回 {items,total,page,limit}。
    fetchJson<PersonSummary[] | PersonPage>(withQuery("/api/people", params)),
  person: (id: string) => fetchJson<PersonDetail>(`/api/people/${id}`), // GET /api/people/{id}
  notes: (params: Record<string, string | number> = {}) =>
    // GET /api/notes?q=&page=&limit=：始终返回分页信封
    fetchJson<NotePage>(withQuery("/api/notes", params)),
  note: (id: string) => fetchJson<NoteDetail>(`/api/notes/${id}`), // GET /api/notes/{id}
  stats: () => fetchJson<Schema["Stats"]>("/api/stats"), // GET /api/stats
};
