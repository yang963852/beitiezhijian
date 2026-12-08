# Agent 开发约定

## 工作目录与分支

| 环境 | 仓库根目录 | 开发分支 |
| --- | --- | --- |
| Windows（PowerShell） | `C:\Users\zhangyang\Desktop\AI_working\beitiezhijian` | `dev/windows` |
| WSL Ubuntu（Bash） | `~/projects/beitiezhijian` | `dev/wsl` |

两端各用自己的工作副本。WSL 在 Linux 目录内开发。日常工作停留在各自的开发分支。

## 任务流程

1. **开工** — 运行 `git rev-parse --show-toplevel` 和 `git status --short --branch`，核对目录、分支与已有改动。分支与任务不符时先报告，由维护者切换或授权切换。
2. **开发** — 在指定工作区内阅读、分析、修改、测试和排障，只处理本次任务。保留已有改动，遇到冲突先向维护者确认。
3. **交付** — 运行相关测试，用 `git diff` 和 `git status --short --branch` 核对变更。报告修改文件、实现内容、测试结果及剩余风险，默认将改动留在工作区供维护者审查。

## 开发结束时

维护者说“这次开发结束，做好 commit、做好 push”或表达相同意思，即授权 Agent 完成本次任务的暂存、提交和推送，无需逐条确认。

1. 确认当前分支与环境对应，运行相关测试并审查差异。只暂存本次任务的文件或改动片段，保留其他人的工作和已有暂存内容。
2. 核对本次提交范围，按下方格式写中英双语提交说明。将提交推送到 `origin` 的同名开发分支，首次推送时建立跟踪关系。
3. 核对远端提交号，向维护者报告分支、提交号、改动和测试结果。若检查失败、推送被拒或改动归属不清，说明具体原因，保留现场。

## 合入稳定分支

开发成果准备进入 `main` 时，由维护者在 GitHub 审查开发分支到 `main` 的 Pull Request，选择 **Create a merge commit**，保留长期开发分支。另一环境需要该成果时，在工作区干净的对应开发分支上获取并合入最新 `origin/main`。Agent 代办 PR、合并或同步需另获授权。

**避免两端重复实现同一功能**

1. 准备或审查 PR 时，Agent 主动查看另一开发分支的相关改动、待合并 PR 和 `main` 中近期合入的改动，按用户操作和预期结果判断是否重叠。即使改在不同文件、Git 显示可以自动合并，也要核对。
2. 两个 PR 涉及同一功能时，向维护者说明重叠之处，由维护者选定先合入哪一个。第一个合入后，由维护者或已获授权的 Agent 将最新 `origin/main` 同步到另一个开发分支，只保留仍需要的改动。若功能已全部覆盖，建议结束重复 PR。
3. 第二个 PR 合入前，在同步后的分支上实际验证重叠的用户操作，例如点击一次地图标记只打开一个详情窗口，并在审查说明中写明验证结果。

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
