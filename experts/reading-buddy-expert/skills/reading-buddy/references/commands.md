# 本地命令

运行 `node scripts/reading-buddy.mjs <命令>`。需要结构化材料时用 `--input <JSON 文件>`。仅在读者选择或限定范围后读取笔记正文。

| 命令 | 说明 |
| --- | --- |
| `doctor` | 检查本机环境、已有快照和历史目录 |
| `books --query <书名>` / `book <bookId>` | 查已有书架和单本详情 |
| `notes <bookId> --list` / `notes <bookId> --note-ids <id,id>` | 查目录，或查选定笔记的有限摘要 |
| `draft --notes <id,id>` / `save-card --input <JSON 文件>` | 准备草稿，确认后传入 title、body、kind、noteIds 和 origin 保存 |
| `review --period weekly\|monthly` | 查统计和目录；用 note-ids 取已选正文 |
| `workspace --open` | 从已有材料生成本机工作台，注明快照日期 |
| `readers-list` / `reading-compare --input <JSON 文件>` | 使用本地已缓存的同段证据 |
| `book-review --input <JSON 文件>` | 校验引文并预览；确认后用 `--output <路径.md>` 导出 |
| `history` / `restore-history <标识>` | 查看旧版空间；确认归属和目标后恢复 |
| `backup export\|import <路径>` | 导出、校验和合并本机工作区备份 |

## 共读书签

`bookmarks --query <书名>` 返回书名和标识。用 `bookmark-resume <key>` 获取最近两次判断。确认保存后用 `bookmark-save --input <JSON 文件>`，初次输入示例：

```json
{"title":"山间来信","parent":null,"question":"为什么要放慢？","judgment":"作者需要观察的时间。","excerpt":"时间从不匆忙，匆忙的是我们。","nextQuestion":"下一章的选择支持这个判断吗？"}
```

选择书架里的电子书时用 bookId 替代 title。选择已有笔记时用 noteId 替代 excerpt。续谈把 parent 设为最新条目 id，保留先前判断。
