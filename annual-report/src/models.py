"""以单书单年为单位，保留来源日历日期；快照时间戳按账户时区转换。"""
import re
from dataclasses import dataclass, field
from datetime import date
from typing import Optional

_ISO_DAY = re.compile(r'^\d{4}-\d{2}-\d{2}$')


def _is_num(value):
    return isinstance(value, (int, float)) and not isinstance(value, bool)


def _is_int(value):
    return isinstance(value, int) and not isinstance(value, bool)


@dataclass
class Day:
    date: str
    minutes: Optional[float] = None
    hour: Optional[int] = None
    chapter: str = ""


@dataclass
class Note:
    date: str
    quote: str = ""
    thought: str = ""
    readers: Optional[int] = None
    chapter: str = ""
    topic: str = ""
    stance: str = ""


@dataclass
class Book:
    title: str
    year: int
    progress: Optional[int] = None
    author: str = "佚名"
    domain: str = ""
    country: str = ""
    published: int = 0
    fiction: Optional[bool] = None
    aesthetic: Optional[float] = None
    audio: bool = False
    chapter: str = ""
    intro: str = ""
    link: str = ""
    note_count: int = 0
    days: list = field(default_factory=list)
    notes: list = field(default_factory=list)

    @property
    def active(self):
        return bool(self.days or self.notes or self.progress)

    @classmethod
    def parse(cls, row):
        if not isinstance(row, dict):
            raise ValueError('书籍记录必须是对象')
        b = cls(**{**row, 'days': [Day(**d) for d in (row.get('days') or [])],
                   'notes': [Note(**n) for n in (row.get('notes') or [])]})
        if not isinstance(b.title, str) or not b.title.strip() or not _is_int(b.year) or not 1 <= b.year <= 9999:
            raise ValueError('请检查书名和年份')
        if b.progress is not None and (not _is_int(b.progress) or not 0 <= b.progress <= 100):
            raise ValueError('阅读进度应在 0–100 之间')
        if b.aesthetic is not None and (not _is_num(b.aesthetic) or not 0 <= b.aesthetic <= 1):
            raise ValueError('审美权重应在 0–1 之间')
        if not _is_int(b.note_count) or b.note_count < 0:
            raise ValueError('笔记数量不能为负数')
        for item in b.days + b.notes:
            if not isinstance(item.date, str) or not _ISO_DAY.fullmatch(item.date) or date.fromisoformat(item.date).year != b.year:
                raise ValueError('日期须使用同年 YYYY-MM-DD')
        for d in b.days:
            if (d.minutes is not None and (not _is_num(d.minutes) or not 0 <= d.minutes <= 1440)) or (
                d.hour is not None and (not _is_int(d.hour) or not 0 <= d.hour < 24)
            ):
                raise ValueError('阅读时长或时段超出范围')
        return b
