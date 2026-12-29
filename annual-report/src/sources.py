"""多数据源统一加载与噪声清洗（Obsidian 微信读书库 / 逐日日报 / ReadingBuddy 快照 / JSON）。"""
import json
import re
from collections import defaultdict
from datetime import date, datetime, timedelta, timezone
from pathlib import Path
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError
from .models import Book, Day, Note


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


def _extract_obsidian_notes(txt, year):
    sec = re.split(r'^# 读书笔记\s*$', txt, flags=re.M)
    if len(sec) < 2:
        return []
    body = re.split(r'^# ', sec[1], flags=re.M)[0]
    notes, cur_quote, cur_thought = [], '', []
    for line in body.splitlines():
        s = line.strip()
        if not s or s.startswith('---') or s.startswith('!['):
            continue
        m_ts = re.search(r'⏱\s*(\d{4}-\d{2}-\d{2})', s)
        if m_ts:
            d = m_ts.group(1)
            th = ' '.join(cur_thought).strip()
            if th and d.startswith(f'{year}-'):
                notes.append(Note(d, cur_quote[:160], th[:220]))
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
    return notes


def load_obsidian(raw_dir, year=2026, snapshot_path=None):
    """直接解析 Obsidian 微信读书同步目录，自动清洗无效噪声书目。"""
    prog_map = {}
    if snapshot_path and Path(snapshot_path).exists():
        snap = json.loads(Path(snapshot_path).read_text('utf-8')).get('snapshot', {})
        for b in snap.get('books', []):
            t = clean_title(b.get('title', ''))
            p = b.get('progress')
            if t and p is not None and 0 <= p <= 100:
                prog_map[t] = max(prog_map.get(t, 0), int(p))

    books = []
    for f in sorted(Path(raw_dir).glob('*.md')):
        txt = f.read_text('utf-8', 'ignore')

        def get(k):
            m = re.search(rf'^{k}:\s*(.+)$', txt, re.M)
            return m.group(1).strip().strip('"').strip("'") if m else ''

        lrd = get('lastReadDate')
        if not re.match(r'^\d{4}-\d{2}-\d{2}$', lrd):
            continue
        yr = int(lrd[:4])
        if yr < year - 4 or yr > year:
            continue
        title = clean_title(get('title') or f.stem)
        author = get('author') or '佚名'
        nc = int(get('noteCount')) if get('noteCount').isdigit() else 0
        rc = int(get('reviewCount')) if get('reviewCount').isdigit() else 0
        if nc + rc == 0 and not prog_map.get(title):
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
        notes = _extract_obsidian_notes(txt, yr) if yr == year else []
        prog = prog_map.get(title)
        books.append(Book(
            title=title, year=yr, progress=prog, author=author,
            domain=domain, published=pub, note_count=nc + rc,
            days=[Day(lrd)], notes=notes, link=link,
        ))
    return books


def load_daily_reports(daily_dir, year=2026):
    """解析逐日微信读书日报目录，返回 1–12 月真实心律与累计里程碑。"""
    rows = []
    for f in sorted(Path(daily_dir).glob('*.md')):
        txt = f.read_text('utf-8', 'ignore')
        m_date = re.search(r'date:\s*"?(\d{4}-\d{2}-\d{2})"?', txt)
        if not m_date or not m_date.group(1).startswith(f'{year}-'):
            continue
        d = m_date.group(1)
        m_dur = re.search(r'(?<!累计)阅读时长：(?:(\d+)小时)?(?:(\d+)分钟)?', txt)
        mins = (int(m_dur.group(1) or 0) * 60 + int(m_dur.group(2) or 0)) if m_dur else 0
        m_goal = re.search(r'是否达到 1 小时目标：(是|否)', txt)
        m_cum_h = re.search(r'累计阅读时长：(\d+)小时(\d+)分钟', txt)
        m_cum_fin = re.search(r'累计读完：(\d+)', txt)
        m_cum_note = re.search(r'累计笔记：(\d+)', txt)
        rows.append(dict(
            date=d, mins=mins,
            goal=(m_goal.group(1) == '是') if m_goal else False,
            cum_hours=round((int(m_cum_h.group(1)) * 60 + int(m_cum_h.group(2))) / 60, 1) if m_cum_h else 0,
            cum_fin=int(m_cum_fin.group(1)) if m_cum_fin else 0,
            cum_notes=int(m_cum_note.group(1)) if m_cum_note else 0,
        ))
    if not rows:
        return None
    # 剔除首日累计基线异常值（单日 > 1440 分钟即 24 小时视为首日基线）
    monthly_minutes = [0] * 12
    monthly_days = [0] * 12
    monthly_goals = [0] * 12
    for row in rows:
        m = int(row['date'][5:7]) - 1
        if 0 < row['mins'] <= 1440:
            monthly_minutes[m] += row['mins']
            monthly_days[m] += 1
            if row['goal']:
                monthly_goals[m] += 1
    first, last = rows[0], rows[-1]
    # Derive the peak and annual total from unrounded minutes, not display values.
    peak_m = max(range(12), key=lambda i: monthly_minutes[i])
    monthly_hours = [round(minutes / 60, 1) for minutes in monthly_minutes]
    full_months = [i + 1 for i, d in enumerate(monthly_days) if d >= 28]
    return dict(
        source='daily_reports',
        days_tracked=len(rows),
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
        finished_gain=max(0, last['cum_fin'] - first['cum_fin']),
        cum_notes=last['cum_notes'],
    )


def load_snapshot(snapshot_path, year=2026):
    """加载 ReadingBuddy 本地 JSON 快照，自动剔除 0 进度且 0 划线的未翻开书架噪声。"""
    profile = json.loads(Path(snapshot_path).read_text('utf-8'))
    zone = snapshot_zone(profile)
    snap = profile.get('snapshot') or {}
    shelf = {b['id']: b for b in snap.get('books', []) if b.get('id')}
    notes_by_book = defaultdict(lambda: defaultdict(list))
    for n in snap.get('notes', []):
        bid = n.get('bookId')
        stamp = n.get('date') or ''
        if not bid or not re.fullmatch(r'\d{4}-\d{2}-\d{2}', stamp):
            continue
        try:
            note_year = date.fromisoformat(stamp).year
        except ValueError:
            continue
        if not year - 4 <= note_year <= year:
            continue
        # A book may have left the shelf while its local notes remain.
        shelf.setdefault(bid, {'title': n.get('title')})
        notes_by_book[bid][note_year].append(Note(
            stamp, (n.get('quote') or '').strip(), (n.get('thought') or '').strip(),
            chapter=(n.get('chapter') or '').strip()))

    books = []
    for bid, b in shelf.items():
        groups = notes_by_book[bid]
        ts = b.get('lastRead')
        last = datetime.fromtimestamp(ts, zone).date() if ts else None
        prog = b.get('progress')
        # Lifetime counts can establish activity but not the year of a note.
        activity = any((b.get(key) or 0) > 0 for key in
                       ('progress', 'highlightCount', 'reviewCount', 'weeklySeconds'))
        if last and year - 4 <= last.year <= year and (activity or groups):
            groups.setdefault(last.year, [])
        for record_year, notes in sorted(groups.items()):
            latest = last is not None and last.year == record_year
            books.append(Book(
                title=clean_title(b.get('title')), year=record_year,
                progress=prog if latest and prog is not None and 0 <= prog <= 100 else None,
                author=(b.get('author') or '佚名').strip() or '佚名',
                note_count=len(notes), days=[Day(last.isoformat())] if latest else [],
                notes=notes, link=b.get('deepLink') or '',
            ))
    return books
