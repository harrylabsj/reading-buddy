import json
import os
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest import TestCase

from src.annual_flow import run_flow, validate_groups
from src.models import Book, Note


class AnnualFlow(TestCase):
    def setUp(self):
        temp = TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.base = dict(year=2026, checkpoint=temp.name, space='A', coverage='本机测试')
        self.books = [Book('隐去的旧记录',2025,notes=[Note('2025-04-02',thought='旧年原话')]),
                      Book('远行',2026,notes=[Note('2026-02-02',thought='很长的笔记'*4000+'末字',
                                                   quote='书摘'*5100+'最后'),
                                             Note('2026-03-02',quote='划线，不能算个人观点。')])]
        self.start = self.call('start')
        self.run_id = self.start['run']

    def call(self,step,**fields):
        data = {k:fields.pop(k) for k in ('story','review') if k in fields}
        if step!='start':
            fields.setdefault('run',self.run_id)
        self.req = dict(self.base,flow=dict(step=step,**fields),**data)
        return run_flow(self.req,self.books,None)

    def read_all(self):
        pages = []
        for number in reversed(self.start['missing']):
            page = self.call('read',page=number)
            ids = sorted({x[0] for x in page['records']})
            batch = dict(page=number,receipt=page['receipt'],focus=ids[:1],
                         groups=[dict(ids=','.join(map(str,ids)),meaning='旅途中的片段')],
                         summary='书中的景物和自己的记忆互相呼应')
            self.assertEqual(self.call('save',**dict(batch,receipt='x'*16))['state'],'readAgain')
            self.assertEqual(self.call('save',**batch)['state'],'saved')
            self.assertTrue(self.call('save',**batch)['reused'])
            pages.insert(0,page)
        return pages

    def test_segmented_body_is_complete_and_resumable(self):
        self.assertGreater(self.start['pages'],1)
        self.assertEqual(self.start['entries'],2)
        self.assertEqual(self.call('draft',story={})['state'],'reading')
        self.assertEqual(self.call('read',page=999)['state'],'invalidPage')
        pages=self.read_all()
        rows=[r for p in pages for r in p['records'] if r[0]==1]
        self.assertEqual(''.join(r[3] for r in rows),self.books[1].notes[0].thought)
        self.assertEqual(''.join(r[4] for r in rows),self.books[1].notes[0].quote)
        self.assertNotIn('旧年原话',json.dumps(pages,ensure_ascii=False))
        self.assertEqual(self.call('start')['state'],'writing')
        self.base['space']='B'
        self.assertEqual(self.call('start')['state'],'reading')
        self.assertEqual(self.call('read',page=1)['state'],'stale')
        self.base['space']='A'
        self.books[1].notes[0].thought+='!'
        self.assertEqual(self.call('read',page=1)['state'],'stale')

    def test_exact_range_partition(self):
        page=[[1],[2],[3],[4]]
        self.assertIsNone(validate_groups(page,[dict(ids='1-2,4'),dict(ids='3')]))
        for groups in [['1-2','2-4'],['2-4'],['1-999999'],['0-3'],['3-1'],['x']]:
            self.assertTrue(validate_groups(page,[dict(ids=v) for v in groups]))

    def test_mandatory_review_and_revision(self):
        self.read_all()
        stats=self.call('start')
        story=dict(snapshot=stats['snapshot'],title='远行途中',intro='留下的线索',question='读到了什么？',
                   sections=[dict(heading='旅途',blocks=[dict(id=1,field='thought',excerpt='末字')])])
        bad = dict(story,sections=[dict(heading='错误引文',blocks=[dict(id=1,field='thought',excerpt='虚构')])])
        self.assertEqual(self.call('draft',story=bad)['issues'],[dict(at='1.1',id=1,field='thought')])
        gate=self.call('draft',story=story)
        self.assertEqual(gate['state'],'reviewRequired')
        digest=gate['draftHash']
        self.assertEqual(self.call('start')['draftHash'],digest)
        approval=dict(draftHash=digest,decision='approve',facts='已查原文',interpretation='有边界',privacy='通过')
        self.assertEqual(self.call('finish',draftHash=digest,reviewKey='x',review=approval)['state'],'needsAudit')
        audit=self.call('audit',draftHash=digest)
        self.assertEqual(audit['refs'],[1])
        story['title']='另一段旅途'
        revised=self.call('draft',story=story)['draftHash']
        self.assertNotEqual(digest,revised)
        self.assertEqual(self.call('finish',draftHash=digest,reviewKey=audit['reviewKey'],review=approval)['state'],'staleDraft')
        key=self.call('audit',draftHash=revised)['reviewKey']
        approval['draftHash']=revised
        self.assertIsNone(self.call('finish',draftHash=revised,reviewKey=key,review=approval))
        self.assertEqual(self.req['story']['title'],'另一段旅途')
        self.assertEqual(self.req['analysisCoverage']['entries'],2)
        if os.name!='nt':
            for path in Path(self.base['checkpoint']).rglob('*.json'):
                self.assertEqual(path.stat().st_mode & 0o777,0o600)

    def test_summary_pages_cannot_be_skipped(self):
        self.books=[Book('长年记录',2026,notes=[Note('2026-03-11',thought='文'*4400) for _ in range(64)])]
        self.start=self.call('start')
        self.run_id=self.start['run']
        self.read_all()
        first=self.call('start')
        self.assertEqual(first['nextOffset'],30)
        story=dict(snapshot=first['snapshot'],title='篇章',intro='慢慢读',question='停在哪里？',
                   sections=[dict(heading='停顿',blocks=[dict(id=1,field='thought',excerpt='文')])])
        self.assertEqual(self.call('draft',story=story)['state'],'needsSynthesis')
        self.assertIsNone(self.call('synthesis',offset=30)['nextOffset'])
        self.assertEqual(self.call('draft',story=story)['state'],'reviewRequired')

    def test_no_notes_and_daily_only(self):
        self.books=[]
        self.assertEqual(self.call('start')['state'],'writing')
        self.assertEqual(self.call('start')['summaries'],[])

    def test_placeholder_never_counts_and_invalid_old_pages_can_be_replaced(self):
        root = Path(self.base['checkpoint']) / self.run_id
        path = root / 'page-1.json'
        page = self.call('read', page=1)
        valid = dict(page=1, groups=[dict(ids='1', meaning='沿途景物与旅行记忆')],
                     summary='旅途中看到的景物让人想起曾经走过的路。', focus=[1])
        for word in ['x', 'test', 'a', '测试，测试', 'ＴＥＳＴ', '占位符', 'test '*5, '待补充'*8]:
            for invalid in [dict(valid, summary=word), dict(valid, groups=[dict(ids='1',meaning=word)])]:
                response = self.call('save', receipt=page['receipt'], **invalid)
                self.assertEqual(response['state'],'incomplete')
                self.assertFalse(path.exists())
        self.read_all()
        stats = self.call('start')
        pristine = (root/'page-2.json').read_bytes()
        for raw in ['{','null','[]',json.dumps(dict(valid,summary='x')),
                    json.dumps(dict(valid,focus=[999])),json.dumps(dict(valid,groups=[{}]))]:
            path.write_text(raw)
            start = self.call('start')
            self.assertEqual(start['repair'],[1])
            self.assertEqual(start['missing'],[1])
            retry = self.call('read',page=1)
            self.assertEqual(retry['state'],'page')
            self.assertIn('repair',retry)
            self.assertEqual(self.call('save',receipt=retry['receipt'],**dict(valid,summary='test'))['state'],'incomplete')
            self.assertEqual(path.read_text(),raw)
            self.assertTrue(self.call('save',receipt=retry['receipt'],**valid)['repaired'])
            self.assertEqual(json.loads(path.read_text()),valid)
        self.assertEqual((root/'page-2.json').read_bytes(),pristine)
        self.assertEqual(self.call('start')['snapshot'],stats['snapshot'])

    def test_refresh_is_scoped_and_invalidates_dependent_outputs(self):
        self.read_all()
        start = self.call('start')
        story = dict(snapshot=start['snapshot'],title='远行途中',intro='沿途的线索',question='读到了什么？',
                     sections=[dict(heading='旅途',blocks=[dict(id=1,field='thought',excerpt='末字')])])
        digest = self.call('draft',story=story)['draftHash']
        audit = self.call('audit',draftHash=digest)
        oldkey = audit['reviewKey']
        root = Path(self.base['checkpoint']) / self.run_id
        old = json.loads((root/'page-1.json').read_text())
        read = self.call('read',page=1,refresh=True)
        updated = dict(old,summary='修订后按沿途所见重读旅途中的回忆和现实。')
        self.assertTrue(self.call('save',receipt=read['receipt'],**updated)['repaired'])
        self.assertEqual(self.call('save',receipt=read['receipt'],**old)['state'],'readAgain')
        self.assertEqual(self.call('draft',story=story)['state'],'needsSynthesis')
        self.assertEqual(self.call('audit',draftHash=digest)['state'],'staleDraft')
        self.assertEqual(self.call('start')['state'],'writing')
        self.assertEqual(self.call('draft',story=story)['state'],'reviewRequired')
        self.assertEqual(self.call('finish',draftHash=digest,reviewKey=oldkey,
                         review=dict(decision='approve',draftHash=digest))['state'],'needsAudit')

    def test_next_page_and_compact_brief_never_drop_requested_records(self):
        from src.editorial import brief
        first = self.call('read',page=1)
        response = self.call('save',page=1,receipt=first['receipt'],nextPage=2,
                             groups=[dict(ids='1',meaning='沿途景物与旅行记忆')],focus=[1],
                             summary='这段想法反复对照旅途中的景物和记忆。')
        self.assertEqual(response['next'],self.call('read',page=2))
        self.books=[Book('长笔记',2026,notes=[Note('2026-03-10',thought='写'*2000,quote='读'*2000) for _ in range(8)])]
        pending=list(range(1,9))
        received=[]
        while pending:
            batch=brief(self.books,2026,None,dict(ids=pending))
            self.assertTrue(batch['items'])
            received.extend(v['id'] for v in batch['items'])
            pending=batch['remainingIds']
        self.assertEqual(received,list(range(1,9)))
