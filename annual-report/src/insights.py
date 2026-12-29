"""接收 WorkBuddy 根据第二大脑生成的语义标注，用证据序号回填原文。"""
from .analyzer import trace


def apply_insights(books, year, data):
    if not isinstance(data, dict):
        raise ValueError('语义标注必须是 JSON 对象')
    current = [b for b in books if b.year == year and b.active]
    notes = sorted(((b, n) for b in current for n in b.notes if n.thought or n.quote),
                   key=lambda pair: pair[1].date)
    domains = data.get('domains') or {}
    if not isinstance(domains, dict):
        raise ValueError('domains 必须是书名到领域的映射对象')
    for b in current:
        domain = domains.get(b.title)
        if isinstance(domain, str) and domain.strip():
            b.domain = domain.strip()

    def entry(i):
        if type(i) is not int or not 1 <= i <= len(notes):
            raise ValueError('语义标注引用的笔记序号不存在')
        return notes[i - 1]

    table = []
    debates = data.get('debates') or []
    if not isinstance(debates, list):
        raise ValueError('debates 必须是列表')
    for row in debates:
        if not isinstance(row, dict) or not isinstance(row.get('refs'), list) or len(row['refs']) != 2:
            raise ValueError('圆桌命题须包含两条证据序号 refs')
        left, right = map(entry, row['refs'])
        if left[0].title == right[0].title:
            raise ValueError('圆桌的两条证据须来自不同书目')
        table.append([str(row['topic']), trace(*left), trace(*right), '搭子解读 · ' + str(row['insight'])])
    if table and not 2 <= len(table) <= 3:
        raise ValueError('请提供 2–3 个跨书命题，或省略圆桌标注')
    line = ''
    if 'band' in data and data['band'] is not None:
        line = entry(data['band'])[1].thought
        if not line.strip():
            raise ValueError('腰封必须引用个人想法')
    return table, line


def validate_extensions(data):
    custom_fog = None
    if data.get('custom_fog') is not None:
        raw_fog = data['custom_fog']
        if not isinstance(raw_fog, dict):
            raise ValueError('custom_fog 必须是对象')
        custom_fog = {}
        for area, info in raw_fog.items():
            if not isinstance(info, dict) or not isinstance(info.get('books'), list) or len(info['books']) < 3:
                raise ValueError('custom_fog 每项须包含 reason、question 与 3 本 books')
            custom_fog[str(area)] = dict(
                reason=str(info['reason']),
                question=str(info['question']),
                books=[str(b) for b in info['books'][:3]],
                near=int(info.get('near', 0)),
                opposite=int(info.get('opposite', 0)),
            )
    custom_scan = None
    if data.get('custom_scan') is not None:
        raw_scan = data['custom_scan']
        if not isinstance(raw_scan, list) or not all(isinstance(x, str) for x in raw_scan):
            raise ValueError('custom_scan 必须是字符串列表')
        custom_scan = raw_scan
    return custom_fog, custom_scan
