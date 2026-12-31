# Prototype Instructions

## 读书搭子四条产品原则（2026-12-30 用户确认，后续版本持续适用）

1. 微信读书直连是核心能力。专家必须同包提供直连，无需另装连接器。不得因打包、审核或兼容问题擅自下线。
2. 用户授权后，以本人真实阅读数据驱动陪伴。优先用当前账户的书架、进度、阅读统计和选定笔记，区分读者想法和 AI 建议，注明数据日期和缺口。
3. 离线模式用于补充和故障降级。主动选择离线、未授权、断网或受限时，仍可使用已有资料继续讨论。不得把离线空间为空解释为用户没有阅读。
4. 用缓存、增量同步、串行限速和遇限停止保护账号。不得以取消核心功能解决技术问题。调整保护参数需有依据，不用真实账号压测。

如平台或安全条件妨碍实现，先说明影响和可选方案，暂停受影响的发布。移除、弱化或改变核心能力须先取得东哥明确同意。与下方旧版设计冲突时，以本节为准。每次交付按 experts/reading-buddy-expert/SUBMISSION.md 核对。

## Product requirement (2026-09-13)

The product must not require a hosted business server. Each user keeps independent local data and uses the full UI inside WorkBuddy. WorkBuddy launches the stdio MCP component; localhost:3788 is an optional development/legacy preview, not a runtime dependency. Credentials are provided through the local connector, never through model-visible tool arguments or UI messages. Do not publish packages or deploy without explicit authorization.

Run the local server yourself and open the preview in the browser available to this environment. Do not give the user server-start instructions when you can run it.

Before making substantial visual changes, use the Product Design plugin's `get-context` skill when the visual source is unclear or no longer matches the current goal. When the user gives durable prototype-specific design feedback, preferences, or decisions, record them in `AGENTS.md`.

When implementing from a selected generated mock, treat that image as the source of truth for layout, component anatomy, density, spacing, color, typography, visible content, and hierarchy.

Build app UI in `src/`. Keep `.openai/hosting.json`, `worker/index.js`, `scripts/prepare-sites-build.mjs`, and `tests/sites-worker.test.mjs` intact so the same local prototype can be handed to Sites. Before a Sites handoff, run `npm run build` and `npm run test:sites`; the build must leave `dist/client/index.html`, `dist/server/index.js`, and `dist/.openai/hosting.json`.

## 2026-09-14 更新：免连接器 Skill 路径（用户已确认）

项目在既有 MCP 连接器路径（`workbuddy/`，v0.2 已提交开放平台审核）之外，新增用户确认的**免连接器 Skill 形态**（v0.3：`skills/reading-buddy/` + `server/cli.mjs`，打包为 `dist/skill/reading-buddy/`）。上文“凭证只经由本地连接器提供”的规则**仅适用于连接器/web 路径**；Skill 路径下凭证由 `auth import <本机文件>` 导入 0600 私有凭证文件或经 `WEREAD_API_KEY` 环境变量提供，解析顺序为环境变量 → 凭证文件。冲突时以本条（新路径）为准，旧路径说明保留。

Skill 路径的实际限制：脚本经 WorkBuddy 本地 Bash 工具权限执行，需用户本机 Node.js 20+（普通 Skill 不自动获得连接器托管运行时）；HTML 报告为只读快照（页内交互只影响显示）；不依赖任何业务云端托管，数据仍在用户本机，按凭证隔离。两条路径共享同一套领域/存储逻辑。

## 发布联系信息（用户明确指定）

读书搭子作者及公开开发者联系邮箱为 `1711496337@qq.com`。专家元数据、后续版本及发布材料沿用此邮箱，不再重复询问；仅在用户主动要求时变更。此前 Gmail 发件记录是历史事实，不代表当前公开联系邮箱。读者主动询问产品反馈或开发者联系方式时可在对话中提供此邮箱。工作台页尾保留「邮件反馈」链接，仅预填收件人和固定主题，不附阅读资料或自动发送。

专家公开展示职称为“读书搭子”，花名为“海纳·读书专家”（用户明确指定）。同步维护 plugin.json 与 Agent 定义中的 profession/displayName。

专家花名统一命名规则为：“海纳·” + “某某专家”，例如“海纳·读书专家”。后续专家命名与发布材料直接沿用此规则，不再重复询问；仅在用户主动要求时变更。该规则用于花名，不替代专家职称。

## 2026-10-04 高频使用升级（用户已确认）

专家与内置 Skill v0.5.0 沿用个人本地数据形态。基础同步只取书架、统计与笔记目录，单本详情/正文按需补齐；仅用户明确要求完整同步时用 full。部分笔记同步保留旧缓存和断点，完整一轮后才核对删除。默认复盘不读取笔记正文；只处理用户选定或明确限定范围的笔记，并限制模型正文输入量。

粘贴摘录及一般阅读讨论不以授权为前提。工作台按账户分开保存，显示数据更新时间及失败后的旧快照提示。换 Key 不自动合并旧空间；先展示历史数量/日期，由用户确认归属后显式导出并导入，保留原文件。保存具体草稿已有授权时不重复询问，AI改写结果明确标注来源。跨进程同步锁与429等待期限均按账户保存在本机，不新增云端服务或遥测。

## 2026-10-05 读友发现（用户已确认）

新增“谁也在认真读这里”：按同书或同段公开想法发现读友，在本地工作台呈现高赞想法、同频观点、不同视角，不建立托管用户数据库或社交关系网。点赞排序只代表当前采样范围；未知点赞不计为0；内容推荐保留原始想法链接和依据，AI理由明确标记。userVid仅用于作者去重，不拼个人主页或私信链接。

用户最新决定：推荐统一依据实际公开内容、样本点赞和与用户问题的关联，不展示产品作者微信号，不设置作者固定推荐位或人为加权。召唤页保持原三条快捷提示，新的能力由对话和工作台入口发现。

## 2026-11-22 共读书签
v0.7 围绕一本书的一个问题持续共读。支持手工摘录免授权起步，按书恢复判断并保留观点变化。使用现有本地工作台和账户隔离，召唤页沿用三条快捷提问。

## 2026-11-22 同段对读
v0.8 优先帮助读者比较具体段落的两种读法。先取得读者判断，真实读友一侧须有同段词句、可核对的短引及原始想法链接；采样不足时允许留白。读者决定是否追加观点变化。

## 2026-11-22 从笔记写书评
专家从读者圈定的材料提炼论点。读者选题后开始写作，区分书中原文与个人想法，保留反例和材料缺口，并可导出带脚注的本地 Markdown。

## 2026-11-22 开放平台鉴权整改
用户要求专家独立可用，在线能力也不依赖另装的连接器。无连接器的候选包从手工材料、已有历史和本地备份完成摘录、书签、对读和书评。在线同步须先验证同一专家包能够使用 WorkBuddy 官方授权。旧的本机凭证导入机制仅用于独立 CLI。

## 2026-12-30 微信读书账号保护

用户要求优先防止突发请求导致账号受限。离线专家不向微信读书发请求，不借其他 Skill 或脚本联网补数据。联网版须优先本机缓存，在共享网关按凭证跨进程限制请求间隔、并发和总量；分页小批量保留断点，遇限流或账号受限立即停止，不自动重试。用模拟响应做验证，不用真实账号压测。

## 2026-12-28 年度阅读报告
用户反馈：年度报告要让读者有惊喜、有向朋友分享的意愿。优先呈现读者自己的具体问题和真实记录，让朋友能接话；私藏报告与可单独保存的分享卡分开，不默认公开私人文字。

## 2026-12-30 专家双模式
同包内置 weread.mjs 按明确请求直连微信读书，不依赖额外连接器。默认入口保持离线，直连只使用运行环境提供的微信读书 Agent 授权，不读取旧凭证。发布前另行核实宿主授权和平台审核要求。

## 2026-12-30 自然续聊
读书搭子专家保留原存储格式和历史功能，面向读者直接讨论和续聊。持续记忆须先获得当前空间的明确授权，开启后每轮记录实质讨论摘要，区分读者的思考与 AI 的建议。跳过私密轮次，可随时暂停，不随备份传递授权，不因此联网。

## 2026-12-30 专家请求保护策略
只管理读书搭子自身可控的请求，不探测或接管其他应用。专家并发 1，至少 2 秒，滚动分钟 / 小时 / 24 小时上限 12 / 60 / 180，单任务 12。-2038 必须醒目提醒并持久停用，用户明确确认解封后 72 小时使用 5 秒、6 / 20 / 60。不得自动重试或通过换入口绕过。

## 年度报告永久约束（用户确认）
读书搭子专家年度报告只读本地缓存。没有数据时明确缺口，不能因年报调用微信读书 Skill、年度统计接口或批量获取任何数据。年度统计缓存只能由用户另行明确发起单年同步，单次最多一请求，24 小时内复用。不自动同步、补抓、遍历或重试。验收需断网生成并确认无请求。

## 2026-12-31 阅读工作台第二版（用户确认）
暖纸色、松绿色操作、宋体书名与引用；先看自己的阅读内容，再看工具。按书、日、问题、年度和个人证据关联，保留来源、缺口和时间口径；生成和更新时间用北京时间，常规备份提示放页尾。HTML 为自包含只读快照，禁止自动加载远端封面。Obsidian 只处理明确指定的材料，预览并确认后独立写入，不覆盖原笔记；分享默认排除私人想法与讨论。不得因浏览、导入或生成报告开启记忆或联网。

## 2026-12-31 和过去的自己聊聊（已废止，见下方最新只读决定）
「那年今日」只用往年同月同日的真实记录，其他往日记录称「旧句重逢」。分开原文、当年的个人想法与今天的回应，不代替读者判断是否改变。时光回信按所选证据关联，私密续聊不自动保存、联网或启用记忆。

## 2026-12-31 实体书架（已被真实封面三视图取代，见下方最新决定）
「我的书房」默认实体书架，保留其他视图；层板、书脊光影及排版封面离线生成。为简化工作台，暂时隐藏搜索入口，保留筛选和排序。

## 2026-12-31 思考、笔记与回看
「思考」从读者在微信读书写下的个人想法出发，可跨书，先看有出处的原话，不要求先建主题。相同词语仅是线索，AI 提炼待确认，不能替读者下判断。笔记页暂时只展示最近 10 条；「今日一问」等今日内容归今天页，回看保留历史原记录，不重复汇总。
本版阅读工作台以简洁、简单为主：首屏优先读者内容与一个主要动作，次要操作折叠，不堆控件或重复说明。
去掉「本地资料与 Obsidian」面板和首页导入指南。「我的成长」页面及入口暂时隐藏，不删除历史记录或对话中的教练能力。

## 2026-12-31 WorkBuddy 升级与预览
专家启动命令固定发布公钥，不固定单版摘要。正式包用 `npm run package:expert -- --release`，只提交 `dist/expert/release/` 下核对过的正式签名 ZIP，不上传临时测试包。启动时仅从受信安装目录加载经签名和脚本摘要校验的同包服务。打开工作台默认走系统浏览器，禁止脚本时保留只读摘要；不以嵌入预览替代浏览器，不因连接异常自动联网或切换资料空间。

## 2026-12-31 主动打开工作台先同步（用户确认）
读者主动发出“打开本地读书工作台”指令时，已连接且未受限的账户先用 `reading_weread_sync`（`force:false` 语义）同步一次基础缓存再展示；内置 15 分钟缓存复用避免短时重复打开产生请求，同步失败或受限时不重试、直接用已有缓存打开并注明快照时间。此前“打开工作台不刷新”的限制对年报、提醒、复盘、后台任务及独立离线入口继续有效。`reading_weread_cache` 工具本身保持纯离线，不混入联网参数。

## 2026-12-31 移除离线写信与卡片区域（用户最新决定）
移除工作台内「和过去的自己聊聊」整页、表单、预览保存回信及所有入口；`study` 拒绝 `kind:"dialogue"` 新写入，历史 `study.dialogues` 字段仅为兼容备份解析保留，不再投影到工作台。首页移除「最近读书卡片」区域，「今天留下的痕迹」通栏展示。「那年今日 / 旧句重逢」保留并改为较小正文字号、约百字内短摘录（点击或「阅读全文」看完整内容）。笔记未完整同步到本机时，本月划线与本月想法显示「未同步」而非误导性的 0 条；无读完日期时「本月读完」显示「未记录」，不以当前进度推算。

## 2026-12-31 工作台纯只读（用户最新决定，取代一切页内写入功能）
读者明确决定：读书工作台只是只读视图，「仅在本页保存，没有任何意义」。已隐藏全部写入功能与入口：思考页「写下我的判断 / 预览保存思考」文本框与标题输入、主题页问题/状态/六字段编辑器与「预览并保存主题」「Obsidian 双链导出」、金句「收藏金句」、笔记「选入主题」、单书与首页的排除推荐、自选「年度十本 / 保存影响榜」。`src/study.mjs` 不再含 `save()` 调用。保留：筛选/排序/三视图切换、跨书想法对比（内存中查看，不保存）、`请搭子提炼` / `接着聊` / `同步这本书的笔记` / `缓存原封面` / `带去和搭子聊`（均只调用 `ask()` 把请求复制给读者去 WorkBuddy 对话执行）、本机分享 PNG 与日回顾文件下载。历史 `study` 数据（主题、收藏、排除、十本）仍只读展示，不在工作台修改。

## 2026-12-31 我的书房真实封面三视图（取代假排版实体书架）
参照 Obsidian 微信读书插件实现「卡片视图（默认）、封面视图、拟物视图」，只用本地封面缓存 `dataDir/covers/<sha256>.jpg` 的真实原封面缩略图（经 `server/covers.mjs` `readCachedCover` 内嵌 `data:image/...`），禁止假封面和远端 `<img src>`；无缓存显示「封面未缓存」朴素占位。CSP `img-src data:` 保持不变。封面缓存只由读者明确同意后执行 `reading_weread_sync(target="covers")` -> `server/expert-direct.mjs` `covers` 命令（`server/covers.mjs` `cacheBookCovers`）完成：只访问白名单 HTTPS 静态封面 CDN（`*.weread.qq.com` / `*.qpic.cn` / `*.qlogo.cn`），手动跟随最多 3 跳 HTTPS 重定向并逐跳校验白名单（允许跳转到微信读书 COS 桶 `*.tencent-cloud.com` / `*.myqcloud.com`）、校验 JPEG/PNG 魔数、并发 4、单次上限 200（最大 300）、单张 ≤5MB 下载，`sips` 压至 140px JPEG 缩略图（0600），绝不调用 skill 网关接口。每次打开工作台只走 `basic` 同步，不自动跑 `covers`。

## 2026-12-31 Obsidian 风格阅读统计与笔记正文空态
`server/weread.mjs` `periodResponse`、`server/domain.mjs` `normalizePeriod`/`periodSchema` 和 `server/report.mjs` 透传新增官方可选字段：`dayAverageReadTime`（秒）、`compare`（日均环比比率）、`registTime`、`readTimes`、`readStat`（读过/读完/笔记合计；官方不拆划线和想法）、`readLongest`（映射为 `topBooks`）、`preferTime`（24 项，顺序为 6..23,0..5）/`preferTimeWord`、`preferCategory`（映射 `{title,readingCount,readingTime}`，秒单位）/`preferCategoryWord`、`preferAuthor`、`preferPublisher`。缺失字段不编造 0，保留缺省。统计页首屏展示 Hero、KPI、阅读节奏、柱状图/月历(月)/热力图(年)、Top N（有数据时）与偏好分析（有数据时），年/全部模式只读本地逐日记录并标注口径；年度工具收进 `<details>`。单书档案 `划线` / `我的想法` 与回看 `划线` / `想法` 在笔记正文未同步时显示覆盖说明；单书档案提供「同步这本书的笔记」`ask()` 入口（对应一次单书 `reading_weread_notes`，不遍历）。

## 2026-12-31 我的书房分类与清晰度（取代 140px 缩略图约定）
按微信读书书架真实分组呈现，未分组书籍保留在顶层。参照 Obsidian 微信读书插件，默认横向分类卡片使用叠放封面、分组名、本数和书名预览，封面视图使用拼图，拟物视图使用书立。进入分组和返回时保留当前视图。使用本机高清封面，报告优先内嵌分组预览，浏览不联网。
