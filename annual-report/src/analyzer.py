"""所有媒介共用的分析结果。规则只描述记录，保留原始证据。"""
import re
from collections import Counter, defaultdict
from itertools import combinations
from .demo_data import CATALOG
from .journal import extract

TITLES = ['年度深读丰收','未完的书签匣','思想大陆漂移史','年度精神圆桌会议','三个灵魂暗号',
          '新年探索星图','新年无痛书单','WorkBuddy 新年行囊','岁末丰收分享卡']
LAYERS = ['深读厚藏','轻松伴读','新藏待启']
BRAINS = ['逻辑思辨','共情想象','审美语感','具身实证']
# 领域、词簇、审美坐标、四种训练的相对权重
PROFILES = {
 'AI与智能体': ('AI|智能体|Agent|大模型|编程|GPT|Claude|Codex|OpenClaw|龙虾|算力|深度学习|哈萨比斯|奇点|硅谷',.22,[5,1,1,3]),
 '东方智慧与修行': ('佛学|心经|金刚经|坛经|道德经|老子|易经|禅|修行|正念|冥想|克里希那穆提|杨定一|走向心|登出键|與神|灵性|静坐|人生解忧|人生之书',.86,[2,4,4,3]),
 '世界秩序与地缘': ('世界秩序|国际关系|大国|地缘|全球南方|中美|论中国|锚定中国|天下|红票|重建大陆|战略',.35,[5,2,1,3]),
 '生命与身心健康': ('呼吸|疗愈|吃出来|线粒体|慢性病|救你的命|ICU|医学|身体|健康|长寿|睡眠',.45,[3,2,1,5]),
 '经济与财富思维': ('钱从哪里来|金钱|经济|财富|投资|商业|赚钱|消费主义|新穷人|管理',.16,[5,1,1,4]),
 '微观普通人史': ('历史|地方|乡土|传记|财政|县城|大明|秦二世|三大战役|邓小平|毛泽东|太平年|卧榻|康熙|石头记|金瓶梅',.72,[3,4,2,3]),
 '亲密关系边界': ('亲密关系|心理咨询|沟通|家庭|养育|伴侣|被讨厌的勇气|爱的艺术|找个人聊聊',.48,[2,5,1,2]),
 '虚构的故乡': ('小说|科幻|推理|虚构|枷锁|1984|解忧杂货店|背叛|遥远的救世主|平面国|罐头厂|奇迹|飞鸟集|山居|阿勒泰|记一忘三二',.94,[1,5,5,1]),
 '日常美学': ('美学|散文|诗歌|艺术|随笔|咖啡|林泉|风沙星辰',.96,[1,3,5,2]),
 '认知与决策': ('判断|决策|认知|思考|心理学|时间管理|熵减|内耗|心流|学习|自我|预测|荣格',.28,[5,2,1,2]),
 '技术社会学': ('技术|科技|平台|互联网|算法|信息网络|智人之上',.38,[4,2,1,2]),
 '效率实验室': ('效率|时间管理|提效|工作台|特训营',.08,[5,1,1,3]),
 '文明长镜头': ('文明|人类|社会|轴心',.67,[3,3,2,2]),
 '自然观察': ('自然|生物|植物|野外',.58,[2,2,3,5]),
}
# 每条路线含入口、经典、交叉阅读、关联问题、近邻与对照。
ROUTES = {
 '科学哲学': ('科学究竟是什么','科学革命的结构','事实','什么证据会让你改变判断？','认知与决策','日常美学'),
 '科技史': ('从一到无穷大','技术的本质','浪潮之巅','一种工具怎样改变普通人的工作？','技术社会学','亲密关系边界'),
 '存在主义': ('存在主义是一种人道主义','西西弗神话','局外人','如果没有最优解，你还愿意选择什么？','亲密关系边界','效率实验室'),
 '自然观察': ('一平方英寸的寂静','瓦尔登湖','看不见的森林','如果亲自去看，书里的结论还成立吗？','日常美学','认知与决策'),
 '拉美叙事': ('没有人给他写信的上校','百年孤独','拉丁美洲被切开的血管','同一段历史，家族记忆会怎么讲？','虚构的故乡','微观普通人史'),
 '行为经济学': ('怪诞行为学','助推','贫穷的本质','环境怎样悄悄改写个人选择？','效率实验室','虚构的故乡'),
 '身体与劳动': ('我在北京送快递','江村经济','毫无意义的工作','一项制度落到一天的劳动里是什么样？','微观普通人史','技术社会学'),
 '随机性': ('醉汉的脚步','随机漫步的傻瓜','点球成金','把运气拿掉，这个成功故事还剩什么？','文明长镜头','效率实验室')
}
TOPICS = {
 '人能选择多少，环境又替人决定了多少？': ('选择|自由|个人|自己','困境|规则|代价|限制|成本|命令'),
 '省下来的时间，归谁所有？': ('效率|提速|工作|劳动','等待|时间|下午|闲谈|休息'),
 '凭直觉，还是等证据？': ('直觉|熟悉|相信|多数','事实|证据|误差|判断|对照'),
 '靠近一个人，是否要先划清边界？': ('关系|爱|照顾|倾听','边界|沉默|评价|解释')
}
DISSENT = r'不同意|反对|未必|不认同|凭什么|难道|可是|但是|谁规定|[?？]'


def classify(b):
    if not b.domain:
        known = next((s.split('|') for s in CATALOG.splitlines() if s.split('|')[0]==b.title),None)
        if known:
            b.domain = known[-1]
            if not b.country and b.author==known[1]:
                b.country = known[2]
        else:
            text = b.title*3+b.intro+''.join(n.quote+n.thought for n in b.notes)
            scores = Counter({k:len(re.findall(v[0],text)) for k,v in PROFILES.items()})
            b.domain = scores.most_common(1)[0][0] if sum(scores.values()) else '未分类'
    total_notes = max(len(b.notes), b.note_count)
    density = total_notes/max(1,len(b.days))
    minutes = sum(d.minutes for d in b.days if d.minutes is not None)
    night = sum(d.hour is not None and (d.hour>=22 or d.hour<5) for d in b.days)
    if b.progress is not None and b.progress<5 and total_notes<3:
        return 2
    score = density*4 + min(1,minutes/180) + min(1,len(b.days)*6/max(1,b.progress or 100))
    score -= .6*(night>len(b.days)/2 or b.audio)
    return 0 if score>=1.8 and (total_notes>=2 or minutes>=180) else 1


def museum(b):
    p = b.progress
    if 3<=p<=8:
        return '初见心动','你在开篇埋下了一颗好奇的种子，新年随时可以继续发芽。'
    if 35<=p<=55:
        return '行至半程','已经走过最精彩的半山腰，挑个清闲的周末就能再会。'
    if p>=90:
        return '静候终章','只差最后几页就圆满啦，留给新年一个漂亮的开篇仪式吧！'
    return '暂寄书签','这一页正温柔替你保管着当时的心动，想读时随时续上。'


def weight(days, notes):
    count = len({d.date for d in days})
    return round(count + 3*len(notes)/max(1,count),2)


def trend(books,year):
    months = [Counter() for _ in range(12)]
    refs = defaultdict(list)
    years = defaultdict(Counter)
    points = defaultdict(list)
    multi = any(b.year<year and (b.days or b.notes) for b in books)
    for b in books:
        if not b.active:
            continue
        for m in range(12):
            days,notes = [[d for d in arr if int(d.date[5:7])==m+1] for arr in (b.days,b.notes)]
            extra_notes = min(b.note_count, 20) if (days and not notes and b.note_count>0) else 0
            w = weight(days,notes) + (round(extra_notes*0.35, 2) if extra_notes else 0)
            if not w:
                continue
            years[b.year][b.domain] += w
            key = str(b.year) if multi else ('上半年' if m<6 else '下半年')
            points[key].append((b,w))
            if b.year==year:
                months[m][b.domain] += w
                q = max((n for n in notes if n.quote),key=lambda n:(bool(n.thought),len(n.quote)),default=None)
                fallback = f'共 {b.note_count} 条划线/想法（快照未拉全文）' if b.note_count>0 else '未留划线'
                refs[m,b.domain].append((bool(q) or b.note_count>0,w,'《'+b.title+'》 · '+(q.quote if q else fallback)))
    names = list(years[year])
    rivers = [dict(name=k,values=[round(c[k],2) for c in months],
                   tips=[max(refs[m,k],default=(0,0,''))[2] for m in range(12)]) for k in names]
    anchor = [k for k in names if all(c[k] for c in months)]
    changes = [(months[m][k]-months[m-1][k],m,k) for k in names for m in range(1,12)]
    rises = [v for v in changes if v[0]>0]
    pivot = '没有明显上升'
    if rises:
        _,m,k = max(rises)
        old = months[m-1][k]
        pivot = f'{m+1} 月，{k}'+(f'上升 {months[m][k]/old-1:.0%}' if old else '开始涌入')
        lost = [d for d in months[m-1] if not months[m][d]]
        if lost:
            pivot += '，'+lost[0]+'暂时断流'
    peaks = [(months[m][k],m,k) for k in names for m in range(1,11)
             if months[m][k]>2*max(months[m-1][k],months[m+1][k])]
    high = ['拐点月份 · '+pivot,'压舱石领域 · '+('、'.join(anchor) or '尚无全年不断流的领域'),
            '季节性冲动 · '+(f'{max(peaks)[1]+1} 月的{max(peaks)[2]}，次月迅速退潮' if peaks else '没有孤立高峰')]
    roles = []
    if multi:
        top = lambda y: {k for k,_ in years[y].most_common(3)}
        past = set().union(*(top(y) for y in range(year-4,year)))
        old = set().union(*(set(years[y]) for y in range(year-4,year)))
        for label,group in [('终身盟友',top(year)&top(year-1)&top(year-2)),('新大陆登陆',{k for k in names if k not in old and years[year][k]>=sum(years[year].values())*.1}),
                            ('远去的旧岛',past-set(names)),('再度靠岸',(top(year)&old)-top(year-1))]:
            roles.append(label+' · '+('、'.join(sorted(group)) or '暂无符合记录'))
    coords = []
    for key,items in sorted(points.items(),key=lambda x:x[0]=='下半年' if not multi else x[0]):
        total = sum(w for _,w in items)
        x = sum(w*(0 if b.fiction or b.fiction is None and b.domain=='虚构的故乡' else
                   .5 if b.fiction is None and b.domain not in PROFILES else 1) for b,w in items)
        y = sum(w*(b.aesthetic if b.aesthetic is not None else PROFILES.get(b.domain,('',.5))[1]) for b,w in items)
        coords.append([key,round(x/total*100),round(y/total*100)])
    direction = '还需要两个有记录的时期'
    if len(coords)>=2:
        a,z = coords[0],coords[-1]
        direction = a[0]+' → '+z[0]+' · '+ '、'.join(
            same if abs(z[i]-a[i])<3 else pos if z[i]>a[i] else neg
            for i,pos,neg,same in [(1,'走向现实非虚构','走向虚构想象','虚实相近'),(2,'走向审美求道','走向实用求术','求术与求道比例稳定')])
    return dict(rivers=rivers,high=high,roles=roles,coords=coords,direction=direction,
                scale='跨年大陆漂移' if multi else '上半年 vs 下半年')


def trace(b,n):
    return f'{n.date} · 《{b.title}》{b.author} '+n.chapter+(' ｜ 划线：'+n.quote if n.quote else '')+(' ｜ 我的想法：'+n.thought if n.thought else '')


def focus(b):
    times = Counter()
    for d in b.days:
        if d.chapter and d.minutes is not None:
            times[d.chapter] += d.minutes
    loc = times.most_common(1)[0] if times else None
    return '《'+b.title+'》 · '+b.domain+' · '+(f'{loc[0]}，累计 {loc[1]:.0f} 分钟' if loc else b.chapter or '未记录章节')


def roundtable(notes,active):
    groups = defaultdict(list)
    for b,n in notes:
        text = n.thought+n.quote
        if n.topic:
            groups[n.topic].append((b,n,n.stance))
        for title,(left,right) in TOPICS.items():
            if re.search(left+'|'+right,text):
                side = '乙' if re.search(right,text) else '甲'
                groups[title].append((b,n,side))
    rows = []
    for topic,items in sorted(groups.items(),key=lambda pair:-len({b.title for b,n,s in pair[1]})):
        # 每本书每种立场只保留一条有代表性的证据。
        candidates = {}
        for b,n,side in items:
            key = b.title,side
            if key not in candidates or len(n.thought)>len(candidates[key][1].thought):
                candidates[key] = b,n,side
        pairs = ((a,c) for a,c in combinations(candidates.values(),2) if a[0].title!=c[0].title)
        def rank(pair):
            (a,n,x),(b,m,y) = pair
            return (x!=y,a.domain!=b.domain,bool(n.thought)+bool(m.thought),
                    sum(bool(re.search('自由|困境|代价|规则',t.thought)) for t in (n,m)) if topic.startswith('人能') else 0,
                    len(n.thought+m.thought))
        pair = max(pairs,key=rank,default=None)
        if pair:
            a,c = pair
            rows.append([topic,trace(*a[:2]),trace(*c[:2]),'换位追问 · 两种立场各自忽略了谁？' if a[2]!=c[2] else '同向回声 · 去哪里能找到反例？'])
        if len(rows)==3:
            break
    if not rows:
        rows = [['基于书单与阅读停留章节的隐性画像']+[focus(b) for b in sorted(active,key=lambda b:-sum(d.minutes for d in b.days if d.minutes is not None))[:3]]+['哪些章节值得再读一次？']]
    return rows


def signals(notes,active):
    thoughts = [(b,n) for b,n in notes if n.thought.strip()]
    marked = [(b,n) for b,n in thoughts if n.quote]
    rare = min(marked,key=lambda p:p[1].readers if p[1].readers is not None else float('inf'),default=None)
    rebel = max(((b,n) for b,n in thoughts if re.search(DISSENT,n.thought)),
                key=lambda p:(len(re.findall(DISSENT,p[1].thought)),len(p[1].thought)),default=None)
    if not thoughts:
        timed = [b for b in active if any(d.minutes for d in b.days)]
        highlight = '阅读足迹 · '+focus(active[0]) if active else '第一章随时可以开始'
        if timed:
            highlight = '已记录时长最长 · '+focus(max(timed, key=lambda b:sum(d.minutes or 0 for d in b.days)))
        return [highlight,
                '留给下次的问题 · 有哪一页让你想多停一会儿？','年度精神影集片名',
                '《在'+('与'.join(dict.fromkeys(b.domain for b in active[:2])) or '春天')+'之间》']
    words = Counter(w for _,n in thoughts for w in set(re.findall(r'(?=([\u4e00-\u9fff]{2}))',n.thought)))
    b,n = max(thoughts,key=lambda p: sum(words[w]-1 for w in set(re.findall(r'(?=([\u4e00-\u9fff]{2}))',p[1].thought)))/max(1,len(p[1].thought))**.5)
    return ['最孤独的心动 · '+(trace(*rare)+(f'（{rare[1].readers} 人划线）' if rare[1].readers is not None else '') if rare else '每一句划下的线，都是你与书本的悄悄话'),
            '独立思考高光 · '+(trace(*rebel) if rebel else '已载入的想法中未识别出明确的反问或分歧'),
            '年度个人腰封',n.thought]


def scan(active,year,lookup):
    freq = Counter(b.domain for b in active)
    regions = Counter(b.country for b in active if b.country)
    dated = [b for b in active if b.published]
    scores = [sum(PROFILES.get(b.domain,('',0,[1]*4))[2][i] for b in active) for i in range(4)]
    radar = [round(100*s/max(1,len(active)*5)) for s in scores]
    fog = {}
    titles = {b.title for b in active}
    lookup_cache = {}
    def safe_lookup(book_title):
        if not lookup:
            return ''
        if book_title not in lookup_cache:
            try:
                lookup_cache[book_title] = ' · ' + str(lookup(book_title))
            except Exception:
                lookup_cache[book_title] = ' · 书城检索暂不可用'
        return lookup_cache[book_title]
    for area,(intro,deep,bridge,q,near,opposite) in ROUTES.items():
        if area in freq or any(area in b.title for b in active):
            continue
        anchor = max(active,key=lambda b:(b.domain==near,b.domain==opposite,len(b.notes)),default=None)
        reason = ('从《'+anchor.title+'》的「'+anchor.domain+'」换个角度。' if anchor else '从一个小问题开始。')+q
        picks = [intro,deep,bridge]
        if titles.intersection(picks):
            continue
        fog[area] = dict(reason=reason,question=q,books=['《'+t+'》'+safe_lookup(t) for t in picks],
                         near=freq[near],opposite=freq[opposite])
    near = sorted(fog,key=lambda k:-fog[k]['near'])
    opposite = sorted(fog,key=lambda k:-fog[k]['opposite'])
    known = Counter(b.domain for b in active if b.domain!='未分类')
    bias = f'{max(known.values())/sum(known.values()):.0%}' if sum(known.values())>=3 else '样本不足'
    missing = [k for k,countries in [('拉美','巴西 墨西哥 智利 哥伦比亚 阿根廷 秘鲁'),('东欧','波兰 捷克 匈牙利 罗马尼亚 乌克兰'),('中东','伊朗 以色列 土耳其 伊拉克')]
               if not set(countries.split()).intersection(regions)]
    geography = '已知国别中未见这些地区的样本：'+'、'.join(missing) if regions and missing else ''
    spacetime = (
        '时空盲区 · ' + ('、'.join(f'{k} {v} 本' for k, v in regions.most_common()) or '国别待补充') +
        f'。有年代的 {len(dated)} 本中，近十年 {sum(0<=year-b.published<10 for b in dated)} 本，距今至少五十年 {sum(year-b.published>=50 for b in dated)} 本。' + geography
        if (regions or dated) else
        '结构平衡提示 · 当前快照不含作者国别与出版年份，已按主题结构扫描你的思想版图。'
    )
    texts = ['新年近邻新域 · '+('、'.join(k for k in near if fog[k]['near']) or '你的版图已经非常开阔'),
             '跨界灵感区 · '+('、'.join(k for k in opposite if fog[k]['opposite']) or '保持多元阅读节奏')+'。本年核心领域专注度 '+bias+'——深耕让你扎实，新年顺便添一两本跨界小书会更有惊喜。',
             spacetime,
             '四脑区均衡度 · 你的阅读已经很丰盛啦，新年小建议：顺便多翻翻'+BRAINS[radar.index(min(radar))] if max(radar)>min(radar) else '四脑区均衡度 · 四维发展非常均衡，继续保持这份好节奏！']
    return dict(land=list(freq),fog={k:fog[k] for k in near},bias=bias,scan=texts,radar=radar)


TEMPLATE_META = {
    'deep': ('深度思想家', '满血 8 页 · 跨年大迁徙 × 个人原话圆桌 × 高段位拓荒'),
    'steady': ('稳定阅读者', '聚焦月度心律 × Top 5 深读 × 兴趣河流变化'),
    'story': ('故事与栖息地', '不数脱水率 · 致敬深夜陪伴与故事共振'),
    'light': ('轻盈重启', '精拆已读书目 × 明年无痛敲门砖'),
}


def detect_template(active, notes, layers, forced='auto'):
    if forced in TEMPLATE_META:
        return forced
    if len(active) < 3:
        return 'light'
    audio_or_fiction = sum(1 for b in active if b.audio or b.domain in ('虚构的故乡', '文学与个体命运'))
    total_notes = sum(max(len(b.notes), b.note_count) for b in active)
    deep_ratio = len(layers[0]) / max(1, len(active))
    if (audio_or_fiction / len(active) >= 0.65 and total_notes <= 6) or (total_notes <= 3 and deep_ratio < 0.25):
        return 'story'
    if len(active) >= 15 and (len(notes) >= 6 or total_notes >= 30):
        return 'deep'
    return 'steady'


def build_rhythm(active, year, daily=None):
    if daily and daily.get('monthly_hours'):
        return daily
    monthly_minutes = [0.0] * 12
    monthly_days = [0] * 12
    seen_days = set()
    measured_months = set()
    measured = missing = False
    for b in active:
        for d in b.days:
            if not d.date.startswith(f'{year}-'):
                continue
            m = int(d.date[5:7]) - 1
            if d.minutes is None:
                missing = True
            else:
                measured_months.add(m)
                measured = True
                monthly_minutes[m] += d.minutes
            if d.date not in seen_days:
                monthly_days[m] += 1
                seen_days.add(d.date)
    peak_m = max(range(12), key=lambda i: monthly_minutes[i])
    monthly_hours = [round(minutes / 60, 1) if i in measured_months else None
                     for i, minutes in enumerate(monthly_minutes)]
    return dict(
        source='book_days',
        days_tracked=sum(monthly_days),
        range=f'{year}-01 ~ {year}-12',
        monthly_hours=monthly_hours,
        monthly_days=monthly_days,
        monthly_goals=[0] * 12,
        total_hours=round(sum(monthly_minutes) / 60, 1) if measured else None,
        partial_hours=measured and missing,
        peak_month=peak_m + 1 if monthly_minutes[peak_m] > 0 else None,
        peak_hours=monthly_hours[peak_m] if measured else None,
        full_months=[i + 1 for i, d in enumerate(monthly_days) if d >= 25],
        cum_hours=0,
        cum_finished=0,
        finished_gain=0,
        cum_notes=0,
    )


def analyze(books,year=2026,source='本地记录',lookup=None,daily=None,template='auto',theme='watercolor',story=None):
    sample = [b for b in books if year-4<=b.year<=year]
    layers = [[] for _ in LAYERS]
    current = []
    for b in sample:
        i = classify(b)
        if b.year==year:
            current.append(b)
            layers[i].append(b.title)
    active = [b for b in current if b.active]
    light = len(active)<3
    notes = sorted(((b,n) for b in active for n in b.notes if n.thought or n.quote),key=lambda p:p[1].date)
    exhibits = []
    unfinished = [b for b in active if b.progress and b.progress<100]
    for b in sorted(unfinished,key=lambda b:b.progress):
        tag,comment = museum(b)
        exhibits.append([b.title,b.progress,b.chapter,'书签停靠处' if light else tag,
                         '想读的时候，从这一页继续。' if light else comment])
    best = max(unfinished,key=lambda b:(sum(bool(n.quote) for n in b.notes)/max(1,len(b.days)),len(b.notes)),default=None)
    recap,link = [],''
    if best:
        link = best.link if best.link.startswith('https://weread.qq.com/') else ''
        recap = [f'《{best.title}》 · {best.progress}% · {best.chapter or best.domain}',
                 '第一分钟，找回线索。'+(best.intro[:160] or '从「'+best.domain+'」回到上次停留的地方。')]
        recap += [trace(b,n) for b,n in notes if b is best][:5]
        recap += ['第二分钟，重看上次留下的疑问或停读页前两段。','第三分钟，带着“下一章会改变我的哪个判断”再读一页。']
    rate = f'{len(layers[0])/len(current):.0%}' if current else '样本不足'
    tpl = detect_template(active, notes, layers, template)
    tpl_name, tpl_desc = TEMPLATE_META[tpl]
    if not active and daily:
        lead = '这份记录只覆盖阅读时长，没有同期书目或笔记，不能据此判断读了多少本。'
    elif tpl == 'light':
        lead = f'轻盈重启模式 · 这份记录涉及 {len(active)} 本书。祝你新的一年从容开卷。'
    elif tpl == 'story':
        lead = f'记录中有 {len(current)} 本书。如果要选一页重温被好故事滋养的感觉，你会翻到哪里？'
    else:
        lead = f'本地记录涉及 {len(current)} 本书，其中 {len(layers[0])} 本按规则归入深读层；新年小建议：继续保持深耕，也留一点时间给轻松的闲书。'
    # Dated entries, not lifetime note counts. Never infer hours from note activity.
    counts = Counter(int(n.date[5:7]) for b in active for n in b.notes if n.date.startswith(f'{year}-'))
    rhythm = dict(build_rhythm(active, year, daily), monthly_notes=[counts.get(m) for m in range(1, 13)])
    close = []
    if light:
        for b in active:
            close += [focus(b), next((trace(b,n) for n in b.notes if n.thought or n.quote),'回想开篇，哪个细节还留在脑海里？'),
                      '再读一页 · 如果要向朋友解释「'+b.domain+'」，你会从哪个场景讲起？']
    marks = signals(notes,active)
    movement = trend(sample,year)
    spaces = scan(active,year,lookup)
    cards = [['年度丰收喜报','深读浓度  '+rate,'领域专注度  '+spaces['bias'],movement['direction']],
             ['个人腰封' if marks[2]=='年度个人腰封' else '精神影集',marks[3]],
             ['新年待启笺']+['《'+e[0]+'》 '+str(e[1])+'%' for e in exhibits[:3]]+
             ['岁末欢喜，新年慢慢读，每一页都算数。']]
    titles = TITLES.copy()
    if light:
        titles[1] = '书签停靠处'
    note_totals = [(b, max(len(b.notes), b.note_count)) for b in active]
    top_books = [[b.title, cnt, b.progress] for b, cnt in sorted(note_totals, key=lambda p: (p[1], p[0].progress or 0), reverse=True) if cnt > 0][:5]
    dom_counts = Counter(b.domain for b in active if b.domain and b.domain != '未分类')
    dom_total = sum(dom_counts.values()) or 1
    domain_rank = [[k, v, round(v * 100 / dom_total)] for k, v in dom_counts.most_common(6)]
    mus_counts = [[k, v] for k, v in Counter(e[3] for e in exhibits).most_common(4)]
    stats = dict(
        total_books=len(current),
        deep_books=len(layers[0]),
        # Legacy field: 100% progress snapshots, not confirmed completion dates.
        finished_books=sum(1 for b in current if b.progress == 100),
        total_notes=sum(cnt for _, cnt in note_totals),
        domain_count=len(dom_counts),
        rate_num=round(len(layers[0]) * 100 / len(current)) if current else 0,
        top_books=top_books,
        domain_rank=domain_rank,
        museum_counts=mus_counts,
    )
    return dict(journal=extract(notes,year,story),year=year,source=source,titles=titles,lead=lead,light=light,close=close,layers=layers,rate=rate,stats=stats,
                template=tpl,template_name=tpl_name,template_desc=tpl_desc,theme=theme,rhythm=rhythm,
                exhibits=exhibits,recap=recap,link=link,table=roundtable(notes,active),signals=marks,
                evidence=[trace(b,n) for b,n in notes] or [focus(b) for b in active],cards=cards,
                **movement,**spaces)
