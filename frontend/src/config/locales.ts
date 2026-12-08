/**
 * 语言配置数据：支持的语言与展示标签。
 *
 * 数据与界面分离：Shell 不硬编码 ["zh", "en"]，而是从此配置渲染。
 * 新增语言只需在此添加条目并补充对应文案文件。
 */

export interface LocaleOption {
  /** 语言标识，与 Locale 类型一致 */
  value: "zh" | "en";
  /** 按钮上显示的短标签 */
  label: string;
  /** 完整名称（用于 title 属性，可选） */
  fullName?: string;
}

export const LOCALE_OPTIONS: readonly LocaleOption[] = [
  { value: "zh", label: "中文", fullName: "简体中文" },
  { value: "en", label: "EN", fullName: "English" },
] as const;
