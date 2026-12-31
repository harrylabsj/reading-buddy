"""Private, stdin-only bridge for the packaged local expert. Never import a gateway."""
import json
import sys
from pathlib import Path


def deny_network(event, args):
    if event.startswith('socket.'):
        raise PermissionError('年鉴禁止网络访问')


sys.addaudithook(deny_network)
from collections import Counter
from src.private_output import write_private
from src.analyzer import build_rhythm
from src.render_html import render
from src.editorial import brief, checked, review_evidence
from src.sources import daily_summary, load, load_daily_reports, load_obsidian, snapshot_books


def run(req):
    year = req['year']
    bookmarks = req.get('bookmarks', [])
    synced = None
    daily = None
    if 'obsidian' in req:
        books = load_obsidian(req['obsidian'], year, req.get('progressSnapshot'))
        source = '指定的本地笔记'
        if 'progressSnapshot' in req:
            source += ' · 指定进度快照（按书名匹配）'
    elif 'input' in req:
        books = load(req['input'])
        source = '指定的本地阅读 JSON'
    else:
        books = snapshot_books(req['profile'], year, bookmarks)
        synced = req.get('syncedAt')
        source = req['source'] + (f' · 快照 {synced[:10]}' if synced else '')
        if bookmarks:
            source += f' · 含 {len(bookmarks)} 条所选共读判断'
        daily = daily_summary({
            day: dict(date=day, mins=seconds / 60, goal=seconds >= 3600,
                      cum_hours=0, cum_fin=0, cum_notes=0)
            for day, seconds in req['days'].items() if 0 <= seconds <= 86400
        })
    if 'dailyDir' in req:
        # A reader-supplied daily series takes precedence; never add overlapping hours.
        imported = load_daily_reports(req['dailyDir'], year)
        if not imported:
            raise ValueError('日报目录没有当年的有效数据')
        daily = imported
        source += ' · 指定日报'
    if daily:
        source += f' · 日统计 {daily["days_tracked"]} 天'
        source += '（部分覆盖）' if daily['partial_hours'] else '（全年覆盖）'
    annual = req.get('annualStat')
    if annual:
        if annual['year'] != year:
            raise ValueError('缓存年份不匹配')
        months = annual['monthly']
        peak = max(range(12), key=lambda i: months[i] or 0)
        daily = dict(daily or {})
        daily.update(source='annual_cache', total_hours=round(annual['totalSeconds']/3600, 1),
                     monthly_hours=[None if sec is None else round(sec/3600, 1) for sec in months],
                     peak_month=peak+1 if months[peak] else None,
                     peak_hours=round((months[peak] or 0)/3600, 1),
                     partial_hours=False, range=str(year), annual_read_days=annual['readDays'])
        source += f" · 微信读书年度统计缓存 {annual['syncedAt'][:10]}（含听书）"
        if annual['readDays'] is not None:
            source += f" · 有效阅读 {annual['readDays']} 天"
    books = [b for b in books if b.active and year - 4 <= b.year <= year]
    active = [b for b in books if b.year == year]
    if not active and not daily:
        return dict(state='empty', year=year, syncedAt=synced,
                    hint='当前来源没有该年有效阅读记录。可指定本地备份、笔记或日报，或选择读书讨论。')
    if not active:
        source += ' · 未提供同期书目'
    if not daily:
        measured = {d.date for b in active for d in b.days if d.minutes is not None}
        source += f' · 分书时长覆盖 {len(measured)} 天' if measured else ' · 时长未记录'
    source += ' · 书目和笔记仅含本地记录，不代表读完数' if annual else ' · 仅统计本地可核实记录，不代表全年或读完数'
    if 'flow' in req:
        from src.annual_flow import run_flow
        req['coverage'] = source
        stage = run_flow(req,books,daily)
        if stage is not None:
            return stage
        summary = req['analysisCoverage']
        source += f" · 本年缓存正文 {summary['entries']} 条，已逐批归类 {summary['pages']} 批"
    if 'brief' in req:
        return dict(brief(books,year,daily,req['brief']),coverage=source)
    story = None
    if 'story' in req:
        try:
            story = checked(books,year,daily,req['story'])
        except ValueError:
            return dict(state='invalidRef',year=year,hint='请从相应 id 的 thought 或 quote 复制连续原文，核对来源和分享长度。')
        if story is None:
            return dict(state='stale',year=year,hint='本地材料已变化，请重新取材。')
        gate = review_evidence(books,year,daily,req['story'],req.get('review'))
        if gate['state']!='approved':
            return gate
    if story:
        source += ' · 模型精读，原文由本机核对'
    elif not req.get('statisticsOnly'):
        raise ValueError('普通年报必须完成精读和独立审稿')
    # The expert only needs aggregate counts plus the reviewed text. Never build
    # legacy personal archives, prompts or an unreviewed narrative as a fallback.
    notes = [n for book in active for n in book.notes if n.date.startswith(f'{year}-')]
    counts = Counter(int(n.date[5:7]) for n in notes)
    thoughts = Counter(int(n.date[5:7]) for n in notes if n.thought.strip())
    journal = dict(counts=counts, monthly_thoughts=thoughts)
    if story:
        journal['story'] = story
    else:
        journal['statisticsOnly'] = True
    timing = build_rhythm(active,year,daily)
    result = dict(year=year, source=source, journal=journal, rhythm=timing,
                  stats=dict(total_books=len(active),total_notes=len(notes)))
    write_private(Path(req['out']) / f'{year}_annual_cognitive_report.html', render(result,{}))
    return dict(state='ready', analysis='model' if story else 'statistics', reviewed=bool(story),
                analysisCoverage=req.get('analysisCoverage'), year=year, syncedAt=synced, coverage=source,
                books=len(active), notes=len(notes), hours=timing['total_hours'])


if __name__ == '__main__':
    print(json.dumps(run(json.loads(sys.stdin.buffer.read())), allow_nan=False))
