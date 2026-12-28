"""接收 WorkBuddy 根据第二大脑生成的语义标注，用证据序号回填原文。"""
from .analyzer import trace


def apply_insights(books, year, data):
    current = [b for b in books if b.year==year and b.active]
    notes = sorted(((b,n) for b in current for n in b.notes if n.thought or n.quote),
                   key=lambda pair:pair[1].date)
    for b in current:
        domain = data.get('domains',{}).get(b.title)
        if domain:
            b.domain = domain
    def entry(i):
        if type(i) is not int or not 1<=i<=len(notes):
            raise ValueError('语义标注引用的笔记序号不存在')
        return notes[i-1]
    table = []
    for row in data.get('debates',[]):
        left,right = map(entry,row['refs'])
        if left[0].title==right[0].title:
            raise ValueError('圆桌的两条证据须来自不同书目')
        table.append([row['topic'],trace(*left),trace(*right),'搭子解读 · '+row['insight']])
    if table and not 2<=len(table)<=3:
        raise ValueError('请提供 2–3 个跨书命题，或省略圆桌标注')
    line = ''
    if 'band' in data:
        line = entry(data['band'])[1].thought
        if not line.strip():
            raise ValueError('腰封必须引用个人想法')
    return table,line
