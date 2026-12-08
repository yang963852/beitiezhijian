# Agent 开发约定

## 工作目录与分支

| 环境 | 仓库根目录 | 开发分支 |
| --- | --- | --- |
| Windows（PowerShell） | `C:\Users\zhangyang\Desktop\AI_working\beitiezhijian` | `dev/windows` |
| WSL Ubuntu（Bash） | `~/projects/beitiezhijian` | `dev/wsl` |

两端各用自己的工作副本。WSL 在 Linux 目录内开发。开发分支经维护者审查后合入稳定分支 `main`。另一端需要这些改动时，从 `main` 同步到对应开发分支。

## 任务流程

1. **开工** — 运行 `git rev-parse --show-toplevel` 和 `git status --short --branch`，核对目录、分支与已有改动。分支与任务不符时先报告，由维护者切换或授权切换。
2. **开发** — 在指定工作区内阅读、分析、修改、测试和排障，只处理本次任务。保留已有改动，遇到冲突先向维护者确认。
3. **交付** — 运行相关测试，用 `git diff` 和 `git status --short --branch` 核对变更。报告修改文件、实现内容、测试结果及剩余风险，默认将改动留在工作区供维护者审查。

## 提交说明

- **标题** — 同一行先写中文，再写英文，用 ` | ` 分隔。两种语言都要说明改了什么、改在哪里。
- **正文** — 先写中文，再另起一段写对应的英文。涉及多项改动时，两段按相同顺序分点说明。
- **提交前** — 用 `git diff --cached` 核对中英文描述与暂存内容。

提交示例：

```text
更新 AGENTS.md 的双语提交规范 | Update bilingual commit guidelines in AGENTS.md

规定标题和正文均先写中文、后写英文，并提供完整示例。

Specify Chinese-first titles and bodies with English translations, and provide a full example.
```

## 权限边界

以下操作须经项目维护者明确授权：

- **版本管理** — 执行 `git add`、`git commit`、`git push`、`git pull`、`git merge`、`git rebase`、`git reset`，创建、删除或切换分支，修改 Git 配置。
- **合并与发布** — 创建或合并 Pull Request，部署生产环境。

维护者拥有最终的版本管理、架构决策与发布权限。
