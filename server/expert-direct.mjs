// This is the only network-capable entry point in the expert. No generic gateway,
// credential import, background jobs or recursive sync.
process.env.READING_AUTH_MODE = 'expert-direct';
const { getKey, readProfile, retryDeadline } = await import('./storage.mjs');
const { syncAll, fetchBookNotes, WEREAD_SKILL_VERSION } = await import('./weread.mjs');
const { expertVersion } = await import('./versions.mjs');

async function run(args) {
  const [cmd, book] = args;
  const configured = !!getKey();
  const snapshot = configured ? readProfile().snapshot : null;
  const syncedAt = snapshot?.syncedAt ?? null;
  if (cmd === 'doctor' && args.length === 1) {
    const deadline = configured ? retryDeadline() : 0;
    return { version: expertVersion, onlineSupported: true, configured, authorizationVerified: false,
      protocol: WEREAD_SKILL_VERSION, syncedAt, retryAt: deadline > Date.now() ? new Date(deadline).toISOString() : null };
  }
  const basic = cmd === 'sync' && args.length === 2;
  const notes = cmd === 'notes' && args.length === 3 && /^[a-zA-Z0-9_-]{1,120}$/.test(book);
  if ((!basic && !notes) || args.at(-1) !== '--confirm-online')
    throw new Error('仅支持 doctor、sync --confirm-online 或 notes <bookId> --confirm-online。需读者明确要求本次联网。');
  if (!configured) throw new Error('未配置有效的微信读书授权。请在本机运行环境私下配置，切勿发送密钥。可继续离线阅读。');
  if (basic) {
    const result = await syncAll({ scope: 'basic', force: false });
    if (result.error) throw Object.assign(new Error(result.error), {retryAt: result.retryAt});
    const current = readProfile().snapshot;
    return { cached: result.skipped, syncedAt: current.syncedAt, totals: current.totals,
      warnings: current.warnings, scope: '周月统计、书架及最近100本笔记目录，不包含笔记正文或全年明细' };
  }
  const result = await fetchBookNotes(book, { force: false, pageLimit: 1 });
  return { ...result, scope: '仅合并所选书的划线与个人想法，历史记录保留。未结束时由读者决定是否继续下一页。' };
}
try {
  console.log(JSON.stringify({ ok: true, ...await run(process.argv.slice(2)) }));
} catch (e) {
  const message = e.status || e.constructor === Error && !e.code ? e.message : '本机资料无法读取或保存，请检查数据目录。';
  console.error(JSON.stringify({ ok: false, message: message.replace(/wrk-[\w-]+/g,'[已隐藏]'), retryAt: e.retryAt ?? null }));
  process.exitCode = 1;
}
