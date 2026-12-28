"""仅用标准库。接口测试不触碰用户账户。"""
import json
import re
from dataclasses import asdict
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest import TestCase
from unittest.mock import patch, MagicMock

from generate_report import generate
from src.analyzer import analyze, TITLES, museum
from src.demo_data import demo
from src.models import Book, Day, Note
from src.weread_client import load, Gateway, URL


class Pipeline(TestCase):
    def setUp(self):
        folder = TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.out = Path(folder.name)
        self.books = [b for b in demo() if b.year==2026]

    def run_report(self,books,year=2026):
        r = generate(books,year,self.out)
        files = [p for p in self.out.rglob('*') if p.is_file()]
        self.assertEqual(len(files),5)
        self.html = (self.out/f'{year}_annual_cognitive_report.html').read_text()
        self.md = (self.out/f'{year}_annual_cognitive_report.md').read_text()
        for i,title in enumerate(r['titles'],1):
            self.assertIn(f'## {i:02} {title}',self.md)
            self.assertIn(f'<i>{i:02}</i>{title}',self.html)
        for p in files:
            content = re.sub(r'<script>.*?</script>|data:image/png;base64,[^"]+', '', p.read_text(), flags=re.S)
            self.assertNotRegex(content,r'待填充|TODO|Traceback|undefined|NaN|占位符')
        self.assertNotIn('<script src',self.html)
        self.assertIn('data:image/png;base64,',self.html)
        return r

    def test_demo(self):
        r = self.run_report(demo())
        self.assertEqual(TITLES,r['titles'])
        self.assertEqual(len(r['coords']),4)
        self.assertGreaterEqual(len(set(b.title for b in demo())),30)
        self.assertTrue(all(len(s['values'])==12 for s in r['rivers']))
        self.assertTrue(all(r['layers']))
        self.assertIn('置身事内',r['recap'][0])
        self.assertIn('独立思考高光',r['signals'][1])
        self.assertEqual(len(r['table']),3)
        self.assertIn(r['signals'][3],[n.thought for b in self.books for n in b.notes])
        self.assertEqual(len(r['cards']),3)
        for file in ('2026_second_brain','2026_cognitive_twin_prompt','2027_q1_reading_plan'):
            self.assertTrue((self.out/'assets'/f'{file}.md').stat().st_size>100)

    def test_single_year(self):
        r = self.run_report(self.books)
        self.assertIn('上半年 vs 下半年',self.html)
        self.assertNotIn('跨年大陆漂移',self.md)
        self.assertEqual([c[0] for c in r['coords']],['上半年','下半年'])

    def test_silent(self):
        for b in self.books:
            b.notes.clear()
        self.run_report(self.books)
        for doc in [self.html,self.md]:
            self.assertIn('隐性画像',doc)
            self.assertIn('年度精神影集片名',doc)
            self.assertNotIn('独立思考高光',doc)

    def test_light(self):
        for count in (0,1,2):
            r = self.run_report(self.books[:count])
            self.assertIn('轻盈重启模式',self.md)
            self.assertNotIn('逃兵',self.html)
            self.assertTrue(r['fog'])
            self.assertEqual(len(r['close']),3*count)

    def test_import_and_year(self):
        path = self.out/'source.json'
        path.write_text(json.dumps({'books':[asdict(b) for b in demo()]}))
        books = load(path)
        path.unlink()
        self.run_report(books,2024)
        self.assertTrue((self.out/'assets/2025_q1_reading_plan.md').exists())
        self.assertNotIn('2026-09',self.md)

    def test_invalid(self):
        for item in [dict(progress=-1),dict(progress=101),dict(days=[dict(date='2025-01-01')])]:
            with self.assertRaises(ValueError):
                Book.parse(dict(title='书',year=2026,**item))

    def test_escape(self):
        self.run_report([Book('</script><script>alert(1)</script>',2026,30)])
        self.assertNotIn('<script>alert',self.html)

    def test_progress(self):
        for p,label in [(3,'初见心动'),(8,'初见心动'),(35,'行至半程'),(55,'行至半程'),(90,'静候终章')]:
            self.assertEqual(museum(Book('书',2026,p))[0],label)
        self.assertEqual(analyze([Book('书',2026,1)])['layers'][2],['书'])

    def test_personal_vs_author(self):
        b = Book('书',2026,12,notes=[Note('2026-01-01','原文')])
        self.assertNotIn('原文',analyze([b])['signals'][3])
        b.notes.append(Note('2026-05-01',thought='不同意'))
        self.assertEqual(analyze([b])['signals'][3],'不同意')


class Client(TestCase):
    @patch('src.weread_client.urlopen')
    def test_gateway(self,send):
        send.return_value.__enter__.return_value.read.return_value=b'{"errcode":0}'
        Gateway('测试').call('/book/readinfo',bookId='a')
        req = send.call_args.args[0]
        self.assertEqual(req.full_url,URL)
        self.assertEqual(json.loads(req.data),dict(api_name='/book/readinfo',bookId='a',skill_version='1.0.7'))

    def test_pagination_guard(self):
        api=Gateway('')
        api.call=MagicMock(return_value={'hasMore':1,'synckey':1})
        with self.assertRaises(ValueError):
            list(api.pages('/review/list/mine','reviews','synckey'))

    def test_records(self):
        api = Gateway('')
        ts = 1767225600
        calls = {
            '/shelf/sync':{'books':[{'bookId':'a','title':'书'}]},
            '/user/notebooks':{'books':[{'bookId':'a','book':{'title':'书'}}]},
            '/book/readinfo':{'readDetail':{'data':[{'readTime':120,'readDate':ts}]}},
            '/book/getprogress':{'book':{'progress':1,'chapterUid':5}},
            '/book/bookmarklist':{'updated':[{'markText':'划线','createTime':ts}]},
            '/review/list/mine':{'reviews':[{'review':{'abstract':'划线','content':'反问？','createTime':ts}}]},
            '/book/bestbookmarks':{'items':[{'markText':'划线','totalCount':3}]},
            '/book/chapterinfo':{'chapters':[{'title':'序','chapterUid':5}]},
            '/book/info':{'publishTime':'2020-01','readerLink':'已返回','newRating':82},
            '/store/search':{'results':[{'books':[{'bookInfo':{'title':'书','bookId':'a','soldout':0}}]}]}}
        api.call=lambda name,**params:calls[name]
        b,=api.fetch(2026)
        self.assertEqual((b.progress,b.chapter,b.days[0].minutes),(1,'序',2))
        self.assertEqual((b.notes[0].readers,b.notes[0].thought),(3,'反问？'))
        self.assertIn('82 分',api.lookup('书'))

class Insights(TestCase):
    def test_semantic_annotations(self):
        books = [Book(str(i),2026,40,notes=[Note('2026-02-01','原文',f'思考{i}')]) for i in range(3)]
        extra = {'domains':{'0':'心灵史'},'band':2,
                 'debates':[{'topic':'命题甲','refs':[1,2],'insight':'解读甲'},
                            {'topic':'命题乙','refs':[2,3],'insight':'解读乙'}]}
        with TemporaryDirectory() as folder:
            r=generate(books,2026,folder,insights=extra)
            self.assertEqual(r['signals'][3],'思考1')
            self.assertIn('心灵史',r['land'])
            self.assertIn('解读甲',r['table'][0][-1])
            self.assertIn('思考1',r['table'][0][2])
            extra['band']=0
            with self.assertRaises(ValueError):
                generate(books,2026,folder,insights=extra)

    def test_plain_highlight_cannot_be_band(self):
        with TemporaryDirectory() as folder:
            with self.assertRaises(ValueError):
                generate([Book('书',2026,notes=[Note('2026-05-01','原文')])],
                         2026,folder,insights={'band':1})


class UniversalTemplates(TestCase):
    def test_four_adaptive_templates_and_three_themes(self):
        with TemporaryDirectory() as folder:
            out = Path(folder)
            # 1. story 模板（轻读/听书/小说党）
            story_books = [Book(f'听书故事{i}', 2026, 80, audio=True, days=[Day(f'2026-0{i+1}-10', 40)]) for i in range(5)]
            r_story = generate(story_books, 2026, out / 'story', theme='magazine')
            self.assertEqual(r_story['template'], 'story')
            html_story = (out / 'story' / '2026_annual_cognitive_report.html').read_text('utf-8')
            self.assertIn('data-theme="magazine"', html_story)
            self.assertIn('故事与栖息地模板', html_story)
            self.assertIn('被好故事滋养', html_story)

            # 2. steady 模板（稳定阅读者）
            steady_books = [Book(f'社科书{i}', 2026, 100, note_count=4, days=[Day(f'2026-0{i+1}-12', 60)]) for i in range(6)]
            r_steady = generate(steady_books, 2026, out / 'steady', theme='starry')
            self.assertEqual(r_steady['template'], 'steady')
            html_steady = (out / 'steady' / '2026_annual_cognitive_report.html').read_text('utf-8')
            self.assertIn('data-theme="starry"', html_steady)
            self.assertIn('稳定阅读者模板', html_steady)

            # 3. deep 模板（深度思想家）
            r_deep = generate(demo(), 2026, out / 'deep', theme='watercolor')
            self.assertEqual(r_deep['template'], 'deep')
            self.assertIn('月度阅读心律', (out / 'deep' / '2026_annual_cognitive_report.html').read_text('utf-8'))

            # 4. light 模板（轻盈重启）
            r_light = generate(steady_books[:2], 2026, out / 'light')
            self.assertEqual(r_light['template'], 'light')

