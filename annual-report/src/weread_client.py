"""微信读书 Agent Gateway，只读。"""
import json
import re
import sys
from datetime import datetime, timedelta, timezone
from urllib.request import Request, urlopen
from .models import Book, Day, Note

URL = 'https://i.weread.qq.com/api/agent/gateway'


def load(path):
    with open(path, encoding='utf-8-sig') as f:
        data = json.load(f)
    return [Book.parse(r) for r in (data['books'] if isinstance(data, dict) else data)]


def stamp(seconds):
    return datetime.fromtimestamp(seconds, timezone(timedelta(hours=8))).date().isoformat()


class Gateway:
    def __init__(self, key):
        self.key = key
        self.warned = False

    def call(self, name, **kwargs):
        payload = dict(api_name=name, skill_version='1.0.7', **kwargs)
        req = Request(URL, json.dumps(payload).encode(), {
            'Authorization': 'Bearer '+self.key, 'Content-Type': 'application/json'})
        with urlopen(req, timeout=30) as f:
            data = json.load(f)
        if data.get('errcode', 0) not in (0, '0'):
            raise ValueError(f'微信读书 {name} 调用失败，错误码 {data["errcode"]}')
        if data.get('upgrade_info') and not self.warned:
            print('微信读书 Skill 有新版本可用。', file=sys.stderr)
            self.warned = True
        return data

    def pages(self, api, field, cursor, **params):
        seen = set()
        while True:
            data = self.call(api, count=100, **params)
            rows = data.get(field, [])
            yield from rows
            if not data.get('hasMore'):
                break
            token = data.get(cursor) if cursor=='synckey' else rows[-1].get('sort') if rows else None
            if token is None or token in seen:
                raise ValueError('微信读书分页游标异常')
            seen.add(token)
            params[cursor] = token

    def fetch(self, year):
        shelf = self.call('/shelf/sync')
        books = {b['bookId']: b for b in shelf.get('books', [])}
        notebooks = {n['bookId']: n for n in self.pages('/user/notebooks','books','lastSort')}
        for key,n in notebooks.items():
            books.setdefault(key,n['book'])
        result = []
        for key,b in books.items():
            info = self.call('/book/readinfo',bookId=key)
            progress = self.call('/book/getprogress',bookId=key).get('book',{})
            latest = progress.get('progress',info.get('readingProgress'))
            groups = {}
            def record(day):
                y = int(day[:4])
                if y not in groups:
                    groups[y] = Book(b['title'],y,author=b.get('author') or '佚名',
                                     link=b.get('readerLink') or b.get('deepLink') or '')
                return groups[y]
            for d in (info.get('readDetail') or {}).get('data',[]):
                day = stamp(d['readDate'])
                if d['readTime'] > 0:
                    record(day).days.append(Day(day,d['readTime']/60))
            if key in notebooks or info.get('noteCount'):
                marks = self.call('/book/bookmarklist',bookId=key)
                chapters = {c['chapterUid']:c['title'] for c in marks.get('chapters',[])}
                index = {}
                for m in marks.get('updated',[]):
                    day = stamp(m['createTime'])
                    n = Note(day,m['markText'],chapter=chapters.get(m.get('chapterUid'),''))
                    record(day).notes.append(n)
                    index[m.get('chapterUid'),m.get('range'),n.quote] = n
                for row in self.pages('/review/list/mine','reviews','synckey',bookid=key):
                    r = row['review']
                    day = stamp(r['createTime'])
                    quote = r.get('abstract') or ''
                    n = index.get((r.get('chapterUid'),r.get('range'),quote))
                    if n and n.date==day and not n.thought:
                        n.thought = r['content']
                    else:
                        record(day).notes.append(Note(day,quote,r['content'],chapter=r.get('chapterName','')))
                if any(n.quote and n.thought for g in groups.values() for n in g.notes):
                    popular = self.call('/book/bestbookmarks',bookId=key)
                    counts = {i['markText']:i['totalCount'] for i in popular.get('items',[])}
                    for g in groups.values():
                        for n in g.notes:
                            n.readers = counts.get(n.quote)
            last = progress.get('updateTime') or b.get('readUpdateTime')
            if last and latest:
                record(stamp(last))
            if latest == 0 and year==datetime.now().year:
                record(f'{year}-01-01')
            if not groups:
                continue
            detail = self.call('/book/info',bookId=key)
            pub = re.match(r'^(\d{4})(?:\D|$)',str(detail.get('publishTime','')))
            for y,g in groups.items():
                g.published = int(pub[1]) if pub else 0
                g.intro = str(detail.get('category','')) + (detail.get('intro') or '')
                if y==max(groups):
                    g.progress = latest
                    uid = progress.get('chapterUid')
                    if uid:
                        catalog = self.call('/book/chapterinfo',bookId=key)
                        g.chapter = next((c['title'] for c in catalog.get('chapters',[]) if c['chapterUid']==uid),'')
                if y<=year:
                    result.append(g)
        for a in shelf.get('albums',[]):
            ts = a.get('albumInfoExtra',{}).get('lectureReadUpdateTime')
            if ts and int(stamp(ts)[:4])<=year:
                info = a['albumInfo']
                result.append(Book(info['name'],int(stamp(ts)[:4]),author=info.get('authorName',''),
                                   days=[Day(stamp(ts))],audio=True,intro=info.get('intro','')))
        return result

    def lookup(self,title):
        data = self.call('/store/search',keyword=title,scope=10,context='核对年度认知年鉴拓荒书单的电子书版本和评分')
        for group in data.get('results',[]):
            for row in group.get('books',[]):
                b = row.get('bookInfo',{})
                if b.get('title')!=title or b.get('soldout') or not b.get('bookId'):
                    continue
                detail = self.call('/book/info',bookId=b['bookId'])
                rating = detail.get('newRating') or row.get('newRating')
                status = '有阅读入口' if detail.get('readerLink') else '已检索到，权限待核'
                return status + (f' · {rating} 分' if rating else ' · 暂无评分')
        return '首批结果未核实在架同名版本'
