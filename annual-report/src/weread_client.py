"""微信读书 Agent Gateway，只读。"""
import json
import re
import sys
import time
from datetime import datetime, timedelta, timezone
from urllib.error import HTTPError, URLError
from urllib.request import Request, urlopen
from .models import Book, Day, Note

URL = 'https://i.weread.qq.com/api/agent/gateway'
MAX_RESPONSE_BYTES = 25 * 1024 * 1024
MAX_PAGES = 50
DEFAULT_TZ = timezone(timedelta(hours=8))


def load(path):
    with open(path, encoding='utf-8-sig') as f:
        data = json.load(f)
    return [Book.parse(r) for r in (data['books'] if isinstance(data, dict) else data)]


def stamp(seconds, tz=DEFAULT_TZ):
    sec = seconds / 1000 if seconds > 1e12 else seconds
    return datetime.fromtimestamp(sec, tz).date().isoformat()


class Gateway:
    def __init__(self, key, tz=DEFAULT_TZ):
        self.key = key
        self.tz = tz
        self.warned = False

    def call(self, name, **kwargs):
        payload = dict(api_name=name, skill_version='1.0.7', **kwargs)
        req = Request(URL, json.dumps(payload).encode(), {
            'Authorization': 'Bearer '+self.key, 'Content-Type': 'application/json'})
        for attempt in range(3):
            try:
                with urlopen(req, timeout=30) as f:
                    raw = f.read(MAX_RESPONSE_BYTES + 1)
                    if len(raw) > MAX_RESPONSE_BYTES:
                        raise ValueError(f'微信读书 {name} 返回体过大')
                    data = json.loads(raw.decode('utf-8'))
                break
            except HTTPError as err:
                if err.code == 429 and attempt < 2:
                    retry_after = (err.headers.get('Retry-After') or '').strip() if err.headers else ''
                    try:
                        wait = min(5.0, max(1.0, float(retry_after)))
                    except ValueError:
                        wait = 1.5 * (attempt + 1)
                    time.sleep(wait)
                    continue
                if err.code >= 500 and attempt < 2:
                    time.sleep(0.5 * (2 ** attempt))
                    continue
                raise ValueError(f'微信读书 {name} 请求失败（HTTP {err.code}）') from err
            except (URLError, TimeoutError) as err:
                if attempt < 2:
                    time.sleep(0.5 * (2 ** attempt))
                    continue
                raise ValueError(f'无法连接微信读书 {name}') from err
        if not isinstance(data, dict):
            raise ValueError(f'微信读书 {name} 返回格式异常')
        if data.get('errcode', 0) not in (0, '0'):
            raise ValueError(f'微信读书 {name} 调用失败，错误码 {data["errcode"]}')
        if data.get('upgrade_info') and not self.warned:
            print('微信读书 Skill 有新版本可用。', file=sys.stderr)
            self.warned = True
        return data

    def pages(self, api, field, cursor, **params):
        seen = set()
        for _ in range(MAX_PAGES):
            data = self.call(api, count=100, **params)
            rows = data.get(field) or []
            yield from rows
            if not data.get('hasMore'):
                return
            token = data.get(cursor) if cursor == 'synckey' else (rows[-1].get('sort') if rows else None)
            if token is None or token in seen:
                raise ValueError('微信读书分页游标异常')
            seen.add(token)
            params[cursor] = token
        raise ValueError(f'微信读书 {api} 分页超过上限')

    def fetch(self, year):
        shelf = self.call('/shelf/sync')
        books = {b['bookId']: b for b in (shelf.get('books') or []) if isinstance(b, dict) and b.get('bookId')}
        notebooks = {n['bookId']: n for n in self.pages('/user/notebooks', 'books', 'lastSort') if isinstance(n, dict) and n.get('bookId')}
        for key, n in notebooks.items():
            if isinstance(n.get('book'), dict):
                books.setdefault(key, n['book'])
        result = []
        for key, b in books.items():
            info = self.call('/book/readinfo', bookId=key)
            progress = (self.call('/book/getprogress', bookId=key).get('book') or {})
            latest = progress.get('progress', info.get('readingProgress'))
            groups = {}

            def record(day):
                y = int(day[:4])
                if y not in groups:
                    groups[y] = Book(b.get('title') or '未命名书目', y, author=b.get('author') or '佚名',
                                     link=b.get('readerLink') or b.get('deepLink') or '')
                return groups[y]

            for d in ((info.get('readDetail') or {}).get('data') or []):
                if not isinstance(d, dict) or not d.get('readDate'):
                    continue
                day = stamp(d['readDate'], self.tz)
                if (d.get('readTime') or 0) > 0:
                    record(day).days.append(Day(day, d['readTime'] / 60))
            if key in notebooks or info.get('noteCount'):
                marks = self.call('/book/bookmarklist', bookId=key)
                chapters = {c['chapterUid']: c.get('title', '') for c in (marks.get('chapters') or []) if isinstance(c, dict) and 'chapterUid' in c}
                index = {}
                for m in (marks.get('updated') or []):
                    if not isinstance(m, dict) or not m.get('createTime') or not m.get('markText'):
                        continue
                    day = stamp(m['createTime'], self.tz)
                    n = Note(day, m['markText'], chapter=chapters.get(m.get('chapterUid'), ''))
                    record(day).notes.append(n)
                    index[m.get('chapterUid'), m.get('range'), n.quote] = n
                for row in self.pages('/review/list/mine', 'reviews', 'synckey', bookid=key):
                    r = (row.get('review') if isinstance(row, dict) else None) or {}
                    if not r.get('createTime') or not r.get('content'):
                        continue
                    day = stamp(r['createTime'], self.tz)
                    quote = r.get('abstract') or ''
                    n = index.get((r.get('chapterUid'), r.get('range'), quote))
                    if n and n.date == day and not n.thought:
                        n.thought = r['content']
                    else:
                        record(day).notes.append(Note(day, quote, r['content'], chapter=r.get('chapterName', '')))
                if any(n.quote and n.thought for g in groups.values() for n in g.notes):
                    popular = self.call('/book/bestbookmarks', bookId=key)
                    counts = {i['markText']: i.get('totalCount') for i in (popular.get('items') or []) if isinstance(i, dict) and i.get('markText')}
                    for g in groups.values():
                        for n in g.notes:
                            n.readers = counts.get(n.quote)
            last = progress.get('updateTime') or b.get('readUpdateTime')
            if last and latest:
                record(stamp(last, self.tz))
            in_window = {y: g for y, g in groups.items() if year - 4 <= y <= year}
            if not in_window:
                continue
            detail = self.call('/book/info', bookId=key)
            pub = re.match(r'^(\d{4})(?:\D|$)', str(detail.get('publishTime') or ''))
            max_year = max(groups)
            for y, g in in_window.items():
                g.published = int(pub[1]) if pub else 0
                g.intro = str(detail.get('category') or '') + (detail.get('intro') or '')
                if y == max_year:
                    g.progress = latest
                    uid = progress.get('chapterUid')
                    if uid:
                        catalog = self.call('/book/chapterinfo', bookId=key)
                        g.chapter = next((c.get('title', '') for c in (catalog.get('chapters') or []) if isinstance(c, dict) and c.get('chapterUid') == uid), '')
                result.append(g)
        for a in (shelf.get('albums') or []):
            if not isinstance(a, dict):
                continue
            ts = (a.get('albumInfoExtra') or {}).get('lectureReadUpdateTime')
            info = a.get('albumInfo') or {}
            if ts and info.get('name'):
                day = stamp(ts, self.tz)
                yr = int(day[:4])
                if year - 4 <= yr <= year:
                    result.append(Book(info['name'], yr, author=info.get('authorName', ''),
                                       days=[Day(day)], audio=True, intro=info.get('intro', '')))
        return result

    def lookup(self, title):
        data = self.call('/store/search', keyword=title, scope=10, context='核对年度认知年鉴拓荒书单的电子书版本和评分')
        for group in (data.get('results') or []):
            for row in (group.get('books') or []):
                b = row.get('bookInfo') or {}
                if b.get('title') != title or b.get('soldout') or not b.get('bookId'):
                    continue
                detail = self.call('/book/info', bookId=b['bookId'])
                rating = detail.get('newRating') or row.get('newRating')
                status = '有阅读入口' if detail.get('readerLink') else '已检索到，权限待核'
                return status + (f' · {rating} 分' if rating else ' · 暂无评分')
        return '首批结果未核实在架同名版本'
