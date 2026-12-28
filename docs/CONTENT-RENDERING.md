# 写作品正文、人物小传和笔记

作品的背景与导读、人物小传和笔记正文支持 Markdown。列表摘要、按语和待考条目用纯文本。中文和英文分别编辑，保留原文、异说和引文，缺译时留空。

中文页只显示中文，英文页只显示英文：英文正文缺译时显示缺译提示，不回退中文原文；作品、实物、人物、地点与笔记的英文名缺失时，用 ID 的拼音 slug 替代（如 `cao-quan-bei` → Cao Quan Bei）。书体、朝代修饰、事件类型、省市、卷页与书名等单语字段在英文页查字典或按拼音转写。

## 长正文

标题建议从 `###` 开始。每篇正文按出现的标题层级依次映射到 h3–h6。分行引诗可以用 `<br>`、`<br/>` 或 `<br />`，标签不能带属性。图片只显示替代文字。

例如 `[曹全碑](../works/cao-quan-bei.md)` 会指向 `/works/cao-quan-bei`。行内链接和引用式链接都支持，代码块和行内代码保持原样。映射时移除文件链接的查询串和锚点。

| 原始目标 | 页面 |
| --- | --- |
| `../works/<id>.md` 或 `../catalogue/<id>.md` | `/works/<id>` |
| `../people/<id>.md`，或人物小传中的 `<id>.md` | `/persons/<id>` |
| `../objects/<id>.md`、`../places/<id>.md`、`../notes/<id>.md` | 对应的 `/objects/`、`/places/`、`/notes/` 详情 |
| `../sources/<id>.md` 或没有对应页面的相对文件 | 保留文字。要提供可点击的文献出处，请使用外链。 |

## 笔记与图像

- 笔记需同时满足 `visibility=public`、`state=reviewed` 和发布日期不晚于数据库当天。缺少日期的笔记不公开。
- 笔记标题降一级。正文有两个及以上独立标题时，阅读页自动生成目录。用 `#` 分组、`##` 列条目，标题可链接到作品。目录跳到本页对应段落，正文标题保留原链接。引用和代码块内的标题不进目录。
- 站内链接直接用 `/works/…` 等根路径，英文正文用 `/en/works/…`。图片须有授权，地址使用 HTTPS 或同源根路径，并填写替代文字。
- [实物图像](../frontend/src/components/MediaFigure.tsx)另有逐图审核。只有 ID 在[批准名单](../frontend/src/config/media.ts)、`rights_evidence` 非空且地址合规时才会加载。证据字段本身无法替代授权。

## 渲染与检查

[共享渲染器](../frontend/src/components/MarkdownContent.tsx)过滤原始 HTML，仅将独立的无属性换行标签转为换行。链接允许 HTTP、HTTPS、站内根路径和页内锚点，协议相对地址不生效。渲染失败时回退到纯文本。

调整规则后检查[链接映射](../frontend/tests/markdown-links.test.ts)、[正文排版](../frontend/tests/markdown-prose.test.tsx)和[换行](../frontend/tests/markdown-breaks.test.tsx)，并在窄屏查看长网址与双语正文。
