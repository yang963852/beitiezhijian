# 内容 Markdown 渲染规则

本文说明详情页长正文的 Markdown 渲染边界。接口定义与测试代码是权威来源，
本文仅供维护参考。

## 1. 适用范围

以下字段按 Markdown 渲染：

- 作品：`works.background_zh` / `works.background_en`、`works.guide_zh` / `works.guide_en`
- 人物：`people.zh` / `people.en`

编辑按语、待考条目、笔记列表项等仍按纯文本文本渲染，不在本规则内。

实现位置：

- `frontend/src/components/MarkdownContent.tsx`：共享安全渲染内核
- `frontend/src/components/MarkdownProse.tsx`：长正文渲染
- `frontend/src/components/MarkdownNote.tsx`：笔记渲染（行为保持不变）
- `frontend/src/lib/markdown-links.ts`：相对链接映射 remark 插件
- `frontend/src/lib/markdown-headings.ts`：标题层级映射 remark 插件
- `frontend/src/lib/markdown-breaks.ts`：精确 `<br>` 换行例外 remark 插件

## 2. 安全边界

- 不启用 `rehype-raw`，`skipHtml` 丢弃原始 HTML；脚本、iframe、form、svg 不进入 DOM。
- 唯一例外：整个 HTML 节点恰好是 `<br>`、`<br/>` 或 `<br />`（允许标签内空白，
  不区分大小写）时，由 remark 插件转换为真正的换行。该标签不携带任何属性，
  其他任何原始 HTML（包括带属性的 `<br ...>`）仍被丢弃。引诗等需要保留换行的
  场景只能使用这三种写法。
- 链接仅允许 `http`/`https`、根相对路径（`/...`）与页内 `#fragment`；
  `javascript:`、`data:`、`file:`、协议相对地址（`//host`）等一律拒绝。
- 外链统一加 `target="_blank"` 与 `rel="noopener noreferrer"`，并显示 `↗` 标记。
- 渲染异常回退为转义纯文本，不白屏。
- 长正文禁止渲染图片，`![alt](...)` 只显示 alt 文字，以配合媒体审批策略；
  笔记页保留原有图片能力（https 或同源根相对地址，lazy/async）。
- 排版统一复用 `.note-markdown`：`max-width: 72ch`、`line-height: 1.8`、
  `overflow-wrap: anywhere`，长 URL 和链接文字不会撑破窄屏。
  次要语言的小传额外使用 `.markdown-prose--muted` 降低颜色层级。

## 3. 链接映射

长正文中的相对 `.md` 链接由 remark 插件在 mdast 层改写，不对原始字符串做正则替换；
代码块与行内代码是 Literal，永远不会被改写。link 节点与引用式链接的 definition
节点都会改写。映射时丢弃 hash 与 query，ID 使用 `encodeURIComponent` 编码。

| 内容写法                        | 前端路由                       |
| ------------------------------- | ------------------------------ |
| `../works/<id>.md[#anchor]`     | `/works/<id>`                  |
| `../objects/<id>.md[#anchor]`   | `/objects/<id>`                |
| `../people/<id>.md[#anchor]`    | `/persons/<id>`                |
| `../places/<id>.md[#anchor]`    | `/places/<id>`                 |
| `../notes/<id>.md[#anchor]`     | `/notes/<id>`                  |
| `../catalogue/<id>.md[#anchor]` | `/works/<id>`                  |
| `../sources/<id>.md[#anchor]`   | 无前端页面：去掉链接，保留文字 |
| 人物小传中的裸 `<id>.md`        | `/persons/<id>`（仅人物小传）  |
| `https://...` / `http://...`    | 原样保留，交安全层判定         |
| `#fragment`、`/root/path`       | 原样保留                       |
| 其他相对 `.md` 链接             | 去掉链接，保留文字             |

引用式链接（`[文字][id]` + `[id]: ../works/<id>.md`）同样支持：definition 节点
的 URL 按同一张表改写。`../sources/...` 与未知命名空间的引用式目标保留原 URL，
由 `safeMarkdownUrl` 安全层把链接退化为纯文字，只显示链接文字。

`../sources/...` 与未知命名空间的链接不应在正文中制造死链；如需引用文献，
请使用外链或直接写出文献名。

## 4. 标题层级

长正文只应使用 `###` 与 `####`。所在 `<Section>` 标题是 `h2`，因此渲染时按文档
计算层级映射：

- 文档中出现的最小标题层级 → `h3`
- 下一个不同层级 → `h4`，依此类推
- 最深不超过 `h6`

按“不同层级”而非固定偏移映射，例如正文只有 `###` 与 `#####` 时输出 `h3` 与 `h4`，
不会留下跳级。每个 Markdown 文档独立计算；同一页面的中英文小传互不影响。

笔记页保持原有固定降一级映射（`h1 → h2`，`h2 → h3` …），避免与页面 `h1` 并列。
