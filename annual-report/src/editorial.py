"""Bounded evidence for the host model. No model client, credentials or network."""
from collections import Counter, defaultdict, deque
from hashlib import sha256
from html import escape
from dataclasses import asdict
import json

from .analyzer import build_rhythm
from .journal import citation, metrics, rhythm


def evidence(books, year, daily):
    active = [b for b in books if b.active and b.year == year]
    rows = sorted(((n.date,b.title,n.thought.strip(),n.quote.strip())
                   for b in active for n in b.notes
                   if n.date.startswith(f'{year}-') and (n.thought.strip() or n.quote.strip())))
    timeline = build_rhythm(active,year,daily)
    version = json.dumps([year,[asdict(b) for b in active],timeline],ensure_ascii=False,sort_keys=True)
    return rows, timeline, sha256(version.encode()).hexdigest()


def brief(books, year, daily, query):
    rows, timeline, version = evidence(books,year,daily)
    if query.get('snapshot',version)!=version:
        return dict(state='stale',year=year)
    counts = Counter(d[:7] for d,_,x,_ in rows if x)
    if 'ids' in query:
        ids = query['ids']
        if any(not 1<=i<=len(rows) for i in ids):
            return dict(state='invalidRef',year=year)
        order = ids
    else:
        # Round-robin over months. First pass prioritises different books, then longer reflections.
        pools = defaultdict(list)
        for i,(date,title,text,quote) in enumerate(rows,1):
            if query.get('month') and int(date[5:7])!=query['month']:
                continue
            if query.get('term') and not any(query['term'] in v for v in (title,text,quote)):
                continue
            pools[date[:7]].append(i)
        queues = []
        for ids in pools.values():
            ids.sort(key=lambda i:(bool(rows[i-1][2]),len(rows[i-1][2])),reverse=True)
            seen,first,rest = set(),[],[]
            for i in ids:
                title = rows[i-1][1]
                (rest if title in seen else first).append(i)
                seen.add(title)
            queues.append(deque(first+rest))
        order = []
        while any(queues):
            order.extend(q.popleft() for q in queues if q)
        start = query.get('offset',0)
        ids = order[start:start+36]
    items = []
    budget = 11000
    for i in ids:
        day,title,text,quote = rows[i-1]
        limit = 1800 if 'ids' in query else 220
        pos = query.get('start',0)
        item = dict(id=i,date=day,book=title[:120],thought=text[pos:pos+limit],
                    quote=quote[pos:pos+(limit if 'ids' in query else 90)],
                    thoughtLength=len(text),quoteLength=len(quote))
        size = len(json.dumps(item,ensure_ascii=False))
        if size>budget:
            break
        items.append(item)
        budget-=size
    end = query.get('offset',0)+len(items)
    return dict(state='brief',year=year,snapshot=version,items=items,matches=len(order),
                remainingIds=ids[len(items):] if 'ids' in query else [],
                nextOffset=end if 'ids' not in query and end<len(order) else None,
                books=sum(b.year==year and b.active for b in books),entries=len(rows),
                thoughts=sum(counts.values()),thoughtsByMonth=counts,
                hours=timeline.get('total_hours'),monthlyHours=timeline.get('monthly_hours'),
                readDays=timeline.get('annual_read_days'))


def checked(books,year,daily,story):
    rows,_,version = evidence(books,year,daily)
    if story['snapshot']!=version:
        return None
    def resolve(ref):
        i = ref['id']
        if type(i) is not int or not 1<=i<=len(rows):
            raise ValueError('invalid id')
        day,title,text,quote = rows[i-1]
        field = ref['field']
        original = {'thought':text,'quote':quote}[field]
        if not ref['excerpt'].strip() or ref['excerpt'] not in original:
            raise ValueError('invalid excerpt')
        return (day,title,ref['excerpt']),('我的想法' if field=='thought' else '书中划线')
    def material(block):
        if isinstance(block,str):
            return '<p>'+escape(block)+'</p>'
        return citation(*resolve(block))
    parts = [(s['heading'],''.join(material(b) for b in s['blocks'])) for s in story['sections']]
    if rows and not any(isinstance(b,dict) for s in story['sections'] for b in s['blocks']):
        raise ValueError('missing evidence')
    return dict(title=story['title'],intro=story['intro'],parts=parts,question=story['question'],
                portrait=story.get('portrait'))


def feature(r,story):
    stats = ' · '.join(f'{v:g} {label}' for v,label in metrics(r) if v is not None)
    cards = [('阅读足迹',str(r['year']),stats or '本年阅读记录','今年，你最想和谁交换一本书？')]
    if story is None:
        count = r['stats']['total_notes']
        detail = f'本地共记录 {count} 条笔记，按记录日期统计。' if count else '本地没有同期笔记记录。'
        return '年度阅读统计', detail, '本地汇总 · 不分析笔记正文', [], cards
    cards.append(('年度一问',story['title'],story['question'],'如果是你，会怎么回答？'))
    parts = list(story['parts'])
    _,social = rhythm(r,r['journal'])
    if social:
        cards.append(('阅读反差',*social))
    portrait = story.get('portrait')
    if portrait:
        cards.insert(1,('阅读画像',portrait['headline'],portrait['line'],portrait['ask']))
    return story['title'],story['intro'],'读书搭子 · AI 解读',parts,cards


def review_evidence(books,year,daily,story,review=None):
    """Run independently of the author. A changed draft invalidates the prior review."""
    import re
    import unicodedata
    rows,timeline,version = evidence(books,year,daily)
    if version!=story['snapshot']:
        return dict(state='stale',year=year)
    digest = sha256(json.dumps(story,sort_keys=True,ensure_ascii=False).encode()).hexdigest()
    issues = []
    refs = []
    sensitive = re.compile(
        r'药|血压|血糖|心率|病|癌|诊断|治疗|就医|住院|手术|症状|抑郁|焦虑症|自杀|自残|体检|医疗|失眠|成瘾|酗酒|饮酒|酒瘾|怀孕|流产|隐私|性取向|性经历|性生活|家暴|离婚|婚姻|伴侣|父母|儿子|女儿|孩子|家人|妻子|丈夫|未成年|学校|单位名称|家庭住址|住在|住址|身份证|手机号|微信号|电话|邮箱|工资|收入|房贷|负债|欠款|积蓄|存款|银行卡|账户|密码|@|https?://|(?:\d[ .-]*){7}|medication|diagnos|depression|hypertension|cancer',re.I)
    quantity = re.compile(
        r'\d|[%％]|[零〇一二两三四五六七八九十百千万半]+(?:月|日|年间|小时|分钟|秒钟|天|本书|条|次阅读|页书|成以上)|'
        r'最[多少高低长短密早晚]|第[一二三四五六七八九十]+[名位高低]|翻倍|峰值|排名|过半|占比|全[年月]之冠|创纪录|之最|仅有|第一次|唯一一次')
    certainty = re.compile(
        r'你(?:一定|显然|其实|注定|必然|肯定|内心深处|骨子里|本质上|真正想要|终于学会|潜意识|之所以|害怕|渴望|不敢|不得不|正在逃避)|'
        r'证明了?你|说明你|可见你|毫无疑问|无疑是|必然是|真正的原因|就是因为|因此你|从此你|你已经|你终于|你总是|你从来|你从未|你不再|你变得|你其实|你是一个|你是个')
    circumstance = re.compile(
        r'日程|可支配时间|整块时间|生活节奏|工作压力|通勤|加班|休假|失业|换工作|搬家|离职|升职|收入变化|夜深人静|傍晚|清晨|凌晨|夜里|深夜')
    # Images exposed outside the report must not silently duplicate private notes.
    condensed = [''.join(x.split()) for _,_,thought,quote in rows for x in (thought,quote) if x]
    def issue(path,reason):
        issues.append(dict(at=path,reason=reason))
    def inspect(path,text,verbatim=False):
        normalized = re.sub(r'[\s\u200b-\u200f\ufeff]+','',unicodedata.normalize('NFKC',text))
        if sensitive.search(normalized):
            issue(path,'涉及敏感内容，请换用不涉及私人状况的材料')
        if verbatim:
            return
        if circumstance.search(normalized):
            issue(path,'日程、场景和生活事件不能从阅读量推断。若有明确原文，仅作为引文展示')
        if path in ('title','question','intro') or path.startswith('portrait.'):
            if any(normalized[i:i+12] in text for i in range(len(normalized)-11) for text in condensed):
                issue(path,'封面或分享文案复用了私人原句，请改为独立表达')
        if quantity.search(normalized):
            issue(path,'日期、数量和排名只由程序从本地统计和引文回填，请删除手写统计')
        if certainty.search(normalized):
            issue(path,'不要把推断写成读者的动机、人格或既定变化')
        if re.search(r'[“”「」『』《》"]',text):
            issue(path,'书名、人称引语请使用结构化引文，评论用自己的话')
    for key in ('title','intro','question'):
        inspect(key,story[key])
    if 'share' in story:
        issue('share','精读版不把私人原话放入分享图片，请移除此字段')
    for i,part in enumerate(story['sections'],1):
        inspect(f'{i}.heading',part['heading'])
        support = []
        for k,block in enumerate(part['blocks'],1):
            path = f'{i}.{k}'
            if isinstance(block,str):
                inspect(path,block)
            else:
                day,title,thought,quote = rows[block['id']-1]
                inspect(path,title+' '+block['excerpt'],True)
                support.append(block['id'])
                refs.append(dict(at=path,id=block['id'],date=day,book=title[:90],field=block['field']))
        if rows and not support:
            issue(str(i),'该章缺少可核对的本年引文')
    # Only personal thoughts already cited in the reviewed text can ground a portrait.
    anchors = {r['id'] for r in refs if r['field']=='thought'}
    portrait = story.get('portrait')
    if portrait:
        ids = set(portrait['ids'])
        if not ids.issubset(anchors) or len(ids)!=len(portrait['ids']):
            issue('portrait.ids','只能使用正文里已经引用过的不同个人想法编号')
        elif len({rows[i-1][2] for i in ids})<2 or len({rows[i-1][:2] for i in ids})<2:
            issue('portrait.ids','需要不同书目或日期的不同个人想法')
        for key in ('headline','line','reflection','ask'):
            inspect('portrait.'+key,portrait[key])
        for key in ('headline','line','ask'):
            value = portrait[key]
            if any(b['excerpt'] in value for part in story['sections'] for b in part['blocks']
                   if isinstance(b,dict) and len(b['excerpt'])>=4):
                issue('portrait.'+key,'分享短评请重新表达，不能直接复用原话')
    elif len({rows[i-1][:2] for i in anchors})>=2 and len({rows[i-1][2] for i in anchors})>=2:
        issue('portrait','请从文中跨书或跨日期的个人想法提炼阅读画像')
    counts = Counter(d[:7] for d,_,x,_ in rows if x)
    if issues:
        return dict(state='revise',issues=issues[:30],year=year)
    if not review or review['draftHash']!=digest:
        return dict(state='reviewRequired',draftHash=digest,year=year,refs=refs,
                    thoughtsByMonth=counts,monthlyHours=timeline.get('monthly_hours'),
                    hint='交独立审稿人核对事实、解读和隐私。修订后须重新检查稿件。')
    if review['decision']!='approve':
        return dict(state='revise',year=year,issues=[dict(at='review',reason='审稿人要求修改')])
    return dict(state='approved',draftHash=digest)
