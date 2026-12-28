"""读书搭子年度认知年鉴入口：支持多数据源清洗、4 套自适应模板与 3 套唯美视觉皮肤。"""
import argparse
import os
import json
from pathlib import Path
from src.insights import apply_insights
from src.weread_client import Gateway, load
from src.sources import load_obsidian, load_daily_reports, load_snapshot
from src.demo_data import demo
from src.analyzer import analyze
from src.render_markdown import assets, markdown
from src.render_html import render


def generate(books, year, out, source='本地记录 · 离线分析，书城未核验', lookup=None,
             insights=None, daily=None, template='auto', theme='watercolor'):
    if insights:
        table, line = apply_insights(books, year, insights)
        source += ' · 含语义精读'
    else:
        source += ' · 本地规则分析'

    r = analyze(books, year, source, lookup, daily=daily, template=template, theme=theme)
    if insights:
        if table:
            r['table'] = table
        elif insights.get('book_debates'):
            r['table'] = insights['book_debates']
        if line:
            r['signals'][3] = r['cards'][1][1] = line
        if insights.get('custom_fog'):
            r['fog'] = insights['custom_fog']
        if insights.get('custom_scan'):
            r['scan'] = insights['custom_scan']
    a = assets(r)
    root = Path(out)
    files = {
        f'{year}_annual_cognitive_report.html': render(r, a),
        f'{year}_annual_cognitive_report.md': markdown(r, a),
        f'assets/{year}_second_brain.md': a['brain'],
        f'assets/{year}_cognitive_twin_prompt.md': a['twin'],
        f'assets/{year+1}_q1_reading_plan.md': a['plan'],
    }
    (root / 'assets').mkdir(parents=True, exist_ok=True)
    for name, text in files.items():
        (root / name).write_text(text, encoding='utf8')
    return r


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument('--demo', action='store_true', help='使用模拟记录')
    mode.add_argument('--input', type=Path, help='本地 JSON 文件')
    mode.add_argument('--obsidian', type=Path, help='Obsidian 微信读书笔记目录（如 Hbrain/raw/微信读书）')
    mode.add_argument('--snapshot', type=Path, help='ReadingBuddy 本地快照 JSON 文件')
    mode.add_argument('--api-key', help='微信读书密钥，建议使用环境变量')
    parser.add_argument('--daily-dir', type=Path, help='可选：逐日微信读书日报目录（用于月度心律曲线与累计里程碑）')
    parser.add_argument('--progress-snapshot', type=Path, help='可选：配合 --obsidian 补全阅读进度的快照文件')
    parser.add_argument('--year', type=int, default=2026, help='年鉴年份')
    parser.add_argument('--out', type=Path, default=Path('output'), help='输出目录')
    parser.add_argument('--insights', type=Path, help='WorkBuddy 语义标注 JSON')
    parser.add_argument('--template', choices=['auto', 'deep', 'steady', 'story', 'light'], default='auto', help='读者模板（默认自动识别）')
    parser.add_argument('--theme', choices=['watercolor', 'magazine', 'starry'], default='watercolor', help='默认视觉皮肤')
    args = parser.parse_args()
    try:
        extra = json.loads(args.insights.read_text(encoding='utf8')) if args.insights else None
        daily = load_daily_reports(args.daily_dir, args.year) if args.daily_dir else None
        if args.demo:
            generate(demo(), args.year, args.out, '演示版 · 章节、划线与想法均为模拟，离线书单未经书城核验',
                     insights=extra, daily=daily, template=args.template, theme=args.theme)
        elif args.obsidian:
            books = load_obsidian(args.obsidian, args.year, args.progress_snapshot)
            generate(books, args.year, args.out, 'Obsidian 微信读书全量笔记 · 已自动清洗未翻开书架噪声',
                     insights=extra, daily=daily, template=args.template, theme=args.theme)
        elif args.snapshot:
            books = load_snapshot(args.snapshot, args.year)
            generate(books, args.year, args.out, '本机 ReadingBuddy 历史快照 · 已自动清洗未翻开书架噪声',
                     insights=extra, daily=daily, template=args.template, theme=args.theme)
        elif args.input:
            generate(load(args.input), args.year, args.out, insights=extra, daily=daily, template=args.template, theme=args.theme)
        else:
            key = args.api_key or os.getenv('WEREAD_API_KEY')
            if not key:
                parser.error('请选择 --demo、--obsidian、--snapshot、--input 或设置 WEREAD_API_KEY')
            api = Gateway(key)
            generate(api.fetch(args.year), args.year, args.out,
                     '微信读书 · 进度为最近快照，专辑仅计最后收听日，阅读入口不保证全文权限',
                     api.lookup, extra, daily=daily, template=args.template, theme=args.theme)
    except (ValueError, KeyError, TypeError, AttributeError, OSError) as e:
        parser.error(f'请检查数据格式、目录或微信读书连接。{e}')
    print('已生成年度网页、Markdown 和三份资产：', args.out.resolve())


if __name__ == '__main__':
    main()
