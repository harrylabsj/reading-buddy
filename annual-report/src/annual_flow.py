"""Local checkpoint protocol for WorkBuddy readers, author and independent reviewer."""
import json
import os
import re
import unicodedata
from collections import Counter
from hashlib import sha256
from pathlib import Path

from .private_output import write_private
from .editorial import evidence, checked, review_evidence

PAGE = 12000
PART = 4500
FORMAT = 'semantic-v1'


def packets(rows):
    """Pack both fields completely. A very long note can span multiple pages."""
    pages, page, used = [], [], 0
    for ref, (day, title, thought, quote) in enumerate(rows, 1):
        n = max(1, (max(len(thought), len(quote)) + PART - 1) // PART)
        for part in range(n):
            lo, hi = part * PART, (part + 1) * PART
            item = [ref, day, title[:100], thought[lo:hi], quote[lo:hi]]
            if n > 1:
                item.append(f'{part+1}/{n}')
            size = len(json.dumps(item, ensure_ascii=False)) + 2
            if page and (used + size > PAGE or len(page) >= 100):
                pages.append(page)
                page, used = [], 0
            page.append(item)
            used += size
    if page:
        pages.append(page)
    return pages


def save(path, value):
    write_private(path, json.dumps(value, ensure_ascii=False))


def load(path):
    if path.is_symlink():
        raise ValueError('invalid checkpoint')
    if not path.is_file():
        return None
    try:
        return json.loads(path.read_text('utf8'))
    except (ValueError, RecursionError):
        # A truncated or malformed progress file must not block other pages.
        return None


def validate_groups(page, groups):
    """Disjoint inclusive ID ranges. No missing IDs, invented IDs or silent overlaps."""
    valid = {item[0] for item in page}
    seen, repeated = set(), set()
    for group in groups:
        ids = set()
        for span in re.split('[,，、]', group['ids']):
            match = re.fullmatch(r'\s*(\d{1,8})(?:\s*[-–]\s*(\d{1,8}))?\s*', span)
            if not match:
                return '编号请写成 1-3,5 这样的区间'
            start, end = int(match[1]), int(match[2] or match[1])
            if start > end or start not in valid or end not in valid:
                return f'本页范围不含 {span}'
            span_ids = set(range(start, end + 1))
            repeated.update(ids & span_ids)
            ids.update(span_ids)
        repeated.update(ids & seen)
        seen.update(ids)
    if repeated or valid != seen:
        return f'请修正重复编号 {sorted(repeated)}，补全遗漏编号 {sorted(valid-seen)}'
    return None


def digest(value):
    return sha256(json.dumps(value, ensure_ascii=False, sort_keys=True).encode()).hexdigest()


# Match standalone filler only. A genuine passage may discuss software testing.
FILLER = re.compile(
    r'(?:test(?:ing)?|placeholder|dummy|sample|todo|tbd|none|null|na|x|abc|asdf|'
    r'测试(?:数据|内容|文本|摘要|分组|用例)?|占位(?:符|内容|文本|数据|摘要)?|待补(?:充)?|'
    r'暂无(?:内容)?|无内容|待分析|待处理|示例|略|同上|其余|其他|本页摘要|这组材料的具体意思|另一组意思)+'
)


def content_key(text):
    return ''.join(c for c in unicodedata.normalize('NFKC', text).casefold() if c.isalpha())


def meaningful(text, minimum, maximum):
    if not isinstance(text,str) or len(text)>maximum:
        return False
    key = content_key(text)
    return (len(key)>=minimum and len(set(key))>=min(4, minimum)
            and not FILLER.fullmatch(key) and not re.fullmatch(r'(.{1,12})\1{2,}',key))


def page_issue(page, number, value):
    """Same rules for incoming data and old checkpoints, including legacy v1 pages."""
    if not isinstance(value,dict) or type(value.get('page')) is not int or value['page']!=number:
        return '页码不符或进度文件损坏'
    if not meaningful(value.get('summary'),12,320):
        return '摘要须说明本页的具体观点或情节，至少12个有效文字，不能使用测试值'
    groups = value.get('groups')
    if not isinstance(groups,list) or not 1<=len(groups)<=100:
        return '缺少有效分组'
    keys = set()
    for index,group in enumerate(groups,1):
        if not isinstance(group,dict) or not isinstance(group.get('ids'),str) or len(group['ids'])>1000:
            return f'第{index}组编号格式错误'
        minimum = 8 if len(page)>10 else 4
        if not meaningful(group.get('meaning'),minimum,300):
            return f'第{index}组须写出具体含义，至少{minimum}个有效文字，不能使用占位值'
        key = content_key(group['meaning'])
        if key in keys:
            return '不同组不能重复相同说明，请合并同义组或写明差异'
        keys.add(key)
    problem = validate_groups(page,groups)
    if problem:
        return problem
    focus = value.get('focus')
    valid = {row[0] for row in page}
    if (not isinstance(focus,list) or not 1<=len(focus)<=12
            or any(type(i) is not int or i not in valid for i in focus)):
        return 'focus 必须引用本页编号'
    return None


def run_flow(req, books, daily):
    """Return a step result, or bind the checked manuscript for normal rendering."""
    flow, year = req['flow'], req['year']
    rows, timeline, version = evidence(books, year, daily)
    pages = packets(rows)
    run = sha256(f'{FORMAT}:{req["space"]}:{year}:{version}'.encode()).hexdigest()[:20]
    if flow.get('run', run) != run:
        return dict(state='stale', year=year, hint='本地来源已变，请重新 start，不混入前一批材料。')
    root = Path(req['checkpoint']) / run
    if root.is_symlink() or root.parent.is_symlink():
        raise ValueError('invalid checkpoint')
    root.parent.mkdir(parents=True, exist_ok=True, mode=0o700)
    root.mkdir(exist_ok=True, mode=0o700)
    base = dict(run=run, year=year, pages=len(pages), entries=len(rows),
                thoughts=sum(bool(x[2]) for x in rows), highlights=sum(bool(x[3]) for x in rows))
    def reply(state, **kw):
        return dict(**base, state=state, **kw)
    def read_page(number,refresh=False):
        if not 1 <= number <= len(pages):
            return reply('invalidPage')
        page = pages[number-1]
        path = root / f'page-{number}.json'
        existing = load(path)
        issue = page_issue(page,number,existing)
        if not refresh and not issue:
            return reply('saved',page=number,reused=True)
        # A replacement receipt is tied to the specific version read by the worker.
        receipt = digest([run,number,page,existing])[:16]
        result = reply('page',page=number,columns=['id','date','book','thought','quote','part?'],
                       records=page,receipt=receipt)
        if path.exists():
            result['repair'] = issue or '已请求复读，校验通过前保留前一版'
        return result

    step = flow['step']
    if step=='read':
        return read_page(flow['page'],flow.get('refresh',False))
    if step=='save':
        number = flow['page']
        if not 1<=number<=len(pages):
            return reply('invalidPage')
        page = pages[number-1]
        path = root / f'page-{number}.json'
        old = load(path)
        valid = not page_issue(page,number,old)
        token = digest([run,number,page,old])[:16]
        candidate = {key:flow[key] for key in ('page','groups','summary','focus')}
        if flow['receipt']!=token:
            if not valid or old!=candidate:
                return reply('readAgain',page=number,hint='请重新 read 本页取得最新 receipt')
            result = reply('saved',page=number,reused=True)
        else:
            problem = page_issue(page,number,candidate)
            if problem:
                return reply('incomplete',page=number,hint=problem+'。旧记录未修改，用原 receipt 修正后重交。')
            result = reply('saved',page=number,repaired=path.exists())
            save(path,candidate)
        if 'nextPage' in flow:
            result['next'] = read_page(flow['nextPage'])
        return result

    saved = []
    todo, repair = [], []
    for i,page in enumerate(pages,1):
        path = root / f'page-{i}.json'
        value = load(path)
        if page_issue(page,i,value):
            todo.append(i)
            if path.exists():
                repair.append(i)
        saved.append(value)
    if todo:
        return reply('reading',missing=todo,repair=repair,jobs=[todo[i:i+5] for i in range(0,len(todo),5)],
                     hint='并行分派 jobs，含异常页。read 首批，save 带 nextPage，直接读 next.records。分组写作 [编号范围,具体含义]，摘要至少12字。禁止测试写入。')
    basis = digest(saved)
    fact = dict(hours=timeline.get('total_hours'),monthlyHours=timeline.get('monthly_hours'),
                readDays=timeline.get('annual_read_days'),thoughtsByMonth=Counter(d[:7] for d,_,t,_ in rows if t),
                books=sum(b.year==year and b.active for b in books))
    manuscript = root / 'draft.json'
    if step=='start':
        pending = load(manuscript)
        if isinstance(pending,dict) and pending.get('basis')==basis and pending.get('draftHash'):
            return reply('reviewRequired',draftHash=pending['draftHash'],
                         hint='交全新独立 Agent 执行 audit，不要让用户转发。')
        step = 'synthesis'
    if step=='synthesis':
        start = flow.get('offset',0)
        take = saved[start:start+30]
        if start > len(saved):
            return reply('invalidPage')
        save(root / f'summary-{start}.json',digest(take))
        return reply('writing',snapshot=version,stats=fact,coverage=req['coverage'],
                     summaries=[[x['page'],x['summary'],x['focus']] for x in take],
                     nextOffset=start+len(take) if start+len(take)<len(saved) else None)
    if step=='draft':
        for offset in range(0,len(saved),30):
            if load(root / f'summary-{offset}.json')!=digest(saved[offset:offset+30]):
                return reply('needsSynthesis',offset=offset,hint='请先用 synthesis 按 offset 读完全部摘要。')
        story = req['story']
        if story['snapshot']!=version:
            return reply('stale')
        errors = []
        for i, section in enumerate(story['sections'], 1):
            for j, block in enumerate(section['blocks'], 1):
                if isinstance(block, str):
                    continue
                idx = block['id']
                column = 2 if block['field']=='thought' else 3
                if not (1 <= idx <= len(rows)) or block['excerpt'] not in rows[idx-1][column]:
                    errors.append(dict(at=f'{i}.{j}', id=idx, field=block['field']))
        if errors:
            return reply('invalidRef', issues=errors, hint='用 brief 按 id 核对字段、标点和连续原文。')
        try:
            checked(books,year,daily,story)
        except ValueError:
            return reply('invalidRef',hint='请在章节中加入可复核的本年结构化引文。')
        gate = review_evidence(books,year,daily,story)
        if gate['state']!='reviewRequired':
            return dict(gate,run=run)
        save(manuscript,dict(story=story,draftHash=gate['draftHash'],basis=basis))
        return reply('reviewRequired',draftHash=gate['draftHash'],
                     hint='交独立 Agent 运行 audit。不要再输出稿件或让读者手工接力。')
    current = load(manuscript)
    if (not isinstance(current,dict) or current.get('basis')!=basis
            or current.get('draftHash')!=flow['draftHash'] or digest(current.get('story'))!=flow['draftHash']):
        return reply('staleDraft')
    story = current['story']
    refs = sorted({b['id'] for part in story['sections'] for b in part['blocks'] if isinstance(b,dict)})
    audit = root / ('audit-'+current['draftHash']+'.json')
    if step=='audit':
        nonce = os.urandom(10).hex()
        save(audit,dict(key=nonce,basis=basis))
        return reply('reviewing',stats=fact,story=story,refs=refs,reviewKey=nonce,
                     hint='先核对全部 refs 对应的 brief 原文。需修改时提交 draft 再 audit，否则 finish。')
    if load(audit)!=dict(key=flow['reviewKey'],basis=basis):
        return reply('needsAudit')
    if req['review']['draftHash']!=current['draftHash']:
        return reply('staleDraft')
    if req['review']['decision']!='approve':
        return reply('revise',hint='请根据退修意见重写并重新独立审稿')
    req['story'] = story
    req['analysisCoverage'] = dict(entries=len(rows),pages=len(saved),thoughts=base['thoughts'],
                                   highlights=base['highlights'])
    return None
