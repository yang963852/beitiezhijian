/**
 * 地图提供者配置。
 *
 * 重要：浏览器端地图密钥是公开的。无论 .env 如何配置，密钥都会被打包进
 * 构建产物中，因此必须在服务商侧限制域名、配额与条款。
 * 它不是保密凭据，不应被视为机密。需保密的密钥需要服务端代理（本项目不含）。
 */

// 从 Vite 环境变量读取天地图密钥（构建时注入）
const rawKey = import.meta.env.VITE_TIANDITU_KEY;

/** 去除首尾空格的公开浏览器密钥，无密钥时为空字符串 */
export const tiandituKey: string = typeof rawKey === "string" ? rawKey.trim() : "";

/** 地图是否已配置密钥（未配置时地图降级为纯列表浏览） */
export const mapIsConfigured = tiandituKey.length > 0;

/** 天地图 JavaScript API 4.0 官方入口地址 */
export const TIANDITU_API_ORIGIN = "https://api.tianditu.gov.cn";
// 拼接密钥后的脚本加载地址
export const TIANDITU_SCRIPT_URL = `${TIANDITU_API_ORIGIN}/api?v=4.0&tk=${encodeURIComponent(tiandituKey)}`;

/** SDK 加载超时时间（15 秒），超时后降级为列表浏览 */
export const LOAD_TIMEOUT_MS = 15_000;

/** 无标记时的默认视野：中国全国范围，非具体地点 */
export const DEFAULT_VIEW = { longitude: 104.2, latitude: 35.9, zoom: 4 };
