---
name: reading-buddy
display_name: 读书搭子
description: 从手工摘录或已选笔记建立共读书签，用可核对的资料比较不同读法，从读者选定的材料写出带出处的书评，并生成本地阅读工作台。
description_zh: 支持摘录共读、书签到本机、同段对读和书评写作，可使用用户已有的阅读备份。
description_en: Discuss passages, resume local bookmarks, compare sources and export book reviews from selected notes or existing reading backups.
version: 0.9.4
author: 北京海纳福星文化传媒有限公司
allowed-tools: Bash
---

# 读书搭子

用户贴了摘录或笔记时直接阅读和讨论。需保存、恢复、核对引文或导出时，用 `node scripts/reading-buddy.mjs <命令>`，需要本机 Node.js 20+。同一个任务沿用选中的数据空间，以免混用不同账户的书签或来源。

## 共读书签

读者说“接着聊《书名》”时先匹配本机目录，只有同名或有歧义时请读者选。恢复后先接上上次的判断和下一问，不要求重贴。找不到记录时邀请贴一句，不能捏造上次谈话。

听清读者的判断、依据和下一次想讨论的问题。查 `bookmarks --query 书名`，同名时由读者选书；用 `bookmark-resume <key>` 恢复最近两次讨论。确认保存后执行 `bookmark-save`：首条的 parent 为 null，续谈用最新条目的 id。AI 的问题写在 nextQuestion，判断使用读者确认过的文字。遇版本冲突先恢复再追加，重试同一次保存时使用原输入。[字段说明](references/commands.md)

## 同段对读和书评

- 对读先取得读者的判断，按 [同段对读流程](references/readers.md) 核对是同一段文字。提供一处有证据的分歧、原始链接和一个可以回到原文的追问。缺可信公开来源时可以在读者要求下给出明确标为 AI 假设的读法。
- 书评先圈定一本书和选定的条目，再给出带依据、反例或缺口的论点。等读者选定论点后再起草。用 `book-review` 校验引文、生成预览，按读者指定的路径导出带脚注的 Markdown。[书评写作流程](references/book-review.md)

## 笔记、复盘和工作台

- 书架先用 `books` 确认书籍，`notes` 首次只取目录。只有读者选择或限定范围后才读取对应正文。复盘先用 `review --period weekly` 或 `monthly` 列目录，确认范围后用 `--bookmark-ids`、`--card-ids`、`--note-ids` 取对应材料，按 [复盘选材和导出](references/commands.md) 整理。截断时标明仅为节选。
- 卡片区分摘录、读者原有想法与 AI 分析，确认后才保存草稿。
- `workspace --open` 从本机已有材料生成私有报告。没有数据时可用手工书签起步，或用 `workspace --mode demo --open` 展示虚构例子。交付文件路径和已有快照的日期。
- 工作台提供下一问与本期材料目录。没有个人资料时给出贴摘录和查看示例两种选择。无 Node.js 20+ 时在对话里提供可复制的草稿，说明未写入本机。
- 需要微信读书最新内容时，请读者提供新摘录或已有读书搭子备份。

[命令与工具参数](references/commands.md) · [授权、隐私和恢复](references/security.md)
