"""内联样式、脚本、封面和资产，生成每页一幅东方水彩艺术数据画作的离线年度报告。"""
import base64
import json
from html import escape
from pathlib import Path
from .analyzer import BRAINS, LAYERS
from .render_markdown import STEPS
from .journal import render_journal

ROOT = Path(__file__).parent


def monthly_plot(values, title, unit):
    """Pre-render the curve so restrictive HTML previews need no script to show the data."""
    peak = max(x for x in values if x is not None)
    peak_index = values.index(peak)
    path, marks = [], []
    for i, value in enumerate(values):
        x = 25 + i * 30
        caption = f'{i + 1} 月 · {value} {unit}' if value is not None else f'{i + 1} 月 · 未记录'
        dot = ''
        if value is not None:
            y = round(153 - 108 * value / (peak or 1), 2)
            cmd = 'M' if i == 0 or values[i - 1] is None else 'L'
            path.append(f'{cmd}{x} {y}')
            dot = f'<circle cx="{x}" cy="{y}" r="5"/>'
            if i == peak_index and peak:
                dot += f'<text x="{x}" y="{y - 14}" font-weight="bold">{value}</text>'
        marks.append(
            f'<g class="month-mark" tabindex="0" aria-label="{caption}">'
            f'<rect x="{x - 15}" width="30" height="185" fill="transparent"/>'
            f'<path d="M{x} 25 V153" stroke="currentColor" stroke-dasharray="2 4"/>'
            f'{dot}<text x="{x}" y="175">{i + 1}</text>'
            f'<text class="month-tip" x="190" y="16">{caption}</text></g>'
        )
    return (f'<div class="canvas-stage monthly-plot anim"><h3>{title}</h3>'
            f'<svg id="rhythm-svg" viewBox="0 0 380 190" role="group" aria-label="{title}">'
            f'<path d="{" ".join(path)}" stroke="var(--curve)" stroke-width="2.5" fill="none"/>'
            f'{"".join(marks)}</svg></div>')


def render(r, a):
    image = base64.b64encode((ROOT / 'cover.png').read_bytes()).decode()
    css = (ROOT / 'style.css').read_text(encoding='utf8')
    js = (ROOT / 'report.js').read_text(encoding='utf8')
    journal, editions = render_journal(r,image)
    css += (ROOT / 'journal.css').read_text(encoding='utf8')
    share_js = (ROOT / 'journal.js').read_text(encoding='utf8')
    if 'story' in r['journal']:
        # The reviewed edition contains no full cache, legacy posters or hidden original notes.
        payload = json.dumps(dict(year=r['year'],source='',editions=editions),ensure_ascii=False).replace('<',r'\u003c')
        script = """'use strict';
const $ = s => document.querySelector(s);
const $$ = s => [...document.querySelectorAll(s)];
const r = JSON.parse($('#data').textContent);
function download(name,blob){
  const a=document.createElement('a');
  a.download=name; a.href=URL.createObjectURL(blob); document.body.append(a);
  a.click(); a.remove(); setTimeout(()=>URL.revokeObjectURL(a.href),5000);
}
document.documentElement.classList.add('interactive');
"""
        return (f"""<!doctype html><html lang="zh-CN"><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<meta http-equiv="Content-Security-Policy" content="default-src 'none';style-src 'unsafe-inline';script-src 'unsafe-inline';img-src data:;base-uri 'none';form-action 'none'">
<title>{r['year']} 年度阅读手记 · 读书搭子</title><style>{css}</style>{journal}
<script id="data" type="application/json">{payload}</script><script>{script}{share_js}</script></html>""")
    js += '\n'+share_js
    payload_fields = {k:v for k,v in r.items() if k != 'journal'}
    payload = json.dumps(
        dict(**payload_fields, editions=editions, assets=a, brains=BRAINS, steps=STEPS, labels=LAYERS),
        ensure_ascii=False,
    ).replace('<', '\\u003c')
    y = escape(str(r['year']))
    titles = [escape(str(t)) for t in r['titles']]
    st = r.get('stats') or {}
    total_books = st.get('total_books', sum(len(x) for x in r['layers']))
    total_notes = st.get('total_notes', 0)
    domain_count = st.get('domain_count', len(r['land']))
    top_books = st.get('top_books', [])

    def paragraphs(arr, cls='caption'):
        return ''.join(f'<p class="{cls}">{escape(x)}</p>' for x in arr)

    def slide(sid, theme, act, header_html, content, is_last=False):
        hint = (
            '<button class="next-pill" data-go="0">重温封面 ↺</button>'
            if is_last
            else '<button class="next-pill" data-next="1">轻滑 · 下一页 ↓</button>'
        )
        return (
            f'<section class="slide {theme}" id="{sid}">'
            f'<div class="slide-body">'
            f'<div class="anim"><div class="act-tag">{act}</div>{header_html}</div>'
            f'{content}'
            f'</div>'
            f'<div class="swipe-hint">{hint}</div>'
            f'</section>'
        )

    # P00 封面页：全幅水墨远山与旭日画卷 + 极简三联收获数字 + 模板徽章
    rh = r.get('rhythm') or {}
    cover_mid_val = escape(f'{rh["cum_finished"]}' if rh.get('cum_finished') else f'{total_notes}')
    cover_mid_lbl = '累计读完里程碑' if rh.get('cum_finished') else '划线思考'
    cover = (
        f'<section class="slide t-cover is-active" id="s0">'
        f'<img class="cover-art-img" alt="">'
        f'<div class="cover-layout">'
        f'<div class="cover-visual anim" id="cover-svg"></div>'
        f'<div class="cover-title-block anim">'
        f'<div class="tpl-badge">{escape(r.get("template_name", "深度思想家"))}模板</div>'
        f'<div class="cover-kicker">岁末佳节 · WORKBUDDY 读书搭子 · {y}</div>'
        f'<h1>岁末丰收<br>阅见更好的自己<span>。</span></h1>'
        f'<p>致敬认真读书的你 · 以统计见收获，以轨迹见变化</p>'
        f'</div>'
        f'<div class="cover-stats anim">'
        f'<div><strong>{total_books}</strong><span>记录书目</span></div>'
        f'<div><strong>{cover_mid_val}</strong><span>{cover_mid_lbl}</span></div>'
        f'<div><strong>{domain_count}</strong><span>思想领域</span></div>'
        f'</div>'
        f'<div class="anim" style="display:flex;flex-direction:column;gap:8px">'
        f'<button class="cover-cta" data-next="1">欢喜拆启 {y} 阅读喜报 ↓</button>'
        f'<p class="caption" style="text-align:center">{escape(r["source"])}</p>'
        f'</div>'
        f'</div>'
        f'</section>'
    )

    # 模块 01：大型双环水彩仪表盘 + Top5 水墨排行 + 轻盈文字 Tab
    max_n = max((cnt for _, cnt, _ in top_books), default=1)
    top_rows = ''.join(
        f'<div class="ink-row">'
        f'<div class="ink-head"><span>《{escape(t)}》</span><b>{cnt} 条</b></div>'
        f'<div class="ink-track"><div class="ink-fill" style="width:{max(12, round(cnt * 100 / max_n))}%"></div></div>'
        f'</div>'
        for t, cnt, _ in top_books[:4]
    )
    s1_content = (
        f'<p class="poetic anim">{escape(r["lead"])}</p>'
        f'<div class="canvas-stage anim"><div id="harvest-svg"></div></div>'
        f'<div id="bar"></div>'
        + (f'<div class="ink-ranks anim">{top_rows}</div>' if top_rows else '')
        + f'<div class="text-tabs anim" id="layers"></div>'
        f'<p id="list" class="anim"></p>'
        + (f'<div class="notes-strip anim">{paragraphs(r["close"])}</div>' if r['close'] else '')
    )
    s1 = slide('s1', 't-1', '第一幕 · 收获与厚度', f'<h2><i>01</i>{titles[0]}</h2>', s1_content)

    # 新增独立页：月度阅读心律（第一幕下篇）
    hours = rh.get('total_hours')
    hours_txt = f'{hours}h' if hours is not None else '时长未记录'
    monthly = rh['monthly_hours']
    counts = rh['monthly_notes']
    measured = [m for m, h in enumerate(monthly, 1) if h is not None]
    note_months = sum(n is not None for n in counts)
    annual = rh.get('source') == 'annual_cache'
    hours_label = '全年时长（含听书）' if annual else '已记录时长'
    peak_txt = f'{rh["peak_month"]} 月 · {rh["peak_hours"]}h' if rh.get('peak_month') else '暂无记录'
    peak_label = '时长最高'
    full_label = '有效阅读天数' if annual else '高勤月份'
    if annual:
        full_txt = f'{rh["annual_read_days"]} 天' if rh.get('annual_read_days') is not None else '未记录'
    else:
        full_txt = '、'.join(f'{m}月' for m in rh.get('full_months', [])) or '暂无记录'
    chart = ''
    if len(measured) < 2 and note_months > len(measured):
        peak = max(n for n in counts if n is not None)
        peak_txt = f'{counts.index(peak) + 1} 月 · {peak} 条'
        peak_label = '笔记最多'
        chart = monthly_plot(counts, '每月笔记 · 条（含划线和想法）', '条')
    elif measured:
        chart = monthly_plot(monthly, '每月阅读时长 · 小时', '小时')
    if measured or note_months:
        rows = ''.join(f'<tr><th scope="row">{i} 月</th><td>{n if n is not None else "—"}</td>'
                       f'<td>{h if h is not None else "—"}</td></tr>'
                       for i, (n, h) in enumerate(zip(counts, monthly), 1))
        chart += ('<details class="monthly-data anim"><summary>逐月明细 · — 表示未记录</summary>'
                  '<table><thead><tr><th>月份</th><th>笔记（条）</th><th>时长（小时）</th></tr></thead>'
                  f'<tbody>{rows}</tbody></table></details>')
    if annual and len(measured) == 12:
        coverage = f'{y} 年 1–12 月 · 微信读书年度统计（含听书）'
    elif len(measured) == 1:
        coverage = f'本地仅有 {measured[0]} 月的时长记录，不能代表全年。'
    elif not measured:
        coverage = '本地没有逐月时长记录。'
    else:
        coverage = f'本地有 {len(measured)} 个月的时长记录。'
    milestone_note = '笔记按本地记录日期统计，含划线和想法。' if note_months else ''
    if len(measured) < 12:
        milestone_note += '缺失月份不计作零。'
    if not annual and rh.get('days_tracked'):
        milestone_note += f'记录区间：{rh.get("range", str(y))}，含 {rh["days_tracked"]} 个记录日。'
    if rh.get('cum_hours'):
        milestone_note += f'累计阅读 {rh["cum_hours"]} 小时。'
    if rh.get('cum_finished'):
        milestone_note += f'累计读完 {rh["cum_finished"]} 本。'
        if rh.get('finished_gain') is not None:
            milestone_note += f'记录期净增 {rh["finished_gain"]:+d} 本。'
    if rh.get('cum_notes'):
        milestone_note += f'累计笔记 {rh["cum_notes"]} 条。'
    s1b_content = (
        f'<p class="poetic anim">{escape(coverage)}</p>'
        f'{chart}'
        f'<div class="rhythm-kpis anim">'
        f'<div class="rhythm-kpi"><strong>{hours_txt}</strong><span>{hours_label}</span></div>'
        f'<div class="rhythm-kpi"><strong>{escape(peak_txt)}</strong><span>{peak_label}</span></div>'
        f'<div class="rhythm-kpi"><strong>{escape(full_txt)}</strong><span>{full_label}</span></div>'
        f'</div>'
        + (f'<div class="notes-strip anim"><div>{escape(milestone_note)}</div></div>' if milestone_note else '')
    )
    s1b = slide('s1b', 't-1', '第一幕 · 收获与厚度', '<h2><i>01</i>月度阅读心律</h2>', s1b_content)

    # 模块 02：书脊山脉进度谱 SVG + 精选 3 件展签 + 优雅续读笺
    featured = []
    seen_tags = set()
    for item in r['exhibits']:
        if item[3] not in seen_tags and len(featured) < 3:
            featured.append(item)
            seen_tags.add(item[3])
    for item in r['exhibits']:
        if len(featured) < 3 and item not in featured:
            featured.append(item)
    exhibit_rows = ''.join(
        f'<div class="exhibit-slim">'
        f'<div style="min-width:0"><h3>《{escape(t)}》</h3><p>{escape(c or msg)}</p></div>'
        f'<div class="exhibit-pct"><strong>{escape(str(p))}%</strong><span>{escape(tag)}</span></div>'
        f'</div>'
        for t, p, c, tag, msg in featured
    )
    resume = (
        f'<a class="btn-primary" style="display:inline-block;text-align:center;text-decoration:none;margin-top:6px" href="{escape(r["link"])}" rel="noreferrer">趁现在接上它 ↗</a>'
        if r['link']
        else '<button id="resume" class="btn-primary" style="margin-top:6px">趁现在接上它 · 保存书签 ↓</button>'
    )
    s2_content = (
        (
            f'<div class="canvas-stage anim"><div id="mountain-svg"></div></div>'
            f'<div class="exhibits-grid anim">{exhibit_rows}</div>'
            f'<details class="recap-box anim"><summary>最值得续读 · 3 分钟前情提要</summary>'
            f'<div class="recap-inner">{paragraphs(r["recap"])}{resume}</div></details>'
        )
        if r['exhibits']
        else '<p class="poetic anim">这一年没有待续的书签，每一本都走到了你想停的地方。</p>'
    )
    s2 = slide('s2', 't-2', '第一幕 · 收获与厚度', f'<h2><i>02</i>{titles[1]}</h2>', s2_content)

    # 模块 03（上）：思想大陆漂移史 · 12 个月水彩河流图（已获赞，精修保留）
    highs = ''.join(f'<div>{escape(x)}</div>' for x in r['high'])
    s3_content = (
        f'<p class="caption anim"><span class="interactive-hint">河宽由阅读天数与笔记密度绘成。轻触或悬停任意月份，回看当时的变化。</span></p>'
        f'<div class="canvas-stage anim"><div id="river"></div></div>'
        f'<div id="legend" class="anim"></div>'
        f'<p id="tip" class="anim" aria-live="polite"></p>'
        f'<div class="notes-strip anim">{highs}</div>'
    )
    s3 = slide('s3', 't-3', '第二幕 · 潮汐与变化', f'<h2><i>03</i>{titles[2]}</h2>', s3_content)

    # 模块 03（下）：领域气泡星云 + 同心圆罗盘迁徙图 SVG
    roles = ''.join(f'<div>{escape(x)}</div>' for x in r['roles'])
    s3b_content = (
        f'<p class="poetic anim">{escape(r["direction"])}</p>'
        f'<div class="canvas-stage anim"><div id="drift-svg"></div></div>'
        f'<div class="canvas-stage anim"><div id="track"></div></div>'
        f'<div class="notes-strip anim">{roles}</div>'
    )
    s3b = slide('s3b', 't-3b', '第二幕 · 潮汐与变化', f'<h2><i>03</i>{escape(r["scale"])} · 变化罗盘</h2>', s3b_content)

    # 模块 04：双星引力圆桌图 SVG + 诗集内页引文
    s4_content = (
        f'<div class="preview-only notes-strip">{paragraphs(r["table"][0], "poetic") if r["table"] else "暂无可对照的笔记。"}</div>'
        f'<div class="text-tabs anim" id="debate-tabs"></div>'
        f'<div class="canvas-stage anim"><div id="roundtable-svg"></div></div>'
        f'<div id="debate-stage" class="anim" style="display:flex;flex-direction:column;gap:8px"></div>'
    )
    s4 = slide('s4', 't-4', '第二幕 · 潮汐与变化', f'<h2><i>04</i>{titles[3]}</h2>', s4_content)

    # 模块 05：精致原生 SVG 线装书卷与朱砂印章 + 暗号诗笺
    u, v, k, s = r['signals']
    s5_content = (
        f'<div class="canvas-stage anim"><div id="book-svg"></div></div>'
        f'<p class="caption anim" style="text-align:center">{y} · {escape(k)} · {escape(s)}</p>'
        f'<div class="signal-pair anim">'
        f'<div class="signal-line">{escape(u)}</div>'
        f'<div class="signal-line">{escape(v)}</div>'
        f'</div>'
    )
    s5 = slide('s5', 't-5', '第二幕 · 潮汐与变化', f'<h2><i>05</i>{titles[4]}</h2>', s5_content)

    # 模块 06：水彩星盘迷雾星云 SVG + 花瓣式四脑区均衡图 SVG
    scans = ''.join(f'<div>{escape(x)}</div>' for x in r['scan'][:2])
    s6_content = (
        f'<p class="caption anim"><span class="interactive-hint">中央是你今年已经点亮的闪耀领土，轻触外圈任意星云，收获一条新年阅读小建议。</span></p>'
        f'<div class="canvas-stage anim"><div id="fog-svg"></div></div>'
        f'<div class="canvas-stage anim"><div id="radar"></div></div>'
        f'<div class="notes-strip anim">{scans}</div>'
    )
    s6 = slide('s6', 't-6', '第三幕 · 新年新风景', f'<h2><i>06</i>{titles[5]}</h2>', s6_content)

    # 模块 07：三阶云梯路径 SVG + 点亮星芒印章（无原生 checkbox）
    s7_content = (
        f'<div class="preview-only notes-strip">{paragraphs([v["reason"] + " · " + "、".join(v["books"]) for v in r["fog"].values()], "poetic")}</div>'
        f'<p id="route-reason" class="poetic anim"></p>'
        f'<div class="canvas-stage anim"><div id="ladder-svg"></div></div>'
        f'<div class="anim wish-picker">'
        f'<p class="caption">点亮 1–2 颗 {r["year"] + 1} 新年愿望星芒，定制你的 Q1 轻松书单：</p>'
        f'<div class="star-picks" id="star-picks"></div>'
        f'<p id="status" class="caption" aria-live="polite" style="color:var(--jade);font-weight:600"></p>'
        f'<button class="plan btn-primary" style="width:100%">领取 {r["year"] + 1} Q1 新年阅读小计划 ↓</button>'
        f'</div>'
    )
    s7 = slide('s7', 't-7', '第三幕 · 新年新风景', f'<h2><i>07</i>{titles[6]}</h2>', s7_content)

    # 模块 08：三枚博物馆纪念书签风行动卡
    s8_content = (
        f'<p class="poetic anim">这一年的每一次阅读都值得被好好珍藏。带上这份新年行囊，祝你 {r["year"] + 1} 开卷皆欢喜！</p>'
        f'<div class="bookmark-cards anim">'
        f'<button id="brain" class="bm-card"><div><strong>珍藏 {y} 第二大脑</strong><span>结构化 Markdown 知识库 · 适配 Obsidian / Notion</span></div><em>↓</em></button>'
        f'<button id="twin" class="bm-card"><div><strong>唤醒 {y} 认知分身</strong><span>复制 Prompt 粘贴到 WorkBuddy，与今年的自己对话</span></div><em>⎘</em></button>'
        f'<button class="plan bm-card"><div><strong>带走 {r["year"] + 1} Q1 新年书单</strong><span>已点亮星芒的三阶书单与每月前导小建议</span></div><em>↓</em></button>'
        f'</div>'
        f'<p id="notice" class="caption anim" role="status" style="color:var(--jade)"></p>'
    )
    s8 = slide('s8', 't-8', '终章 · 岁末珍藏与贺岁', f'<h2><i>08</i>{titles[7]}</h2>', s8_content)

    # 模块 09：东方水彩画册级 1500×2000 分享海报
    s9_content = (
        f'<div class="preview-only notes-strip">{paragraphs(r["cards"][0], "poetic")}</div>'
        f'<div class="poster-wrap anim">'
        f'<div class="text-tabs" id="tabs"></div>'
        f'<canvas width="1500" height="2000" aria-label="分享卡预览"></canvas>'
        f'<button id="png" class="btn-primary">保存岁末贺岁海报 PNG ↓</button>'
        f'<p id="poster-privacy" class="caption" style="text-align:center">1500×2000 喜庆水彩画册海报 · 当前卡片不含私人原话与书单</p>'
        f'</div>'
    )
    s9 = slide('s9', 't-9', '终章 · 岁末珍藏与贺岁', f'<h2><i>09</i>{titles[8]}</h2>', s9_content, is_last=True)

    slides_html = ''.join([cover, s1, s1b, s2, s3, s3b, s4, s5, s6, s7, s8, s9])
    default_theme = r.get('theme', 'watercolor')

    return (
        f'<!doctype html><html lang="zh-CN" data-theme="{escape(default_theme)}"><meta charset="utf-8">'
        f'<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">'
        f'<meta name="referrer" content="no-referrer">'
        f'<meta http-equiv="Content-Security-Policy" content="default-src \'none\';style-src \'unsafe-inline\';script-src \'unsafe-inline\';img-src data:;base-uri \'none\';form-action \'none\'">'
        f'<title>{y} 年度阅读手记 · 读书搭子</title>'
        f'<style>{css}</style>'
        f'{journal}<details id="archive"><summary>附录 · 原版图表、书目与个人导出</summary>'
        f'<div class="stage">'
        f'<div class="phone">'
        f'<div class="story-bar">'
        f'<div class="story-segs" id="story-segs"></div>'
        f'<div class="story-top"><span class="story-brand"><b>读书搭子</b>{y}</span>'
        f'<div class="theme-switcher" id="theme-switcher" role="group" aria-label="切换皮肤">'
        f'<button data-theme="watercolor">水彩</button><button data-theme="magazine">杂志</button><button data-theme="starry">星夜</button>'
        f'</div>'
        f'<span class="story-page" id="story-page">01 / 12</span></div>'
        f'</div>'
        f'<main class="deck" id="deck">{slides_html}</main>'
        f'<button id="ask">追问搭子 ↗</button>'
        f'</div>'
        f'<div class="desk-nav" aria-label="翻页控制">'
        f'<button id="prev-slide" title="上一页">↑</button>'
        f'<div class="desk-dots" id="desk-dots"></div>'
        f'<button id="next-slide" title="下一页">↓</button>'
        f'</div>'
        f'</div>'
        f'</details><aside hidden>'
        f'<div class="aside-bar"><h3>带去 WorkBuddy 追问</h3><button id="close">关闭 ×</button></div>'
        f'<p>编辑问题，复制后粘贴到 WorkBuddy 对话。</p>'
        f'<textarea aria-label="追问"></textarea>'
        f'<button id="copy" class="btn-primary" style="width:100%">复制问题</button>'
        f'</aside>'
        f'<script id="data" type="application/json">{payload}</script>'
        f'<script>{js}</script></html>'
    )
