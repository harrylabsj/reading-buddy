"""仅用标准库。接口测试不触碰用户账户。"""
import json
import os
import subprocess
import sys
import re
from dataclasses import asdict
from datetime import datetime
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest import TestCase
from unittest.mock import patch

from generate_report import generate
from src.analyzer import analyze, TITLES, museum
from src.demo_data import demo
from src.models import Book, Day, Note
from src.sources import load


class Pipeline(TestCase):
    def setUp(self):
        folder = TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.out = Path(folder.name)
        self.books = [b for b in demo() if b.year==2026]

    def run_report(self,books,year=2026):
        r = generate(books,year,self.out,with_markdown=True)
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
        self.assertIn('进度 100%', self.html)
        self.assertNotIn('完整读完', self.html)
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


class OfflineOnly(TestCase):
    def test_no_legacy_gateway_in_annual_engine(self):
        src = Path(__file__).resolve().parents[1] / 'src'
        self.assertFalse((src / 'weread_client.py').exists())
        for path in src.glob('*.py'):
            self.assertNotIn('i.weread.qq.com/api/agent/gateway', path.read_text('utf-8'))

    def test_demo_cli_does_not_connect_even_with_credentials(self):
        from generate_report import main
        with TemporaryDirectory() as folder, patch.dict(os.environ, WEREAD_API_KEY='disabled'), \
                patch('sys.argv', ['report', '--demo', '--out', folder]), \
                patch('socket.socket.connect', side_effect=AssertionError('unexpected network')) as send:
            main()
            self.assertTrue(list(Path(folder).glob('*.html')))
            send.assert_not_called()


class Insights(TestCase):
    def test_semantic_annotations(self):
        books = [Book(str(i),2026,40,notes=[Note('2026-02-01','原文',f'思考{i}')]) for i in range(3)]
        extra = {'domains':{'0':'心灵史'},'band':2,
                 'debates':[{'topic':'命题甲','refs':[1,2],'insight':'解读甲'},
                            {'topic':'命题乙','refs':[2,3],'insight':'解读乙'}]}
        with TemporaryDirectory() as folder:
            r=generate(books,2026,folder,insights=extra)
            self.assertIn('AI 分析', r['source'])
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



class ReportIntegrity(TestCase):
    def setUp(self):
        temp = TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.root = Path(temp.name)

    def test_cli_requires_local_source_even_if_authorized(self):
        from generate_report import main
        for args in (['--year', '2026'], ['--demo', '--api-key', 'disabled']):
            with patch.dict(os.environ, WEREAD_API_KEY='disabled'), patch('sys.argv', ['report', *args]), \
                    patch('sys.stderr'), patch('socket.socket.connect') as send, self.assertRaises(SystemExit) as err:
                main()
            self.assertEqual(err.exception.code, 2)
            send.assert_not_called()

    def test_partial_hours_do_not_hide_dated_notes_or_invent_reading_time(self):
        dates = [Note(f'2026-{m:02}-03', '句子', '想法') for m in range(1, 13)]
        books = [Book('今年', 2026, notes=dates, note_count=999),
                 Book('旧年', 2025, notes=[Note('2025-02-01', '旧句')])]
        daily = dict(monthly_hours=[None] * 11 + [22.4], total_hours=22.4,
                     peak_month=12, peak_hours=22.4, partial_hours=True, days_tracked=31)
        r = generate(books, 2026, self.root, daily=daily)
        self.assertEqual(r['rhythm']['monthly_notes'], [1] * 12)
        self.assertEqual(r['rhythm']['monthly_hours'], [None] * 11 + [22.4])
        html = (self.root / '2026_annual_cognitive_report.html').read_text().split('<script')[0]
        self.assertIn('每月笔记', html)
        self.assertIn('仅有 12 月', html)
        self.assertIn('22.4', html)
        self.assertEqual(html.count('class="month-mark"'), 12)
        self.assertNotIn('scroll-snap-type:y mandatory', html)
        self.assertNotIn('.anim{opacity:0', html)

    def test_notes_only_keep_gaps_and_full_hours_keep_the_time_chart(self):
        books = [Book('一本书', 2026, notes=[Note('2026-02-02', '划线')])]
        r = generate(books, 2026, self.root)
        self.assertEqual(r['rhythm']['monthly_notes'], [None, 1] + [None] * 10)
        self.assertIsNone(r['rhythm']['total_hours'])
        path = self.root / '2026_annual_cognitive_report.html'
        self.assertIn('每月笔记', path.read_text())
        generate(books, 2026, self.root, daily=dict(monthly_hours=[0] * 12, total_hours=0))
        self.assertIn('id="rhythm-svg"', path.read_text())

    def test_annual_months_and_read_days_are_not_limited_to_the_daily_cache(self):
        hours = [4.5, 0, None, 2.0] + [1.0] * 8
        annual = dict(source='annual_cache', monthly_hours=hours, total_hours=14.5,
                      annual_read_days=250, days_tracked=31, full_months=[12])
        generate([], 2026, self.root, daily=annual)
        html = (self.root / '2026_annual_cognitive_report.html').read_text().split('<script')[0]
        self.assertIn('250 天', html)
        self.assertNotIn('31 个记录日', html)
        self.assertNotIn('高勤月份', html)
        self.assertIn('2 月 · 0 小时', html)
        self.assertIn('3 月 · 未记录', html)
        self.assertEqual(html.split('id="rhythm-svg"')[1].split('</svg>')[0].count('<circle'), 11)

    def test_daily_missing_and_zero_are_distinct(self):
        from src.sources import load_daily_reports
        for i, detail in enumerate(['累计阅读时长：2小时', '阅读时长：未知', '阅读时长：25小时', '阅读时长：0分钟'], 1):
            (self.root / f'{i}.md').write_text(f'date: 2026-0{i}-01\n{detail}', encoding='utf8')
        data = load_daily_reports(self.root)
        self.assertEqual(data['days_tracked'], 1)
        self.assertTrue(data['partial_hours'])
        self.assertEqual(data['monthly_hours'][:4], [None, None, None, 0])

    def test_default_personal_output_is_outside_working_tree_and_private(self):
        work = self.root / 'work'
        work.mkdir()
        home = self.root / 'home'
        home.mkdir()
        source = self.root / 'books.json'
        source.write_text('[{"title":"Test","year":2026,"progress":30}]')
        script = Path(__file__).resolve().parents[1] / 'generate_report.py'
        env = dict(os.environ, HOME=str(home), USERPROFILE=str(home), WEREAD_API_KEY='')
        cmd = [sys.executable, '-B', str(script), '--input', str(source)]
        result = subprocess.run(cmd, cwd=work, env=env, check=True, capture_output=True)
        self.assertEqual(list(work.iterdir()), [])
        report = home / '.reading-buddy' / 'annual-reports' / '2026'
        html = report / '2026_annual_cognitive_report.html'
        self.assertEqual(list(report.iterdir()), [html])
        self.assertNotIn(b'Markdown', result.stdout)
        original = html.read_bytes()
        if os.name == 'posix':
            self.assertEqual(html.stat().st_mode & 0o777, 0o600)
        subprocess.run([*cmd, '--with-markdown'], cwd=work, env=env, check=True, capture_output=True)
        self.assertEqual(html.read_bytes(), original)
        files = [p for p in report.rglob('*') if p.is_file()]
        self.assertEqual(len(files), 5)
        if os.name == 'posix':
            for directory in (report.parent, report, report / 'assets'):
                self.assertEqual(directory.stat().st_mode & 0o777, 0o700)
            for file in files:
                self.assertEqual(file.stat().st_mode & 0o777, 0o600)
            html.chmod(0o644)
            generate([], 2026, report)
            self.assertEqual(html.stat().st_mode & 0o777, 0o600)

    def test_private_reports_cannot_replace_tracked_demo_files(self):
        demo_dir = self.root / 'output'
        demo_dir.mkdir()
        example = demo_dir / '2026_annual_cognitive_report.md'
        example.write_text('demo')
        with patch('generate_report.DEMO_OUTPUT', demo_dir):
            with self.assertRaises(ValueError):
                generate([], 2026, demo_dir)
        self.assertEqual(example.read_text(), 'demo')

    def test_annual_contract_local_year_and_private_evidence(self):
        from src.sources import load_snapshot
        case = json.loads(Path(__file__).with_name('annual-contract.json').read_text('utf-8'))
        text = case['private']
        ts = datetime.fromisoformat(case['instant'].replace('Z', '+00:00')).timestamp()
        book = dict(id='a', title=text['title'], lastRead=ts, progress=100)
        note = dict(bookId='a', date='2025-12-31', quote=text['quote'], thought=text['thought'])
        path = self.root / 'profile.json'
        for zone, day in case['dates'].items():
            with self.subTest(zone=zone):
                profile = dict(settings=dict(timeZone=zone), snapshot=dict(books=[book], notes=[note]))
                path.write_text(json.dumps(profile), encoding='utf-8')
                books = load_snapshot(path, 2026)
                self.assertEqual([d.date for b in books for d in b.days], [day])
                self.assertEqual([n.date for b in books for n in b.notes], [note['date']])
                r = analyze(books, 2025)
                self.assertEqual(r['stats']['finished_books'], int(day.startswith('2025-')))
                self.assertIsNone(r['rhythm']['total_hours'])
                self.assertIn('划线：'+text['quote'], r['evidence'][0])
                self.assertIn('我的想法：'+text['thought'], r['evidence'][0])
                self.assertIn(text['thought'], r['cards'][1])
                for private in text.values():
                    self.assertNotIn(private, ''.join(r['cards'][0]))

    def test_snapshot_rejects_unrecognized_explicit_time_zone(self):
        from src.sources import load_snapshot
        path = self.root / 'profile.json'
        path.write_text(json.dumps(dict(settings=dict(timeZone='Not/AZone'), snapshot={})))
        with self.assertRaisesRegex(ValueError, '时区'):
            load_snapshot(path)

    def test_unknown_progress_and_duration_are_not_inferred_from_note_counts(self):
        from src.sources import load_obsidian, load_snapshot
        (self.root / 'book.md').write_text('title: Test\nlastReadDate: 2026-01-05\nnoteCount: 5\n')
        source = self.root / 'profile.json'
        row = dict(id='a', title='Test', lastRead=1767657600, highlightCount=5, progress=None)
        source.write_text(json.dumps({'snapshot': {'books': [row]}}))
        for books in (load_obsidian(self.root), load_snapshot(source)):
            self.assertIsNone(books[0].progress)
            r = generate(books, 2026, self.root / 'report')
            self.assertEqual(r['stats']['finished_books'], 0)
            self.assertIsNone(r['rhythm']['total_hours'])
            self.assertIsNone(r['rhythm']['peak_month'])
            self.assertNotIn('停留最久', r['signals'][0])
            html = (self.root / 'report' / '2026_annual_cognitive_report.html').read_text()
            self.assertIn('时长未记录', html)
            self.assertNotIn('Noneh', html)
        row.update(progress=100, weeklySeconds=3600)
        source.write_text(json.dumps({'snapshot': {'books': [row]}}))
        for books in (load_obsidian(self.root, snapshot_path=source), load_snapshot(source)):
            self.assertEqual(books[0].progress, 100)
            self.assertIsNone(analyze(books)['rhythm']['total_hours'])

    def test_same_day_across_books_counts_once_and_short_reads_are_summed_before_rounding(self):
        books = [Book(str(i), 2026, days=[Day('2026-02-01', 1)]) for i in range(25)]
        rhythm = analyze(books)['rhythm']
        self.assertEqual(rhythm['days_tracked'], 1)
        self.assertEqual(rhythm['monthly_days'][1], 1)
        self.assertEqual(rhythm['full_months'], [])
        self.assertEqual(rhythm['total_hours'], round(25 / 60, 1))
        self.assertEqual(rhythm['peak_month'], 2)

    def test_mixed_duration_uses_only_measured_minutes_and_distinguishes_zero(self):
        books = [Book('Test', 2026, days=[Day('2026-02-05', 0), Day('2026-02-06')])]
        rhythm = analyze(books)['rhythm']
        self.assertEqual(rhythm['total_hours'], 0)
        self.assertIsNone(rhythm['peak_month'])
        self.assertTrue(rhythm['partial_hours'])
        books[0].days.append(Day('2026-03-05', 30))
        rhythm = analyze(books)['rhythm']
        self.assertEqual(rhythm['total_hours'], 0.5)
        self.assertEqual(rhythm['peak_month'], 3)
        self.assertEqual(rhythm['days_tracked'], 3)

    def test_snapshot_splits_notes_by_book_and_year_not_last_read(self):
        from src.sources import load_snapshot
        source = self.root / 'profile.json'
        book = dict(id='a', title='Test', lastRead=1767657600, progress=100, highlightCount=20)
        notes = [dict(bookId='a', date=d, quote=q) for d, q in [
            ('2025-12-31', '旧年'), ('2026-01-02', '新年'), ('2026-02-30', '无效日期'),
            ('', '未知日期'), ('2020-01-01', '窗口外')]]
        source.write_text(json.dumps({'snapshot': {'books': [book], 'notes': notes}}))
        old, = load_snapshot(source, 2025)
        self.assertEqual([n.quote for n in old.notes], ['旧年'])
        self.assertIsNone(old.progress)
        self.assertEqual(old.days, [])
        self.assertEqual(analyze([old], 2025)['stats']['total_notes'], 1)
        rows = load_snapshot(source, 2026)
        self.assertEqual(sorted(b.year for b in rows), [2025, 2026])
        current = next(b for b in rows if b.year == 2026)
        self.assertEqual([n.quote for n in current.notes], ['新年'])
        self.assertEqual(current.progress, 100)
        self.assertEqual(analyze(rows, 2026)['stats']['total_notes'], 1)

    def test_dated_snapshot_notes_survive_missing_last_read_and_removed_shelf_items(self):
        from src.sources import load_snapshot
        source = self.root / 'profile.json'
        notes = [dict(bookId=key, title='同名书', date='2026-02-02', quote=key) for key in ('a', 'b')]
        source.write_text(json.dumps({'snapshot': {'books': [{'id': 'a', 'title': '同名书'}], 'notes': notes}}))
        rows = load_snapshot(source, 2026)
        self.assertEqual(sorted(b.notes[0].quote for b in rows), ['a', 'b'])
        self.assertTrue(all(not b.days and b.progress is None for b in rows))

    def test_daily_reports_keep_minutes_until_month_year_and_peak_are_computed(self):
        from src.sources import load_daily_reports
        for month, count in [(1, 10), (2, 11)]:
            for day in range(1, count+1):
                stamp = f'2026-{month:02d}-{day:02d}'
                (self.root / f'{stamp}.md').write_text(f'date: {stamp}\n累计阅读时长：2小时20分钟\n阅读时长：1分钟\n')
        result = load_daily_reports(self.root)
        self.assertEqual(result['monthly_hours'][:2], [round(10/60, 1), round(11/60, 1)])
        self.assertEqual(result['total_hours'], round(21/60, 1))
        self.assertEqual(result['peak_month'], 2)
        self.assertEqual(result['monthly_days'][:2], [10, 11])

    def test_models_reject_iso_week_dates_booleans_and_negative_note_counts(self):
        for bad in [
            dict(title='书', year=2026, days=[dict(date='2026-W01-5')]),
            dict(title='书', year=True),
            dict(title='书', year=2026, progress=True),
            dict(title='书', year=2026, note_count=-1),
            dict(title='书', year=2026, days=[dict(date='2026-01-01', minutes=True)]),
        ]:
            with self.assertRaises(ValueError):
                Book.parse(bad)

    def test_obsidian_keeps_plain_highlights_clears_quote_and_dedupes_across_years(self):
        from src.sources import load_obsidian
        (self.root / 'book.md').write_text(
            '---\ntitle: 测试书\nlastReadDate: 2026-02-01\nnoteCount: 2\n---\n\n'
            '# 读书笔记\n'
            '> 第一段划线原文\n'
            '⏱ 2025-12-20\n'
            '一条独立的后续思考想法\n'
            '⏱ 2026-01-15\n',
            encoding='utf-8',
        )
        books = load_obsidian(self.root, 2026)
        by_year = {b.year: b for b in books}
        self.assertIn(2025, by_year)
        self.assertIn(2026, by_year)
        self.assertEqual(by_year[2025].notes[0].quote, '第一段划线原文')
        self.assertEqual(by_year[2026].notes[0].quote, '')
        self.assertIn('独立', by_year[2026].notes[0].thought)
