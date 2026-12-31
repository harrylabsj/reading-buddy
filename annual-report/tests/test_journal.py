from unittest import TestCase
from src.analyzer import analyze
from src.models import Book, Note, Day
from src.journal import compose, render_journal


class Journal(TestCase):
    def test_different_questions_and_years(self):
        for word,detail in [('耐心','第七天'),('勇气','第九次')]:
            books = [Book('甲',2026,notes=[Note('2026-02-03',thought=f'{word}是等待。')]),
                     Book('乙',2026,notes=[Note('2026-12-22',thought=f'到了{detail}，为什么才懂得{word}？')]),
                     Book('丙',2025,notes=[Note('2025-01-01',thought='上一年的私人内容')])]
            result = analyze(books)
            self.assertEqual(compose(result)[0],detail)
            self.assertEqual(result['journal']['keyword'],word)
            text,cards = render_journal(result,'')
            self.assertNotIn('上一年的私人内容',text)
            self.assertNotIn(word,str(cards[0]))
            self.assertIn(word,str(cards[1]))
            self.assertNotIn('模板',text)

    def test_no_attribution_from_quotes_or_repeated_pastes(self):
        row = Note('2026-04-11',quote='不可把划线当成我的观点。')
        r = analyze([Book('一本',2026,notes=[row,row])])
        view,cards = render_journal(r,'')
        self.assertIn('只有划线',view)
        self.assertFalse(r['journal']['trail'])
        self.assertNotIn('我的原话',str(cards))
        self.assertNotIn(row.quote,str(cards))

    def test_measured_zero_and_sparse_data(self):
        r = analyze([Book('只有日期',2026,days=[Day('2026-03-02',0)])])
        view,cards = render_journal(r,'')
        self.assertIn('3 月的 0 小时',view)
        self.assertNotIn('个人想法',str(cards))
        self.assertNotIn('只有日期',str(cards))

    def test_contrast_and_escaping(self):
        row = Note('2026-06-15',thought='跳过</script>再说。')
        r = analyze([Book('<img onerror=x>',2026,days=[Day('2026-01-01',360),Day('2026-06-15',60)],
                          notes=[Note('2026-01-02',thought='雨后的树。'),row,Note('2026-06-16',thought='河流。')])])
        view,cards = render_journal(r,'')
        self.assertNotIn('</script>',view)
        self.assertNotIn('<img onerror',view)
        self.assertIn('少读了 5.0 小时',str(cards[0]))
        self.assertNotIn('script',str(cards[0]))

    def test_reviewed_portrait_requires_cited_thoughts_and_limits_sharing(self):
        from src.editorial import checked, evidence, review_evidence
        books = [Book('山',2026,notes=[Note('2026-01-01',thought='原先我偏爱那些翻过山脊的长篇。')]),
                 Book('水',2026,notes=[Note('2026-05-01',thought='读到溪流拐弯处，我也停了下来。')])]
        rows,_,snapshot = evidence(books,2026,None)
        blocks = [dict(id=i,field='thought',excerpt=r[2]) for i,r in enumerate(rows,1)]
        story = dict(snapshot=snapshot,title='山水之间',intro='山与水',question='你喜欢什么？',
                     sections=[dict(heading='并读',blocks=blocks)])
        def gate():
            return review_evidence(books,2026,None,story)['state']
        self.assertEqual(gate(),'revise')
        story['portrait'] = dict(headline='愿意停下来的旅人',line='山水之间，慢慢走。',
                                 reflection='短评的私人依据。',ask='你会为谁停下？',ids=[1,2])
        self.assertEqual(gate(),'reviewRequired')
        from copy import deepcopy
        result = analyze(deepcopy(books),story=checked(books,2026,None,story))
        page,cards = render_journal(result,'')
        self.assertLess(page.index('阅读记录'),page.index('你是什么样的人？'))
        self.assertLess(page.index('你是什么样的人？'),page.index('哪一页最像你？'))
        self.assertEqual(cards[1][0],'阅读画像')
        self.assertNotIn('短评的私人依据',str(cards))
        self.assertNotIn(rows[0][2],str(cards))
        for patch in [dict(ids=[1,1]),dict(ids=[1,3]),dict(line=rows[0][2]),
                      dict(ask='你服药了吗？'),dict(headline='你一定害怕孤独')]:
            old = story['portrait']
            story['portrait'] = dict(old,**patch)
            self.assertEqual(gate(),'revise')
            story['portrait'] = old
