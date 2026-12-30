"""多数据源统一加载与噪声清洗（Obsidian 微信读书库 / 逐日日报 / ReadingBuddy 快照 / JSON）。"""
from calendar import isleap
import json
import re
from collections import defaultdict
from datetime import date, datetime, timedelta, timezone
from pathlib import Path
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError
from .models import Book, Day, Note


def load(path):
    with open(path, encoding='utf-8-sig') as f:
        data = json.load(f)
    return [Book.parse(r) for r in (data['books'] if isinstance(data, dict) else data)]


def snapshot_zone(profile):
    name = (profile.get('settings') or {}).get('timeZone', 'Asia/Shanghai')
    if name == 'UTC':
        return timezone.utc
    try:
        return ZoneInfo(name)
    except (ZoneInfoNotFoundError, ValueError, TypeError) as exc:
        # Preserve the original Beijing default on systems without an IANA database.
        if name == 'Asia/Shanghai':
            return timezone(timedelta(hours=8))
        raise ValueError('无法读取快照时区，请检查 settings.timeZone 和系统时区数据库。') from exc


def clean_title(raw):
    t = re.sub(r'\s*\((?:Z-Library|z-lib\.org|epubee\.com)\)\s*$', '', raw or '', flags=re.I).strip()
    t = re.sub(r'\s+1$', '', t).strip()
    return t or raw or '未命名书目'


def map_domain(cat, title):
    c = (cat or '').strip()
    t = title or ''
    if re.search(r'AI|智能体|Agent|大模型|编程|GPT|Claude|Codex|OpenClaw|深度学习|哈萨比斯|计算机', c + t, re.I):
        return 'AI与智能体'
    if re.search(r'哲学宗教|佛学|心经|金刚经|坛经|道德经|老子|易经|禅|克里希那穆提|杨定一|走向心|正念|冥想|人生解忧|人生之书|人生不必太用力|與神', c + t):
        return '东方智慧与修行'
    if re.search(r'政治军事|世界秩序|国际关系|大国|地缘|论中国|天下|锚定中国|全球南方|重建大陆', c + t):
        return '世界秩序与地缘'
    if re.search(r'医学健康|呼吸|疗愈|吃出来|线粒体|慢性病|救你的命|ICU|睡眠', c + t):
        return '生命与身心健康'
    if re.search(r'经济理财|钱从哪里来|金钱|财富|投资|商业|管理|消费主义', c + t):
        return '经济与财富思维'
    if re.search(r'历史|轴心文明|文明|产业与文明|大明|康熙|秦二世|三大战役|邓小平|毛泽东', c + t):
        return '文明与历史'
    if re.search(r'文学|精品小说|散文|诗歌|枷锁|飞鸟集|记一忘三二|阿勒泰|1984|遥远的救世主|背叛', c + t):
        return '文学与个体命运'
    if re.search(r'心理|个人成长|认知|决策|思考|自我|荣格|刘擎', c + t):
        return '心理与自我认知'
    if re.search(r'社会文化', c):
        return '文明与历史'
    return ''


def _valid_iso_day(text):
    if not isinstance(text, str) or not re.fullmatch(r'\d{4}-\d{2}-\d{2}', text):
        return None
    try:
        return date.fromisoformat(text)
    except ValueError:
        return None


def _frontmatter(txt):
    m = re.match(r'^---\s*\n(.*?)\n---\s*(?:\n|$)', txt, re.S)
    if m:
        return m.group(1)
    return '\n'.join(txt.splitlines()[:40])


def _extract_obsidian_notes(txt, min_year, max_year):
    sec = re.split(r'^# 读书笔记\s*$', txt, flags=re.M)
    if len(sec) < 2:
        return defaultdict(list)
    body = re.split(r'^# ', sec[1], flags=re.M)[0]
    by_year = defaultdict(list)
    cur_quote, cur_thought = '', []
    for line in body.splitlines():
        s = line.strip()
        if not s or s.startswith('---') or s.startswith('!['):
            continue
        m_ts = re.search(r'⏱\s*(\d{4}-\d{2}-\d{2})', s)
        if m_ts:
            parsed = _valid_iso_day(m_ts.group(1))
            th = ' '.join(cur_thought).strip()
            if parsed and min_year <= parsed.year <= max_year and (th or cur_quote):
                by_year[parsed.year].append(Note(parsed.isoformat(), cur_quote[:160], th[:220]))
            cur_quote = ''
            cur_thought = []
            continue
        if s.startswith('>'):
            q = re.sub(r'^>+\s*', '', s).strip()
            q = re.sub(r'\s*\^[A-Za-z0-9_-]+$', '', q).strip()
            if q and not q.startswith('[!'):
                cur_quote = q
        elif not s.startswith('#'):
            cl = re.sub(r'^[-*💭✍️📝\s]+', '', s)
            cl = re.sub(r'\s*\^[A-Za-z0-9_-]+$', '', cl).strip()
            if cl and len(cl) >= 6:
                cur_thought.append(cl)
    return by_year


def load_obsidian(raw_dir, year=2026, snapshot_path=None):
    """直接解析 Obsidian 微信读书同步目录，自动清洗无效噪声书目。"""
    prog_map = {}
    if snapshot_path and Path(snapshot_path).exists():
        raw_snap = json.loads(Path(snapshot_path).read_text('utf-8-sig'))
        snap = (raw_snap.get('snapshot') or {}) if isinstance(raw_snap, dict) else {}
        for b in (snap.get('books') or []):
            if not isinstance(b, dict):
                continue
            t = clean_title(b.get('title', ''))
            p = b.get('progress')
            if t and isinstance(p, int) and not isinstance(p, bool) and 0 <= p <= 100:
                prog_map[t] = max(prog_map.get(t, 0), p)

    merged = {}
    for f in sorted(Path(raw_dir).glob('*.md')):
        if f.is_symlink() or not f.is_file():
            continue
        txt = f.read_text('utf-8', 'ignore')
        head = _frontmatter(txt)

        def get(k):
            m = re.search(rf'^{k}:\s*(.+)$', head, re.M)
            return m.group(1).strip().strip('"').strip("'") if m else ''

        lrd = _valid_iso_day(get('lastReadDate'))
        title = clean_title(get('title') or f.stem)
        author = get('author') or '佚名'
        nc = int(get('noteCount')) if get('noteCount').isdigit() else 0
        rc = int(get('reviewCount')) if get('reviewCount').isdigit() else 0
        notes_by_year = _extract_obsidian_notes(txt, year - 4, year)
        has_last = lrd is not None and year - 4 <= lrd.year <= year
        if not has_last and not notes_by_year:
            continue
        if nc + rc == 0 and not prog_map.get(title) and not notes_by_year:
            continue
        m_cat = re.search(r'分类：\s*([^\n>]+)', txt)
        cat = m_cat.group(1).strip() if m_cat else ''
        if cat.startswith('出版社') or cat.startswith('-'):
            cat = ''
        m_pub = re.search(r'出版时间：\s*(\d{4})', txt)
        pub = int(m_pub.group(1)) if m_pub else 0
        m_link = re.search(r'PC地址：(https://weread\.qq\.com/\S+)', txt)
        link = m_link.group(1).strip() if m_link else ''
        domain = map_domain(cat, title)
        target_years = set(notes_by_year.keys())
        if has_last:
            target_years.add(lrd.year)
        for yr in sorted(target_years):
            is_latest = has_last and lrd.year == yr
            yr_notes = notes_by_year.get(yr, [])
            prog = prog_map.get(title) if is_latest else None
            key = (title, yr)
            existing = merged.get(key)
            if existing:
                if prog is not None:
                    existing.progress = max(existing.progress or 0, prog)
                if is_latest and not any(d.date == lrd.isoformat() for d in existing.days):
                    existing.days.append(Day(lrd.isoformat()))
                existing.notes.extend(yr_notes)
                if not existing.link and link:
                    existing.link = link
            else:
                merged[key] = Book(
                    title=title, year=yr, progress=prog, author=author,
                    domain=domain, published=pub,
                    days=[Day(lrd.isoformat())] if is_latest else [], notes=list(yr_notes), link=link,
                )
    # Frontmatter counts cover the whole book, not the selected year.
    for book in merged.values():
        book.note_count = len(book.notes)
    return list(merged.values())


def load_daily_reports(daily_dir, year=2026):
    """解析逐日微信读书日报目录，返回 1–12 月真实心律与累计里程碑。"""
    by_date = {}
    for f in sorted(Path(daily_dir).glob('*.md')):
        if f.is_symlink() or not f.is_file():
            continue
        txt = f.read_text('utf-8', 'ignore')
        m_date = re.search(r'date:\s*"?(\d{4}-\d{2}-\d{2})"?', txt)
        parsed = _valid_iso_day(m_date.group(1)) if m_date else None
        if not parsed or parsed.year != year:
            continue
        d = parsed.isoformat()
        m_dur = re.search(r'(?<!累计)阅读时长：[ \t]*(?:(\d+)小时)?[ \t]*(?:(\d+)分钟)?', txt)
        if not m_dur or not any(m_dur.groups()):
            continue
        mins = (int(m_dur.group(1) or 0) * 60 + int(m_dur.group(2) or 0))
        if mins > 1440:
            continue
        m_goal = re.search(r'是否达到 1 小时目标：(是|否)', txt)
        m_cum_h = re.search(r'累计阅读时长：(?:(\d+)小时)?(?:(\d+)分钟)?', txt)
        cum_mins = (int(m_cum_h.group(1) or 0) * 60 + int(m_cum_h.group(2) or 0)) if (m_cum_h and (m_cum_h.group(1) or m_cum_h.group(2))) else 0
        m_cum_fin = re.search(r'累计读完：(\d+)', txt)
        m_cum_note = re.search(r'累计笔记：(\d+)', txt)
        row = dict(
            date=d, mins=mins,
            goal=(m_goal.group(1) == '是') if m_goal else False,
            cum_hours=round(cum_mins / 60, 1),
            cum_fin=int(m_cum_fin.group(1)) if m_cum_fin else None,
            cum_notes=int(m_cum_note.group(1)) if m_cum_note else None,
        )
        prev = by_date.get(d)
        if not prev or row['mins'] >= prev['mins']:
            by_date[d] = row
    return daily_summary(by_date)


def daily_summary(by_date):
    if not by_date:
        return None
    rows = [by_date[k] for k in sorted(by_date)]
    measured_months = {int(row['date'][5:7]) for row in rows}
    monthly_minutes = [0] * 12
    monthly_days = [0] * 12
    monthly_goals = [0] * 12
    for row in rows:
        m = int(row['date'][5:7]) - 1
        if row['mins'] > 0:
            monthly_minutes[m] += row['mins']
            monthly_days[m] += int(row['mins'] >= 1)
            if row['goal']:
                monthly_goals[m] += 1
    first, last = rows[0], rows[-1]
    # Derive the peak and annual total from unrounded minutes, not display values.
    peak_m = max(range(12), key=lambda i: monthly_minutes[i])
    monthly_hours = [round(minutes / 60, 1) if i in measured_months else None
                     for i, minutes in enumerate(monthly_minutes, 1)]
    full_months = [i + 1 for i, d in enumerate(monthly_days) if d >= 28]
    return dict(
        source='daily_reports',
        days_tracked=len(rows),
        partial_hours=len(rows) < 365 + isleap(int(first['date'][:4])),
        range=f'{first["date"]} ~ {last["date"]}',
        monthly_hours=monthly_hours,
        monthly_days=monthly_days,
        monthly_goals=monthly_goals,
        total_hours=round(sum(monthly_minutes) / 60, 1),
        peak_month=peak_m + 1 if monthly_minutes[peak_m] > 0 else None,
        peak_hours=monthly_hours[peak_m],
        full_months=full_months,
        cum_hours=last['cum_hours'],
        cum_finished=last['cum_fin'],
        finished_gain=(last['cum_fin'] - first['cum_fin'] if len(rows) > 1
                       and None not in (first['cum_fin'], last['cum_fin']) else None),
        cum_notes=last['cum_notes'],
    )


def load_snapshot(snapshot_path, year=2026):
    """加载 ReadingBuddy 本地 JSON 快照，自动剔除 0 进度且 0 划线的未翻开书架噪声。"""
    return snapshot_books(json.loads(Path(snapshot_path).read_text('utf-8-sig')), year)


def snapshot_books(profile, year, bookmarks=()):
    if not isinstance(profile, dict):
        raise ValueError('快照文件根节点必须是 JSON 对象')
    zone = snapshot_zone(profile)
    snap = profile.get('snapshot') or {}
    if not isinstance(snap, dict):
        snap = {}
    shelf = {b['id']: b for b in (snap.get('books') or []) if isinstance(b, dict) and b.get('id')}
    notes_by_book = defaultdict(lambda: defaultdict(list))
    for n in (snap.get('notes') or []):
        if not isinstance(n, dict):
            continue
        bid = n.get('bookId')
        parsed = _valid_iso_day(n.get('date') or '')
        if not bid or not parsed:
            continue
        note_year = parsed.year
        if not year - 4 <= note_year <= year:
            continue
        # A book may have left the shelf while its local notes remain.
        shelf.setdefault(bid, {'title': n.get('title')})
        notes_by_book[bid][note_year].append(Note(
            parsed.isoformat(), (n.get('quote') or '').strip(), (n.get('thought') or '').strip(),
            chapter=(n.get('chapter') or '').strip()))

    # A selected co-reading judgment is not another copy of the original highlight.
    for row in bookmarks:
        bid = row['key'].removeprefix('weread-')
        shelf.setdefault(bid, {'title': row['title']})
        notes_by_book[bid][year].append(Note(row['date'], thought=row['judgment'],
                                             chapter='共读书签 · ' + row['question']))
    books = []
    for bid, b in shelf.items():
        groups = notes_by_book[bid]
        ts = b.get('lastRead')
        last = None
        if isinstance(ts, (int, float)) and not isinstance(ts, bool) and ts > 0:
            sec = ts / 1000 if ts > 1e12 else ts
            try:
                last = datetime.fromtimestamp(sec, zone).date()
            except (OverflowError, OSError, ValueError):
                last = None
        prog = b.get('progress')
        valid_prog = prog if isinstance(prog, int) and not isinstance(prog, bool) and 0 <= prog <= 100 else None
        # Lifetime counts can establish activity but not the year of a note.
        activity = any((b.get(key) or 0) > 0 for key in
                       ('progress', 'highlightCount', 'reviewCount', 'weeklySeconds'))
        if last and year - 4 <= last.year <= year and (activity or groups):
            groups.setdefault(last.year, [])
        for record_year, notes in sorted(groups.items()):
            latest = last is not None and last.year == record_year
            books.append(Book(
                title=clean_title(b.get('title')), year=record_year,
                progress=valid_prog if latest else None,
                author=(b.get('author') or '佚名').strip() or '佚名',
                note_count=len(notes), days=[Day(last.isoformat())] if latest else [],
                notes=notes, link=b.get('deepLink') or '',
            ))
    return books
