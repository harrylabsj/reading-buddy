# 同段对读

先确定段落和读者自己的判断。用 `readers-list` 查看已有的公开想法和保存日期。仅当已有记录与章节、段落及版本匹配时，才使用其会话标识和时间作为依据。也可以用读者提供的公开想法和原始链接作对照。

有匹配的本地记录时，将 sessionId、fetchedAt、bookId、chapterUid、range、excerpt、judgment 放入 JSON，用 `reading-compare --input <JSON 文件>` 检查同段证据。选择具体观点后，在同一输入的 pick 对象填入 reviewId、anchor、evidence、difference、followUp，再由工具核查。

交付一处可能改变理解的分歧、原始想法链接和一个回到原文的问题。只有读者要求保存时，才将通过核查的输入附到讨论记录的 comparison 字段。材料不足时，可在读者愿意时提供明确标作 AI 假设的另一种读法。
