# 读书搭子 · 年度认知年鉴

读书搭子会话是正式入口。说「我的2026年度报告」启动精读和独立审稿；说「我的2026年度报告，只看统计」只生成汇总图表。两种模式均只读取指定的本地资料，不发起微信读书请求。

Python 3.9 及以上，仅使用标准库。网页双击即可打开，字体来自系统，封面、样式、数据、SVG 和 Canvas 均内嵌。首次运行无需安装依赖。示例书名和作者来自真实书目，章节、划线意译、想法、进度与人数是演示素材。

## 开发者本地回归

在本目录运行以下任一命令。默认年份为 2026。`output/` 仅用于本地生成演示文件，不跟踪生成物；个人年报默认写入 `~/.reading-buddy/annual-reports/<年份>/`，可用 `--out` 指定仓库外的私有目录。新建目录和文件在 POSIX 系统上分别使用 `0700`、`0600` 权限。重复生成会覆盖目标目录中的同名文件。

```sh
python3 generate_report.py --demo --out output
python3 generate_report.py --input example.json --year 2026 --out "$HOME/.reading-buddy/annual-reports/example"
python3 generate_report.py --snapshot /path/to/backup.json --year 2026
python3 generate_report.py --obsidian /path/to/notes --daily-dir /path/to/daily --year 2026
```

只使用本机文件，不读取授权或联网；未选择输入直接退出。WorkBuddy 读书搭子专家已内置同一引擎：“我的2026年度报告”默认使用当前空间本机缓存，缺资料时可指定本地来源。独立脚本不自动查找任何账户。没有日期的内容不参与河流图，最新进度不能还原任意历史年末的百分比，已移出书架且无笔记的书无法追溯。

`--snapshot` 按书籍 ID 和笔记日期归档，包含目标年及之前四年的记录。年度笔记数只统计本地已载入、日期有效的笔记，不把书籍累计数量算进某一年。最后阅读日期和对应进度只归入该日期所在年。`--daily-dir` 按原始分钟数统计月份、全年和最高峰，展示时再换算为小时。

## 两套年报的共同口径

- **归年**：《年度一问》按所选书签的保存时间、年鉴按来源记录日期归年。快照中的 `lastRead` 为 Unix 秒，按账户 `settings.timeZone`（IANA 时区，默认 `Asia/Shanghai`）转换。系统没有时区库时，北京时间可用 UTC+8，UTC 可直接使用；其他无法识别的时区会报错。已保存的 `YYYY-MM-DD` 笔记、日报和输入日期不再换时区。
- **计数**：专家的书签数、涉及书目数和年鉴的书目数都不是读完数。年鉴 `stats.finished_books` 为兼容保留，表示进度达到 100% 的书目数，不能推断哪年读完。确认某期读完需要该期明确的完成日期；日报累计里程碑另列。
- **证据**：时长只合计实测值，未知不当零，部分覆盖要标明；不从笔记、书签或进度估算。原文、个人想法与规则推断分开；深读分层和趋势属于分析，不是实测值。WorkBuddy 语义标注标为 AI 分析，不能充当个人原话。
- **分享**：整份报告、证据和衍生 Markdown 都是私有材料。专家默认卡只提通用问题，年鉴默认卡只展示汇总和规则趋势，不带书名、私人问题、划线或想法。切换卡片后可能含个人文字或书名，逐张审阅，只分享单独导出的卡面。

两端用同一份合成样例 `tests/annual-contract.json` 检查跨年与默认分享边界，不要求不同来源产生相同统计数字。

## 交付文件（以下路径以演示版为例）

WorkBuddy 专家和独立脚本默认都只生成下表第一行的交互版 HTML，不需要配套文件。独立脚本仅在显式加上 `--with-markdown` 时额外写出其余四份文件。

| 路径 | 用途 |
|---|---|
| output/2026_annual_cognitive_report.html | 离线交互年鉴。切换书单、展开续读、悬停支流、点选迷雾，下载计划和知识库，复制分身，导出三款 1500 × 2000 PNG |
| output/2026_annual_cognitive_report.md | 九模块文字版，包含所有候选方向 |
| output/assets/2026_second_brain.md | 带编号的阅读证据，可放进 Obsidian 或导入 Notion |
| output/assets/2026_cognitive_twin_prompt.md | 复制给 WorkBuddy 后提问 |
| output/assets/2027_q1_reading_plan.md | 默认首个方向，网页可重选一到两个方向后下载 |

仅点击阅读链接才会跳出网页。浏览器的下载与复制受本机权限限制。右侧追问生成供 WorkBuddy 使用的问题，不会自动上传数据。HTML 与 Markdown 都含个人批注，请妥善保管。分享卡预览会截短过长文字。

## 输入结构

支持 UTF-8 JSON 数组或含 books 数组的对象，每本书每年一项。跨年请拆分，书名和年份必填。完整示例见 example.json。

```json
{"books":[{"title":"江城","author":"彼得·海斯勒","year":2026,"progress":48,
  "domain":"微观普通人史","country":"美国","published":2001,"fiction":false,
  "aesthetic":0.7,"audio":false,"chapter":"江边的课堂",
  "days":[{"date":"2026-03-01","minutes":30,"hour":22,"chapter":"江边的课堂"}],
  "notes":[{"date":"2026-03-01","quote":"模拟摘记","thought":"换一个名字会改变选择吗？","readers":2}]}]}
```

- progress 为 0–100，未知可省略。published 为出版年，country 为作者国别。fiction 表示虚构，aesthetic 越接近 1 越偏审美。intro 为简介，link 可填微信读书阅读器 HTTPS 地址。
- days 是每日记录，minutes 未知时可省略。按书导入的活跃日跨书去重，时长只汇总实测分钟数，不从进度或笔记数推算。hour 为 0–23，chapter 为实际停留章节。notes 按原文 quote 与想法 thought 分开，readers 仅在有热度证据时填写，可加 chapter、topic、stance。日期统一用同年 YYYY-MM-DD。
- 纯离线分析使用可解释的词簇、题材与证据排序，无需模型。深读按笔记密度、时长、推进速度和夜读或听书加权，低于 5% 优先归入收藏。脱水率是深读书目占比。停读只是进度快照。河宽为各书当月阅读天数加三倍日均笔记数，坐标为投入加权均值。跨年最多五年；无历史时改看半年。无想法时用书单生成片名，少于三本活跃书时轻盈重启。
- 确认偏误指数只描述领域集中度。国别缺口按有限样本扫描，四脑区是题材代理指标。规则无法证明心理状态、作者真实立场或读者意图。未命中热门划线不等于无人划线。

## 旧版语义标注（开发回归）

独立 Skill 已停止分发。下面的旧版接口仅用于离线开发回归，见 [历史说明](LEGACY.md)。只有读者明确选定材料并要求精读时，才根据第一遍第二大脑中的编号证据作语义聚类并回填。也可手动准备以下结构的 insights.json，序号以本次输入的阅读证据为准。

```json
{
  "domains":{"江城":"小城与迁徙"},
  "debates":[
    {"topic":"人能选择多少？","refs":[1,2],"insight":"一方追问行动空间，另一方提醒环境成本。"},
    {"topic":"怎样理解距离？","refs":[2,3],"insight":"比较制度距离与人际距离。"}
  ],
  "band":1
}
```

各字段可省略。debates 包含 2–3 个命题，每项需要两本不同书的证据。band 必须对应个人想法。保持数据快照相同，执行 `python3 generate_report.py --input example.json --insights "$HOME/.reading-buddy/annual-reports/example/insights.json" --out "$HOME/.reading-buddy/annual-reports/example"`。引文始终从输入记录提取。命令行本身不调用外部大模型。

## 验证

```sh
python3 -m unittest discover -s tests -v
python3 generate_report.py --demo --out output
node --check src/report.js
```

Node 只用于开发检查。网关测试使用模拟响应，不访问私人账户。
