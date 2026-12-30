// Calendar dates are already in the reader's time zone. UTC arithmetic avoids DST gaps.
export const reviewLabels = {
  weekly: '本周',
  monthly: '本月',
  'last-week': '上周',
  'last-month': '上月',
  today: '今天',
  yesterday: '昨天',
  custom: '指定日期',
};
export const reviewPeriods = Object.keys(reviewLabels);
export const cardKinds = ['card', ...reviewPeriods];
const dayMs = 86400000;
export const shiftDay = (day, amount) =>
  new Date(Date.parse(day + 'T12:00:00Z') + amount * dayMs).toISOString().slice(0, 10);
export function validDate(day) {
  return (
    typeof day === 'string' &&
    /^\d{4}-\d{2}-\d{2}$/.test(day) &&
    Number.isFinite(Date.parse(day)) &&
    shiftDay(day, 0) === day
  );
}
function invalid(message) {
  throw Object.assign(new Error(message), { status: 400 });
}
export function periodRange(today, period = 'weekly', { start, end } = {}) {
  if (period === 'custom') {
    if (!validDate(start) || !validDate(end) || start > end || end > today)
      invalid('请指定有效的起止日期（YYYY-MM-DD），开始不能晚于结束，结束不能晚于今天。');
    return { start, end };
  }
  if (start !== undefined || end !== undefined) invalid('仅 custom 周期支持指定起止日期。');
  const month = today.slice(0, 8) + '01';
  const monday = shiftDay(today, -((new Date(today + 'T12:00:00Z').getUTCDay() + 6) % 7));
  switch (period) {
    case 'today':
      return { start: today, end: today };
    case 'yesterday':
      return { start: shiftDay(today, -1), end: shiftDay(today, -1) };
    case 'weekly':
      return { start: monday, end: today };
    case 'last-week':
      return { start: shiftDay(monday, -7), end: shiftDay(monday, -1) };
    case 'monthly':
      return { start: month, end: today };
    case 'last-month': {
      const last = shiftDay(month, -1);
      return { start: last.slice(0, 8) + '01', end: last };
    }
    default:
      invalid('不支持的复盘周期。');
  }
}
export const inRange = (day, range) => validDate(day) && day >= range.start && day <= range.end;

// Only persist measured days, never prorate period totals. A later correction may be zero.
export function collectDays(...snapshots) {
  const rows = {};
  function add(date, seconds, fetchedAt) {
    if (!validDate(date) || !Number.isFinite(seconds) || seconds < 0) return;
    if (!rows[date] || Date.parse(fetchedAt) > Date.parse(rows[date].fetchedAt))
      rows[date] = { seconds, fetchedAt };
  }
  for (const snapshot of snapshots) {
    if (!snapshot) continue;
    for (const period of [snapshot.weekly, snapshot.monthly]) {
      if (!period) continue;
      for (const [date, seconds] of Object.entries(period.days || {}))
        if (inRange(date, period)) add(date, seconds, period.fetchedAt);
    }
    for (const [date, row] of Object.entries(snapshot.dailyHistory || {}))
      add(date, row.seconds, row.fetchedAt);
  }
  return rows;
}
export function retainDays(...snapshots) {
  const rows = collectDays(...snapshots);
  return Object.fromEntries(
    Object.keys(rows)
      .sort()
      .slice(-730)
      .map((date) => [date, rows[date]]),
  );
}

export function reviewStats(snapshot, period, range) {
  const totalDays = Math.round(1 + (Date.parse(range.end) - Date.parse(range.start)) / dayMs);
  const current = period === 'weekly' || period === 'monthly';
  const exact = current && snapshot?.[period];
  const valid = exact && exact.start === range.start && exact.end === range.end;
  const days = {};
  let fetchedAt = null;
  // Current week/month totals are authoritative. Never substitute another period's total.
  if (!current || valid) {
    const source = current ? { [period]: exact } : snapshot;
    for (const [date, row] of Object.entries(collectDays(source))) {
      if (!inRange(date, range)) continue;
      days[date] = row.seconds;
      if (!fetchedAt || Date.parse(row.fetchedAt) > Date.parse(fetchedAt)) fetchedAt = row.fetchedAt;
    }
  }
  const values = Object.values(days);
  const coveredDays = values.length;
  const recordedSeconds = coveredDays ? values.reduce((sum, value) => sum + value, 0) : null;
  const recordedReadDays = coveredDays ? values.filter((value) => value >= 60).length : null;
  const complete = coveredDays === totalDays;
  return {
    ...range,
    days,
    coveredDays,
    totalDays,
    recordedSeconds,
    recordedReadDays,
    fetchedAt: valid ? exact.fetchedAt : fetchedAt,
    source: valid ? 'period' : coveredDays ? 'daily' : 'none',
    partial: !current && coveredDays > 0 && !complete,
    totalSeconds: valid ? exact.totalSeconds : complete ? recordedSeconds : null,
    readDays: valid ? exact.readDays : complete ? recordedReadDays : null,
  };
}
export function coverageText(stats) {
  if (stats.source === 'period') return '';
  if (!stats.coveredDays) return '本期没有逐日时长记录，不代表没有阅读。';
  return `逐日快照覆盖 ${stats.coveredDays}/${stats.totalDays} 天，${stats.coveredDays < stats.totalDays ? '只统计有记录的日期，缺失日期不计为零。' : '按已记录数据汇总。'}当日同步可能未覆盖全天。`;
}
