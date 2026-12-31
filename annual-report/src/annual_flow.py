"""Local checkpoint protocol for WorkBuddy readers, author and independent reviewer."""
import json
import os
import re
from collections import Counter
from hashlib import sha256
from pathlib import Path
from tempfile import NamedTemporaryFile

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
    with NamedTemporaryFile('w', encoding='utf8', dir=path.parent, delete=False) as f:
        json.dump(value, f, ensure_ascii=False)
    try:
        os.replace(f.name, path)
    finally:
        Path(f.name).unlink(missing_ok=True)


def load(path):
    if path.is_symlink():
        raise ValueError('invalid checkpoint')
    return json.loads(path.read_text('utf8')) if path.is_file() else None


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


def run_flow(req, books, daily):
    """Return a step result, or bind the checked manuscript for normal rendering."""
    flow, year = req['flow'], req['year']
    rows, timeline, version = evidence(books, year, daily)
    pages = packets(rows)
    run = sha256(f'{FORMAT}:{req["space"]}:{year}:{version}'.encode()).hexdigest()[:20]
    if flow.get('run', run) != run:
        return dict(state='stale', year=year, hint='本地来源已变，请重新 start，不混入前一批材料。')
    root = Path(req['checkpoint']) / run
    root.mkdir(parents=True, exist_ok=True, mode=0o700)
    if root.is_symlink() or root.parent.is_symlink():
        raise ValueError('invalid checkpoint')
    base = dict(run=run, year=year, pages=len(pages), entries=len(rows),
                thoughts=sum(bool(x[2]) for x in rows), highlights=sum(bool(x[3]) for x in rows))
    def reply(state, **kw):
        return dict(**base, state=state, **kw)
    step = flow['step']
    if step in ('read','save'):
        number = flow['page']
        if not 1 <= number <= len(pages):
            return reply('invalidPage')
        page = pages[number-1]
        path = root / f'page-{number}.json'
        existing = load(path)
        if existing:
            return reply('saved', page=number, reused=True)
        token = sha256(json.dumps([run,number,page],ensure_ascii=False).encode()).hexdigest()[:16]
        if step == 'read':
            return reply('page', page=number, columns=['id','date','book','thought','quote','part?'],
                         records=page, receipt=token)
        if flow['receipt']!=token:
            return reply('readAgain',page=number)
        problem = validate_groups(page,flow['groups'])
        if problem:
            return reply('incomplete',page=number,hint=problem)
        if any(i not in {row[0] for row in page} for i in flow['focus']):
            return reply('incomplete',page=number,hint='focus 必须引用本页编号')
        save(path,dict(page=number,groups=flow['groups'],summary=flow['summary'],focus=flow['focus']))
        return reply('saved',page=number)
    saved = [load(root / f'page-{i+1}.json') for i in range(len(pages))]
    todo = [i for i,v in enumerate(saved,1) if not v]
    if todo:
        return reply('reading',missing=todo, jobs=[todo[i:i+5] for i in range(0,len(todo),5)],
                     hint='调用 WorkBuddy Agent 按 jobs 分派独立精读任务，逐页 read → save。所有任务结束重新 start。')
    fact = dict(hours=timeline.get('total_hours'),monthlyHours=timeline.get('monthly_hours'),
                readDays=timeline.get('annual_read_days'),thoughtsByMonth=Counter(d[:7] for d,_,t,_ in rows if t),
                books=sum(b.year==year and b.active for b in books))
    manuscript = root / 'draft.json'
    if step=='start':
        pending = load(manuscript)
        if pending:
            return reply('reviewRequired',draftHash=pending['draftHash'],
                         hint='交全新独立 Agent 执行 audit，不要让用户转发。')
        step = 'synthesis'
    if step=='synthesis':
        start = flow.get('offset',0)
        take = saved[start:start+30]
        if start > len(saved):
            return reply('invalidPage')
        save(root / f'summary-{start}.json',len(take))
        return reply('writing',snapshot=version,stats=fact,coverage=req['coverage'],
                     summaries=[[x['page'],x['summary'],x['focus']] for x in take],
                     nextOffset=start+len(take) if start+len(take)<len(saved) else None)
    if step=='draft':
        for offset in range(0,len(saved),30):
            if load(root / f'summary-{offset}.json')!=min(30,len(saved)-offset):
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
        save(manuscript,dict(story=story,draftHash=gate['draftHash']))
        return reply('reviewRequired',draftHash=gate['draftHash'],
                     hint='交独立 Agent 运行 audit。不要再输出稿件或让读者手工接力。')
    current = load(manuscript)
    if not current or current['draftHash']!=flow['draftHash']:
        return reply('staleDraft')
    story = current['story']
    refs = sorted({b['id'] for part in story['sections'] for b in part['blocks'] if isinstance(b,dict)})
    audit = root / ('audit-'+current['draftHash']+'.json')
    if step=='audit':
        nonce = os.urandom(10).hex()
        save(audit,nonce)
        return reply('reviewing',stats=fact,story=story,refs=refs,reviewKey=nonce,
                     hint='先核对全部 refs 对应的 brief 原文。需修改时提交 draft 再 audit，否则 finish。')
    if load(audit)!=flow['reviewKey']:
        return reply('needsAudit')
    if req['review']['draftHash']!=current['draftHash']:
        return reply('staleDraft')
    if req['review']['decision']!='approve':
        return reply('revise',hint='请根据退修意见重写并重新独立审稿')
    req['story'] = story
    req['analysisCoverage'] = dict(entries=len(rows),pages=len(saved),thoughts=base['thoughts'],
                                   highlights=base['highlights'])
    return None
