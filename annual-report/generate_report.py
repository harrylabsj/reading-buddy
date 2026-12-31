"""读书搭子年度认知年鉴入口：支持多数据源清洗、4 套自适应模板与 3 套唯美视觉皮肤。"""
import argparse
import os
import json
import sys
from tempfile import NamedTemporaryFile
from pathlib import Path
from src.insights import apply_insights, validate_extensions
from src.sources import load_obsidian, load_daily_reports, load_snapshot, load
from src.demo_data import demo
from src.analyzer import analyze
from src.render_markdown import assets, markdown
from src.render_html import render


DEMO_OUTPUT = Path(__file__).resolve().parent / 'output'


def private_output(year):
    return Path.home() / '.reading-buddy' / 'annual-reports' / str(year)


def write_private(target, text):
    # Create privately from the first byte; replacing also fixes old file modes.
    tmp = NamedTemporaryFile(dir=target.parent, mode='w', encoding='utf8', delete=False)
    try:
        with tmp:
            tmp.write(text)
        os.replace(tmp.name, target)
    finally:
        Path(tmp.name).unlink(missing_ok=True)


def generate(books, year, out, source='本地记录 · 离线分析，书城未核验', lookup=None,
             insights=None, daily=None, template='auto', theme='watercolor', *, demo_only=False,
             with_markdown=False, story=None):
    root = Path(out).resolve()
    demo_root = DEMO_OUTPUT.resolve()
    repo_root = Path(__file__).resolve().parent
    if not demo_only and (
        root.is_relative_to(demo_root)
        or (with_markdown and (root / 'assets').resolve().is_relative_to(demo_root))
        or root == repo_root
        or root.is_relative_to(repo_root / 'src')
    ):
        raise ValueError('output 及源码目录仅存放演示或源码文件，请为私人年报选择其他目录。')
    table, line, custom_fog, custom_scan = [], '', None, None
    if insights is not None:
        table, line = apply_insights(books, year, insights)
        custom_fog, custom_scan = validate_extensions(insights)
        source += ' · 含 WorkBuddy 语义精读（AI 分析，非个人原话）'
    elif story:
        source += ' · 模型精读，原文由本机核对'
    else:
        source += ' · 本地规则分析'

    r = analyze(books, year, source, lookup, daily=daily, template=template, theme=theme, story=story)
    if insights is not None:
        if table:
            r['table'] = table
        if line:
            r['signals'][3] = r['cards'][1][1] = line
        if custom_fog is not None:
            r['fog'] = custom_fog
        if custom_scan is not None:
            r['scan'] = custom_scan
    a = assets(r)
    # The interactive report embeds its own data; no companion files are needed.
    files = {f'{year}_annual_cognitive_report.html': render(r, a)}
    if with_markdown:
        files.update({
            f'{year}_annual_cognitive_report.md': markdown(r, a),
            f'assets/{year}_second_brain.md': a['brain'],
            f'assets/{year}_cognitive_twin_prompt.md': a['twin'],
            f'assets/{year+1}_q1_reading_plan.md': a['plan'],
        })
    # Do not change permissions on existing user-selected directories.
    for directory in [*reversed(root.parents), root]:
        if not directory.exists():
            directory.mkdir(mode=0o700, exist_ok=True)
    if with_markdown:
        (root / 'assets').mkdir(mode=0o700, exist_ok=True)
    for name, text in files.items():
        write_private(root / name, text)
    return r


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    mode = parser.add_mutually_exclusive_group(required=True)
    mode.add_argument('--demo', action='store_true', help='使用模拟记录')
    mode.add_argument('--input', type=Path, help='本地 JSON 文件')
    mode.add_argument('--obsidian', type=Path, help='Obsidian 微信读书笔记目录（如 Hbrain/raw/微信读书）')
    mode.add_argument('--snapshot', type=Path, help='ReadingBuddy 本地快照 JSON 文件')
    parser.add_argument('--daily-dir', type=Path, help='可选：逐日微信读书日报目录（用于月度心律曲线与累计里程碑）')
    parser.add_argument('--progress-snapshot', type=Path, help='可选：配合 --obsidian 补全阅读进度的快照文件')
    parser.add_argument('--year', type=int, default=2026, help='年鉴年份')
    parser.add_argument('--out', type=Path, help='输出目录（私人年报默认保存到用户主目录）')
    parser.add_argument('--insights', type=Path, help='WorkBuddy 语义标注 JSON')
    parser.add_argument('--template', choices=['auto', 'deep', 'steady', 'story', 'light'], default='auto', help='读者模板（默认自动识别）')
    parser.add_argument('--theme', choices=['watercolor', 'magazine', 'starry'], default='watercolor', help='默认视觉皮肤')
    parser.add_argument('--with-markdown', action='store_true', help='另存 Markdown 总报告、知识库、分身提示词和阅读计划')
    args = parser.parse_args()
    demo_only = args.demo and not args.insights and not args.daily_dir
    if args.out is None:
        args.out = DEMO_OUTPUT if demo_only else private_output(args.year)
    try:
        extra = json.loads(args.insights.read_text(encoding='utf8')) if args.insights else None
        daily = load_daily_reports(args.daily_dir, args.year) if args.daily_dir else None
        options = dict(insights=extra, daily=daily, template=args.template, theme=args.theme,
                       with_markdown=args.with_markdown)
        if args.demo:
            generate(demo(), args.year, args.out, '演示版 · 章节、划线与想法均为模拟，离线书单未经书城核验',
                     demo_only=demo_only, **options)
        elif args.obsidian:
            books = load_obsidian(args.obsidian, args.year, args.progress_snapshot)
            generate(books, args.year, args.out, 'Obsidian 微信读书全量笔记 · 已自动清洗未翻开书架噪声', **options)
        elif args.snapshot:
            books = load_snapshot(args.snapshot, args.year)
            generate(books, args.year, args.out, '本机 ReadingBuddy 历史快照 · 已自动清洗未翻开书架噪声', **options)
        elif args.input:
            generate(load(args.input), args.year, args.out, **options)
    except (ValueError, KeyError, TypeError, AttributeError, OSError) as e:
        parser.error(f'请检查本地数据格式和目录。{e}')
    print('已生成交互版年报：', args.out.resolve() / f'{args.year}_annual_cognitive_report.html')
    if args.with_markdown:
        print('另存 Markdown 总报告和三份资产：', args.out.resolve())


if __name__ == '__main__':
    main()
