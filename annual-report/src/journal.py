"""Extract a reading trail locally. Evidence and editorial prompts stay separate."""
from collections import Counter, defaultdict
from html import escape
import re

# Use repeated phrases across independent entries, never a fixed topic taxonomy.
STOP = set('问题 自己 我们 他们 一个 一种 一些 一样 什么 这个 这些 那个 那些 没有 就是 也是 还是 不是 只是 都是 如果 因为 所以 这样 可以 不能 能够 觉得 怎么 为什么 其实 是否 比如 需要 时候 看看 已经 可能 但是 只有 知道 所有 真的 以及 之后 其中 这里 那么 如何 对于 通过 一切 现在 每个 成为 存在 看到 认为 个人 事情 自己的 读书 这本 作者 一定 一个个 为了 多少 越来 非常 今天 开始 本书 感觉'.split())
EDGE = set('的了是在和与就也把被这那有着又很都而但之于个你他她它吗呢啊吧从到对将只让能不')
QUESTION = re.compile(r'[^。！？!?\n]{4,95}[？?]')
DETAIL = re.compile(r'第[一二三四五六七八九十百千万零两〇0-9]{1,6}(?:分钟|小时|天|次|步|年|秒|封信|场雨|公里|页)')
PIVOT = re.compile('原来|曾经|以前|以为|后来|却|反而|究竟|到底|难道|如果|为何|是否|为什么|怎么|能否|会不会')


def terms(text):
    for run in re.findall(r'[\u4e00-\u9fff]+|[A-Za-z]{3,24}', text[:3000]):
        if run.isascii():
            if run.lower() not in ('the','this','that','and','with','you','are','for','from','was'):
                yield run
            continue
        for width in range(2, 7):
            for i in range(len(run)-width+1):
                word = run[i:i+width]
                if word not in STOP and not EDGE.intersection(word) and len(set(word)) > 1:
                    yield word


def thread(rows, focus=""):
    hits = defaultdict(list)
    for i, (_, _, text) in enumerate(rows):
        for word in sorted(set(terms(text))):
            hits[word].append(i)
    def rank(word):
        ids = hits[word]
        books = len({rows[i][1] for i in ids})
        months = len({rows[i][0][:7] for i in ids})
        boundary = sum(bool(re.search(r'(?:^|[，。“、：的与和是把对])'+re.escape(word)+
                                      r'(?=$|[，。？、”：的在也是与和])',rows[i][2])) for i in ids)
        return (1+min(5,focus.count(word))*.45)*(months*3+books+min(len(ids),15)+boundary*2)*(1+.12*min(4,len(word)-2))
    word = max((w for w in hits if len(hits[w])>=2),key=rank,default='')
    return word,[rows[i] for i in hits.get(word,[])]


def extract(notes, year, story=None):
    dated = [(n.date,b.title,n) for b,n in notes if n.date.startswith(f'{year}-')]
    thoughts = [(day,title,n.thought.strip()) for day,title,n in dated if n.thought.strip()]
    if story:
        return dict(story=story,thoughts=thoughts,counts=Counter(int(day[5:7]) for day,_,_ in dated))
    rows = thoughts or [(day,title,n.quote.strip()) for day,title,n in dated if n.quote.strip()]
    # A copied passage cannot supply multiple independent voices.
    unique = list({row[2]:row for row in reversed(rows)}.values())[::-1]
    candidates = []
    for day,title,text in unique:
        for match in QUESTION.finditer(text):
            line = match.group().strip()
            detail = DETAIL.search(line)
            score = (5*bool(detail)+2*int(len(text)>len(line))+
                     min(3,len(PIVOT.findall(line)))+int(9<=len(line)<=55))
            candidates.append((score,day,title,line,detail.group() if detail else ''))
    _,day,title,line,detail = max(candidates,default=(0,'','','',''))
    focus = next((x for d,t,x in unique if line and d==day and t==title and line in x),'')
    word,trail = thread(unique,focus)
    if rows and not line:
        day,title,text = max(trail or unique,key=lambda row:(bool(PIVOT.search(row[2])),-abs(len(row[2])-38)))
        line = excerpt(text,word)
        focus = text
    return dict(focus=focus,keyword=word,trail=trail,anchor=(day,title,line),detail=detail,
                thoughts=thoughts,rows=rows,counts=Counter(int(day[5:7]) for day,_,_ in dated))


def excerpt(text, word):
    parts = re.split(r'(?<=[。？！!?])|\n',text)
    part = next((p.strip() for p in parts if p.strip() and word in p),text)
    if len(part)<=108:
        return part
    start = max(0,part.find(word)-38)
    return ('…' if start else '')+part[start:start+100]+('…' if len(part)>start+100 else '')


def citation(row, kind):
    day,title,line = row
    return (f'<figure><figcaption>{escape(day)}　{kind} · 《{escape(title)}》</figcaption>'
            f'<blockquote>{escape(line)}</blockquote></figure>')


def chapters(j):
    word,trail = j['keyword'],j['trail']
    date,title,line = j['anchor']
    kind = '我的想法' if j['thoughts'] else '书中划线'
    out = []
    if not j['thoughts'] and j['rows']:
        out.append(('划线重读','<p>本地只有划线。下面是书中原句，不能据此判断你是否赞同。</p>'+citation(j['anchor'],kind)))
    if trail:
        books = len({t for _,t,_ in trail})
        months = len({d[:7] for d,_,_ in trail})
        body = f'<p>{months} 个月，{books} 本书，{len(trail)} 条不同的「{kind}」都提到了「{escape(word)}」。</p>'
        # Choose non-adjacent, independently sourced passages; prefer concise claims.
        pool = [r for r in trail if line not in r[2]] or trail
        selected = []
        for _ in range(min(3,len(pool))):
            def spread(row):
                d,t,x = row
                return (t not in {v[1] for v in selected},d[:7] not in {v[0][:7] for v in selected},
                        min((abs(int(d[5:7])-int(v[0][5:7])) for v in selected),default=0)
                        + 4*int(x.startswith(word))+6*int(bool(re.match(re.escape(word)+r"(?:是|就是|本来|意味着)",x)))+2*int(8<=len(x)<=55)+int(bool(PIVOT.search(x))),-len(x))
            chosen = max(pool,key=spread)
            selected.append(chosen)
            pool.remove(chosen)
        for d,t,x in sorted(selected):
            body+=citation((d,t,excerpt(x,word)),kind)
        if j['thoughts'] and len(selected)>1:
            first,last = sorted(selected)[0],sorted(selected)[-1]
            definitions = [re.match(re.escape(word)+r'(?:就是|是)([^，。！？、；\n]{2,15})(?=[，。！？、；\n]|$)',x) for _,_,x in sorted(selected)]
            claims = [m[1] for m in definitions if m]
            if len(claims)>=2:
                body+=f'<p>同一个「{escape(word)}」，你用过两种说法，先是「{escape(claims[0])}」，后来是「{escape(claims[-1])}」。换一个说法，能解释之前解释不了的哪件事？</p>'
            elif first[0]!=last[0]:
                body+=f'<p>把 {first[0][5:].replace("-"," 月 ")} 日的这句话放回 {last[0][5:].replace("-"," 月 ")} 日的语境里，「{escape(word)}」还指同一件事吗？</p>'
        out.append((f'反复写到的「{word}」' if j['thoughts'] else f'划线里的「{word}」',body))
    return out


def dialogue(j):
    """Find independent echoes of a question in other books, preferring specific phrases."""
    date,title,line = j['anchor']
    if not j['thoughts'] or not line:
        return None
    options = []
    for w in sorted(set(terms(line))):
        if w in {'一点','一条','出来','东西','为什','为了','那个','句话','一定','其实','时候','那么','证明','我们','直接','还有','根本'}:
            continue
        matches = [(d,t,x) for d,t,x in j['thoughts'] if t!=title and w in x and line not in x and len(x)<=130]
        if matches:
            options.append((min(len(matches),8)+len(w)*2+sum(w in x for _,_,x in matches[:4]),w,matches))
    if not options:
        return None
    _,w,rows = max(options)
    before = [row for row in rows if row[0]<date]
    first = next((r for r in before if 12<=len(r[2])<=70),rows[0])
    related = set(terms(first[2])) | set(terms(line))
    related.discard(w)
    second = max((r for r in rows if r[1]!=first[1] and r[2]!=first[2] and related.intersection(terms(r[2]))),
                 key=lambda r:(r[2].count(w),bool(PIVOT.search(r[2])),-len(r[2])),default=None)
    pair = sorted([first]+([second] if second else []))
    body = ''.join(citation(row,'我的想法') for row in pair)
    question = line.endswith(('？','?'))
    body+=citation(j['anchor'],'我的追问' if question else '我的想法')
    # A claim that X requires Y can be read against a later choice between two actions.
    condition = re.search(r'(?:把|将)([^，。？！]{1,12})(?:作为|看作|当成|视作)'+re.escape(w)+r'的(?:前提|条件|标准)',first[2])
    modal = r'(非得|非要|必须|一定要|不得不|应该|只能|总得)'
    dilemma = re.search(modal+r'([^，。？！]{1,22})，(?:跟|还是|或者|和|却|又|或)?'+modal+r'([^，。？！]{1,22})',line)
    if condition and dilemma and first[0]<date:
        a,left,b,right = map(escape,dilemma.groups())
        return f'要先做到什么，才算{w}？',body+(
            f'<p>{int(first[0][5:7])} 月那句话里，你写到了「{escape(condition[1])}」这个条件。'
            f'再看这句追问，「{left}」和「{right}」看起来是两种选择，却都给「{escape(w)}」加了一个条件。</p>'
            f'<p>把「{a}」和「{b}」一起删掉，你还想怎么做？</p>')

    if second:
        shared = sorted((set(terms(first[2])) & set(terms(second[2])))-{w},key=lambda x:(-len(x),x))
        if shared:
            common = shared[0]
            if (first[2].index(w)<first[2].index(common)) != (second[2].index(w)<second[2].index(common)):
                return f'「{w}」和「{common}」换了位置',body+f'<p>在这两句笔记里，「{escape(w)}」和「{escape(common)}」出现的顺序刚好反了。把两句话分别读给今天的自己听，哪一句更接近你的经验？</p>'
    body+=f'<p>只看「{escape(w)}」这个词，容易把这些话读成同一个意思。'
    if question and date>pair[-1][0]:
        delta = (int(date[5:7])-int(pair[0][0][5:7]))
        body+=f'{"隔了"+str(delta)+"个月，" if delta else ""}你又把它写进了一句问话。最早那句话，能回答后来的疑问吗？</p>'
    else:
        body+='把这两页放在一起读，哪一句需要补上一个条件？</p>'
    return f'「{w}」的另一面',body


def monthly_plot(values, title, unit, plot_id="rhythm-svg"):
    """Pre-render the curve so restrictive HTML previews need no script to show the data."""
    peak = max(x for x in values if x is not None)
    peak_index = values.index(peak)
    path, marks = [], []
    for i, value in enumerate(values):
        x = 25 + i * 30
        caption = f'{i + 1} 月 · {value} {unit}' if value is not None else f'{i + 1} 月 · 未记录'
        dot = ''
        if value is not None:
            y = round(153 - 108 * value / (peak or 1), 2)
            cmd = 'M' if i == 0 or values[i - 1] is None else 'L'
            path.append(f'{cmd}{x} {y}')
            dot = f'<circle cx="{x}" cy="{y}" r="5"/>'
            if i == peak_index and peak:
                dot += f'<text x="{x}" y="{y - 14}" font-weight="bold">{value}</text>'
        marks.append(
            f'<g class="month-mark" tabindex="0" aria-label="{caption}">'
            f'<rect x="{x - 15}" width="30" height="185" fill="transparent"/>'
            f'<path d="M{x} 25 V153" stroke="currentColor" stroke-dasharray="2 4"/>'
            f'{dot}<text x="{x}" y="175">{i + 1}</text>'
            f'<text class="month-tip" x="190" y="16">{caption}</text></g>'
        )
    return (f'<div class="canvas-stage monthly-plot anim"><h3>{title}</h3>'
            f'<svg id="{plot_id}" viewBox="0 0 380 190" role="group" aria-label="{title}">'
            f'<path d="{" ".join(path)}" stroke="var(--curve)" stroke-width="2.5" fill="none"/>'
            f'{"".join(marks)}</svg></div>')


def thought_months(j):
    if 'monthly_thoughts' in j:
        return j['monthly_thoughts']
    return Counter(int(d[5:7]) for d,_,_ in j['thoughts'])


def data_appendix(r):
    journal = r['journal']
    notes, thoughts = journal['counts'], thought_months(journal)
    series = [
        ('hours', '阅读时长', '小时', r['rhythm']['monthly_hours']),
        ('thoughts', '个人想法', '条', [thoughts.get(i) for i in range(1,13)]),
        ('notes', '全部笔记', '条', [notes.get(i) for i in range(1,13)]),
    ]
    plots = []
    for key, title, unit, values in series:
        if any(v is not None for v in values):
            plots.append(monthly_plot(values, f'{title} · {unit}', unit, f'chart-{key}'))
    if not plots:
        return ''
    opened = ' open' if journal.get('statisticsOnly') else ''
    return (f'<details id="reading-data"{opened}><summary>阅读记录 · 月度图表与明细</summary>'
            '<small>点选月份查看数值。曲线断开表示该月缺少记录，零值会保留。</small>'
            + ''.join(plots) + monthly_table(r['rhythm']['monthly_hours'],notes,thoughts) + '</details>')


def rhythm(r,j):
    hours = r['rhythm']['monthly_hours']
    counts = j['counts']
    thoughts = thought_months(j)
    measured = [(v,i) for i,v in enumerate(hours,1) if v is not None]
    lead = ''
    heading = '有记录的月份'
    social = None
    if measured:
        peak,m = max(measured)
        heading = f'{m} 月的 {peak:g} 小时'
        if thoughts and thoughts[m]:
            n = thoughts.most_common(1)[0][0]
            if n!=m and hours[n-1] is not None and peak>hours[n-1] and thoughts[n]>thoughts[m]:
                heading = f'少读了 {peak-hours[n-1]:.1f} 小时，多写了 {thoughts[n]-thoughts[m]} 条想法'
                lead = f'{m} 月读了 {peak:g} 小时，留下 {thoughts[m]} 条想法。{n} 月读了 {hours[n-1]:g} 小时，却留下 {thoughts[n]} 条。'
                social = (heading,lead,'你最想提笔的那个月，读得最久吗？')
                for month in ((m,n) if 'thoughts' in j else ()):
                    top,num = Counter(t for d,t,_ in j['thoughts'] if int(d[5:7])==month).most_common(1)[0]
                    lead+=f'{month} 月写得最多的是《{top}》，共 {num} 条。'
    elif counts:
        m,num = counts.most_common(1)[0]
        heading = f'{m} 月留下的 {num} 条记录'
    body = f'<p>{escape(lead)}</p>' if lead else ''
    if 'thoughts' in j:
        body += monthly_table(hours,counts,thoughts)
    return (heading,body),social


def monthly_table(hours, counts, thoughts):
    peak = max((h for h in hours if h is not None), default=0)
    body='<table><thead><tr><th>月份</th><th>小时</th><th>个人想法</th><th>笔记</th></tr></thead><tbody>'
    def bar(value,maximum):
        if value is None:
            return '<td>—</td>'
        return f'<td><i style="width:{100*value/(maximum or 1):.2f}%"></i>{value:g}</td>'
    for i,h in enumerate(hours,1):
        if h is None and not counts[i]:
            continue
        body+=f'<tr><th>{i} 月</th>'+bar(h,peak)+bar(thoughts.get(i),max(thoughts.values(),default=0))+f'<td>{counts.get(i,"—")}</td></tr>'
    body+='</tbody></table><small>色条按各列最高值绘制。— 表示没有对应记录。笔记按日期统计，含想法和划线的同一条只计一次。时长含已记录的听书时间。</small>'
    return body


def returns(j):
    """When no topic recurs, compare two dates in the same book."""
    visits = defaultdict(list)
    for row in j['rows']:
        visits[row[1]].append(row)
    if not visits:
        return None
    title = max(visits,key=lambda t:len({d for d,_,_ in visits[t]}))
    entries = visits[title]
    dates = {d for d,_,_ in entries}
    if len(dates)<2:
        return None
    kind = '我的想法' if j['thoughts'] else '书中划线'
    head = f'在 {len(dates)} 个日子里，翻到同一本书'
    body = ''.join(citation((d,t,excerpt(x,'')),kind) for d,t,x in (entries[0],entries[-1]))
    return head,body+f'<p>再读《{escape(title)}》时，如果只把其中一句寄给第一次翻开它的自己，你选哪一句？</p>'


def compose(r):
    j = r['journal']
    day,book,line = j['anchor']
    word = j['keyword']
    main = chapters(j)
    echo = dialogue(j)
    if echo and not (word and echo[0]==f'「{word}」的另一面' and len(j['trail'])<=3):
        main.insert(0,echo)
    if not echo and not word:
        revisit = returns(j)
        if revisit:
            main.insert(0,revisit)
    chart,social = rhythm(r,j)
    if j['counts'] or any(h is not None for h in r['rhythm']['monthly_hours']):
        main.append(chart)
    if not book:
        book = next((t for group in r['layers'] for t in group),'')
    short = next((v.strip() for v in re.split(r'[，。！？；：、,!?\n]',line)
                  if 4<=len(v.strip())<=14 and not v.startswith(('如果','虽然','因为','但是'))),'')
    title = j['detail'] or word or short or (f'《{book}》' if book else chart[0])
    if len(title)>24:
        title = title[:23]+'…'
    source = ('我的想法' if j['thoughts'] else '书中划线')+' · '+day if line else '本地阅读记录'
    if not line:
        line = '这一年，哪些书你还会翻开？'
        if book:
            shelf = list(dict.fromkeys(t for group in r['layers'] for t in group))
            main.insert(0,('书架上的相遇','<p>'+'　'.join('《'+escape(t)+'》' for t in shelf[:8])+'</p><p>没有同期笔记正文，以上只列本地书目，不推断阅读感受。</p>'))
    cards = []
    if social:
        cards.append(('阅读反差',*social))
    if j['thoughts'] and len(line)<=104:
        prompt = '换作你，会怎么回答？' if line.endswith(('？','?')) else '哪句话让你想起了自己的这一年？'
        if j['detail'] and line.endswith(('？','?')):
            prompt = f'到了{j["detail"]}，你会怎么选？'
        if title==line:
            card_title = f'{int(day[5:7])} 月 {int(day[8:])} 日'
        else:
            card_title = title
        cards.append(('我的原话',card_title,line,prompt))
    if j['trail'] and j['thoughts']:
        cards.append(('年度关键词',word,f'翻过 {len({t for _,t,_ in j["trail"]})} 本书，我在 {len(j["trail"])} 条不同的想法里写到了「{word}」。','你这一年，反复写下的词是什么？'))
    if not social:
        stats = ' · '.join(f'{v:g} {label}' for v,label in metrics(r) if v is not None)
        cards.insert(0,('阅读足迹',str(r['year']),stats or '留下了一段阅读时光。','今年，你最想和谁交换一本书？'))
    if j['thoughts']:
        focus = j['focus']
        text = f'<p>再翻开《{escape(book)}》，先遮住 {day} 写下的想法。'
        if line.endswith(('？','?')):
            text+=f'试着用今天的经历回答这个问题。</p><blockquote>{escape(line)}</blockquote>'
        else:
            text+=f'试着为这句话找一个例外。</p><blockquote>{escape(line)}</blockquote>'
        text+='<p>再读旧笔记。哪一个具体经历，让你想改掉其中一个词？</p>'
        if focus and focus!=line:
            text+=f'<details><summary>对照当时的完整想法</summary><p class="original">{escape(focus)}</p></details>'
        main.append((f'给 {day[5:7]} 月 {day[8:]} 日的自己回一句',text))
    elif book:
        main.append(('下一次翻开这本书',f'<p>《{escape(book)}》里，有哪句话你愿意讲给朋友听？把你的理由也写在旁边。</p>'))
    return title,line,source,main,cards


def metrics(r):
    rh = r['rhythm']
    return [(v,k) for v,k in [(rh.get('total_hours'),'小时阅读'),(rh.get('annual_read_days'),'个阅读日'),
            (r['stats']['total_books'] or None,'本书有记录'),(sum(thought_months(r['journal']).values()) or None,'条个人想法')] if v is not None]


def render_journal(r,image):
    statistics = r['journal'].get('statisticsOnly', False)
    if statistics or 'story' in r['journal']:
        from .editorial import feature
        title,line,source,main,cards = feature(r,r['journal'].get('story'))
        method = '正文由 AI 选读本年材料，已完成审稿。带日期的原话由本机核对，解读仅供参考。分享图不包含笔记正文。'
    else:
        title,line,source,main,cards = compose(r)
        method = '本地规则版。相同正文只参与一次选题。重复用词不代表观点相同。'
    if statistics:
        method = '纯统计版只汇总已记录的时长、书目和笔记数量，不分析正文，不生成阅读画像。'
    heading = ''.join(f'<em>{v}</em>' if v.isdecimal() else escape(v) for v in re.split(r'([0-9]+)',title))
    stats = ''.join(f'<div><b>{v:g}</b>{k}</div>' for v,k in metrics(r))
    sections = ''.join(f'<section><small>{i:02}　/　{r["year"]}</small><h2>{escape(h)}</h2>{body}</section>'
                       for i,(h,body) in enumerate(main,1))
    if statistics or 'story' in r['journal']:
        sections += data_appendix(r)
    portrait = r['journal'].get('story',{}).get('portrait')
    if portrait:
        sections += f"""<section id="reader">
<small>{r['year']}　/　读书搭子眼中的你</small>
<h2>你是什么样的人？</h2>
<div class="inscription">{escape(portrait['headline'])}</div>
<p>{escape(portrait['line'])}</p>
<p>{escape(portrait['reflection'])}</p>
<div class="invitation">{escape(portrait['ask'])}</div>
<a href="#keepsake" id="choose-reader">预览我的阅读画像 ↓</a>
</section>"""
    choices = ''.join(f'<button type="button" aria-pressed="{str(i==0).lower()}">{escape(c[0])}</button>'
                      for i,c in enumerate(cards))
    if r['source'].startswith('演示'):
        source = '演示数据 · '+source
    share_heading = '保存阅读统计' if statistics else '哪一页最像你？'
    share_intro = '图片只显示汇总数据和提问。' if statistics else '挑一页发给朋友，看看你们会不会给出不同的答案。'
    return f'''<div id="journal">
<header><b>读书搭子</b><a href="#keepsake">选一页分享 ↗</a></header>
<div class="folio"><img alt="" id="landscape" src="data:image/png;base64,{image}">
<div><small>{r["year"]}　年度阅读手记</small><h1>{heading}</h1>
<p>{escape(line)}</p><small>{escape(source)}</small></div></div>
<div class="numbers">{stats}</div>
<article>{sections}
<section id="keepsake"><small>读书搭子　/　{r["year"]}</small><h2>{share_heading}</h2>
<p>{share_intro}</p>
<div id="editions">{choices}</div>
<canvas id="portrait" width="1080" height="1440" role="img" aria-label="分享图预览"></canvas>
<p id="page-note" aria-live="polite"></p>
<button id="save-page">保存图片</button> <button id="send-page" hidden>分享图片</button>
<small>只导出预览中的内容。完整网页含个人阅读资料，请留在本机。</small></section>
<details><summary>记录范围与解读方式</summary><p>{escape(r["source"])}</p>
<p>{method}</p></details>
</article></div>''', cards
