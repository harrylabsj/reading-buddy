# 读书搭子

读书搭子在用户电脑上保存阅读记录，不依赖托管业务服务器。**专家内置微信读书直连，授权后优先使用本人的阅读快照，按需刷新，也可离线共读。** 不要把 API Key 发给模型，也不要把个人工作台、笔记或备份打进分发包。

## 交付形态与本地版本

| 形态 | 本地版本 | 能力与入口 |
| --- | --- | --- |
| Node 核心 | 1.1.0 | `package.json`；本地 HTTP 开发预览、MCP 服务和内嵌应用 |
| 双模式专家（含内置 Skill） | 2.5.1 | `experts/reading-buddy-expert/`；摘录共读、私人教练、实践、书评、本地年度认知年鉴和讨论回顾，按需直连微信读书 |
| 独立 Skill | 0.9.2 | `skills/reading-buddy/`；本地 CLI、按需同步、阅读工作台与公开想法对读 |
| 新构建连接器 | 0.3.0 | `npm run package:connector` → `dist/connector/`；stdio、凭证表单、交互看板和任务工具 |
| 历史连接器 | 0.2.0 | `workbuddy/`；仓库保留的预构建包，不随源码自动更新 |
| 独立年度认知年鉴 | 未单独标版 | `annual-report/`；Python 生成私有 HTML、Markdown 与可拆分分享卡 |

各形态独立标版。运行时与构建脚本共用 [版本清单](server/versions.mjs)，测试对照包元数据和上表。微信读书网关的 `skill_version` 是协议版本，不是本地包版本。

**本地版本不代表平台状态。** [发布记录](workbuddy/PUBLISHING.md)仅反映记录时的平台状态，当前上架及审核版本以开放平台为准。打包命令只生成本地文件，不安装或发布。

**旧版提示“请更新连接器”或不清楚云电脑上跑的是哪个包？** 见[版本自检和旧版恢复](docs/workbuddy-recovery.md)。先在发生问题的任务里核对 `doctor` 的 `channel`、`versions`、`onlineSupported` 和 `syncedAt`。不要先卸载或更换凭证。旧专家 0.3.0 没有此命令；离线专家 2.0.1 不是它的联网修复包。

## 本机开发

使用 Node.js 20+（开发建议 22.12+）。在仓库根目录运行：

```sh
npm ci
npm run build
npm start
```

`npm start`、`启动读书搭子.command` 和 `npm run dev` 只用于开发或排障。`localhost:3788` 不是专家、Skill 或 stdio 连接器的运行依赖。只部署 `dist/client` 或模板 Worker 无法提供完整功能。

## 阅读看板与本机整理

- 今日原始阅读时长、每日目标、主读书与有效阅读链接。
- 电子书书架搜索、筛选、逐批展示与选择主读；有声书和文章收藏数量单独说明。
- 个人笔记按书更新，区分划线与想法，保留书名、章节、日期和来源。
- 保存个人回顾，整理可编辑卡片，导出 Markdown；查看、编辑历史卡片。
- 今天、昨天、本周、上周、本月、上月和指定日期范围的复盘草稿，缺失数据明确标注。
- 本机持久化、独立示例模式、备份导出及合并导入；导入前自动保存恢复副本。

网页里的“生成读书卡片”和“生成阅读复盘”是在本机组织已有数据，**不会伪装为 AI 生成，也不会自动调用其他模型 API**。

需要 AI 分析时，使用“交给 WorkBuddy”复制任务，或者在 WorkBuddy 中调用连接器。WorkBuddy 获取指定笔记、形成草稿；用户确认后调用 `reading_save_card` 写回应用。连接器不会发布微信读书书评，也不会自动发送邮件、消息或创建提醒。

## 本机阅读工作台

用本地专家 `workspace --open` 打开当前资料空间的私有 HTML 快照。桌面七栏；移动端常用五栏加统计和成长。时间戳显示北京时间，笔记按资料空间时区归日。首页和日历仅用有出处的日期；热力图的空缺不当作零。书名进入单书档案；原文链接由读者主动打开。按书名、章节、关键词和日期浏览不发网络请求。

- 从「笔记与收藏」选取材料，到「主题思考」比较书摘、保存问题版本、回看证据或导出分身提示词。跨年只按同一问题或明确选材关联；规则归组不是 AI 对个人的判断。
- 「阅读回顾」的私藏文件与分享 PNG 不同。分享需核对预览，不默认带个人想法和讨论。**完整 HTML 内含已载入的私人材料，不要当作分享卡发送。**
- 「阅读统计」的书墙只认读完日期，分书时长不以周累计或进度代替；年鉴和年度一问保留本地入口。对话负责保存与生成，HTML 不在后台运行命令。
- 只有专家支持新增的 `study` 选材和写回流程，见[预览、确认及 Markdown 范围](experts/reading-buddy-expert/skills/reading-buddy/references/commands.md#工作台选材离线)。文件操作只通过本地 CLI 处理指定路径，不向缓存 MCP 开放任意文件读写，不会自动跨空间合并。

## 双模式专家

```sh
npm run build:expert
npm run package:expert
npm run test:expert
```

`dist/expert/reading-buddy-expert-<版本>.zip` 包含专家元数据、头像、Agent 定义、内置 Skill 和带 Token 表单的本地 MCP。WorkBuddy 5.14.2 macOS 本机实测已通过官方表单授权和未授权召唤，见 workbuddy/PUBLISHING.md。无需另装连接器，不导入微信读书凭证。可以直接讨论粘贴的摘录、经授权自动记住讨论并接着聊，或在确认归属后导入备份。不把独立 CLI 的授权和同步能力当作专家能力。

## 微信读书请求保护

专家内置独立的直连入口，见[本机配置和调用](experts/reading-buddy-expert/README.md)。离线入口不打包网关。账号刚解禁时，建议继续使用离线专家、已有快照或摘录，不做联网试探。

保护范围限于读书搭子在本机同一数据目录、同一凭证下的请求，无法统计或拦截其他程序。并发为 1，正常间隔至少 2 秒，滚动每分钟、每小时、每 24 小时分别最多 12、60、180 次。同一任务最多 12 次，失败也占用额度。多命令任务使用同一个 `taskId`。缓存命中不计数。

遇到微信读书 API 账号受限（-2038）立即提醒、停止并在本机保留限制状态。重启或过一段时间都不会自动解除。请在微信读书确认恢复后，再对专家说“已确认解封”。从确认时起 72 小时内，间隔至少 5 秒，滚动每分钟、每小时、每 24 小时分别最多 6、20、60 次。确认不触发联网。独立程序仍可能发送请求，建议一并暂停。

401 停止并检查授权，403/429 至少暂停 60 分钟，服务端要求更长时从其要求。普通 499 停止当前任务。连续三次一般请求异常暂停至少 30 分钟。以上是本机保护策略，无法保证账号不受限。

独立 Skill 和连接器保留原有 3 秒、10/40/120 的常规限额。下列命令仅适用于相应的独立入口。

- 优先 `sync --scope basic --if-stale`。`full` 最多 9 个业务请求，只额外取主读书详情与最近一本书的划线和至多 2 页想法；按书刷新最多 3 页想法，可按需续传。

不同机器或数据目录、旧包、外部微信读书 Skill 不共享这个保护。新版独立年鉴和专家年鉴均只读本地材料，不触发同步。独立 Skill 可另行手动启用单书增量，见[命令说明](skills/reading-buddy/references/commands.md)，不能作为年报前置步骤。

## WorkBuddy 连接器

`npm run package:connector` 生成本地候选包。WorkBuddy 通过托管 Node 运行时启动 `reading-buddy-connector.mjs`，以本机密码表单注入微信读书 API Key。凭证不进入看板、聊天、模型工具参数或备份。连接器不启动 HTTP 服务；启用后可请求“打开我的阅读看板”。

源码 MCP 基础服务注册 8 个工具（6 个面向模型、2 个仅供界面使用）。历史包也是 8 个；新构建包另有 `reading_buddy_task`，共 9 个。`npm run prepare:connector` 会重写仓库内的历史包，不属于常规构建或验证步骤。MCP 自动化测试不能替代 WorkBuddy 客户端导入和授权联调。

## 独立 Skill（免连接器）

```sh
npm run build:skill   # 生成 dist/skill/reading-buddy/（esbuild 打包单文件脚本 + SKILL.md + references + 报告内嵌素材）
npm run test:cli && npm run test:skill
npm run cli -- status # 本地直接使用入口（该入口固定为 Skill 行为，无需也不应设置内部模式变量）
```

Skill 脚本覆盖：status、sync（等待完成）、分页书籍搜索、按书笔记查询/刷新、目标与主读书设置、个人回顾、卡片/复盘草稿与保存、备份导出/校验导入、自包含只读 HTML 阅读报告（书、日、主题、年度和个人档案，示例插图内嵌，不请求远端封面）。输出为确定性 JSON，退出码区分参数错误(2)、缺少授权(3)、不存在(4)、请求频繁(5)与其他错误(1)。无效选项（非法 `--mode`、未知 flag、非数字分页、非法 `--status`/`--kind`/settings 子命令）一律明确报错，不静默降级；长文本支持 `--body-file` / `--reflection-file` / `--text-file` / `--input <json文件>` 从本机文件读取，避免 shell 转义。

**运行前提**：WorkBuddy Skill 的脚本通过本地 Bash 执行，需要用户本机装有 Node.js 20+；普通 Skill **不会自动获得连接器托管的 Node 运行时**。

**一次性凭证配置（无连接器凭证表单）**：让用户把微信读书 API Key 用系统文本编辑器保存为本机文件（仅一行），然后执行 `node scripts/reading-buddy.mjs auth import <文件>`；凭证以 0600 保存到用户级配置目录（也可用 `auth revoke` 移除，`auth status` 查看状态）。也可以直接设置 `WEREAD_API_KEY` 环境变量（优先于凭证文件）。Key 永不作为命令参数、不进入输出、备份或报告。Skill 数据默认存放在用户级平台数据目录，按凭证哈希隔离账户。

**工作台与同步**：`doctor` 离线检查状态，`workspace --open` 从本机缓存生成只读 HTML 快照；页内搜索和筛选不写回。用户要求更新时用 `workspace --sync --open`。基础同步只发出周统计、月统计、书架和笔记目录四个基础请求。详情与正文按书补齐；仅在明确要求时使用 `sync --scope full`，也只补充有限数量的详情和近期笔记，不是全库导出。部分同步保留旧缓存和断点，完整一轮后才核对删除。

`review` 默认只返回统计和目录，指定 `--note-ids` 才返回选定正文摘要，不修改本机原文。按书或段落发现读友时，点赞排序只代表当前样本，推荐保留来源与依据，见[读友发现](skills/reading-buddy/references/readers.md)。

## 数据、复盘与年报

- 开发预览默认使用 `data/`，独立 Skill 使用用户级目录。`profile-*.json` 是个人数据，`demo.json` 是独立示例。同步锁和限流期限按账户隔离。换 Key 不自动合并历史；先核对归属，再显式导出和导入。合并保留当前设置和导入前恢复副本。
- 周/月总时长按接口 `totalReadTime` 的秒数计算，缺失不填零。进度达到 100% 不等于在本期读完，只有明确的本期完成日期才进入复盘读完列表。
- 专家“我的2026年度报告”直接运行 `annual yearbook`（Python 3.9+），用当前空间本地快照、逐日记录、笔记和可选的共读判断，没有讨论记录也可生成[完整年度认知年鉴](annual-report/README.md)。可改用指定备份、阅读 JSON、Obsidian 或补充日报。《年度一问》仍按选定问题、观点变化和实践生成。两者共用[归年、证据和分享规则](annual-report/README.md#两套年报的共同口径)。完整报告仅留本机，分享前只选取并审阅单张卡面。

### 查询历史周期

```sh
npm run cli -- review --period last-week
npm run cli -- review --period custom --start 2026-12-21 --end 2026-12-27
```

`weekly`、`monthly` 从本周一或本月初算到今天；`last-week`、`last-month` 指上一个完整自然周或自然月；另有 `today`、`yesterday`。`custom` 包含首尾日期，不接受未来日期。日期以账户时区为准。命令、MCP 和交互看板支持全部周期；只读工作台可切换六个预设周期。离线专家只看已有材料。

复盘本身不联网。同步替换周/月快照时，按账户保留最近 730 个有明细的日期，同日按较新的采集时间去重。不同账户时区的逐日统计不能直接合并；改时区会清除旧时区统计。历史复盘仅合计实际取得的逐日秒数，每日达到 60 秒计为有效阅读日。缺日期时只给覆盖数和小计，缺失不等于零；完整覆盖也以各次采集时点为准。旧备份仍可读取，已丢失的历史时长无法从累计值补回。选定笔记时保持相同日期范围，正文不会默认返回。

## 验证

全量验证还需要 Python 3.9+、`zip` 和 `unzip`。可用 `PYTHON` 指定解释器。自动化使用示例数据与模拟接口，不需要真实账号。

```sh
npm run verify        # 格式检查 + 全量测试
npm test              # 等同 npm run test:all，不检查格式
npm run test:core     # 快速运行领域与 HTTP 集成测试
npm run format:check  # 检查 src、MCP/服务模块和新增的版本、验证及契约文件
npm run format        # 写回上述文件的格式
```

全量流程先构建前端和 Sites，再打包一次连接器（含 MCP），串行运行 `tests/*.test.mjs`。专家套件只打包一次，独立运行套件时仍会重新打包。测试完成后检查年鉴脚本语法并运行 Python 单元测试。构建和打包会刷新 `dist/` 下的对应产物。也可分别执行 `test:mcp`、`test:cli`、`test:skill`、`test:expert`；`test:sites` 需先构建。历史界面验收记录见 [design-qa.md](design-qa.md)。

## 素材

首页背景 `public/assets/reading-light.jpg` 和示例封面 `public/assets/demo-book.jpg` 使用内置 ImageGen 生成。提示分别为“暖纸白、右下翻开的书、右上柔和枝叶、左侧留白，无文字UI”和“山间来信、林禾、暖纸白、淡墨青山与松树，正面完整示例封面”。图标采用 Phosphor，标题字体使用 Noto Serif SC / 系统宋体回退。

## 参考

- [WorkBuddy Buddy 应用](https://open.workbuddy.cn/docs/buddy-app)
- [WorkBuddy 连接器](https://open.workbuddy.cn/docs/connector)
- [MCP Apps](https://modelcontextprotocol.io/extensions/apps/overview)

## 年度统计和年报分开办理

“我的年度报告”“年报数据不全”“再生成一次”等请求只读取用户选定的本机缓存。可运行离线 doctor 判断本机缓存年份。即使缺少记录也不得执行 sync、sync-year、notes 刷新、逐书补抓、外部 Skill 或任何联网命令。先交付可生成的部分，说明缺口；没有材料就如实说明。用户指定的本地备份或本地导出也只离线读取。年报不授权同步。

只有读者另行明确要求“同步某年微信读书年度统计”时才运行 `reading_weread_sync_year(year=2026,confirmed=true,taskId=本轮编号)`，将年份换为指定的一年。每次只同步一年，24 小时内复用缓存。不要循环、跨年或补抓明细。只缓存年度阅读和听书总秒数、有效阅读天数及月度汇总。不得把月度分桶当作逐日明细。此命令不会生成年报。

每次联网必须复用同一个任务编号。宿主提供回合标识时优先使用它，否则必须附带首次自检返回的 taskId，另受滚动 5 分钟 12 次的共享上限保护。达到上限停止，不重取编号。
