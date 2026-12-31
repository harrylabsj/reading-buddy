// This is the only network-capable entry point in the expert. No generic gateway,
// credential import, background jobs or recursive sync.
process.env.READING_AUTH_MODE = 'expert-direct';
import { randomUUID } from 'node:crypto';
const { protectionStatus, confirmRecovery, setExpertTask } = await import('./gateway-limit.mjs');
const { getKey, readProfile, accountId } = await import('./storage.mjs');
const { gatewayCall, syncAll, syncYear, fetchBookNotes, WEREAD_SKILL_VERSION } = await import('./weread.mjs');
const { expertVersion } = await import('./versions.mjs');
const { cacheBookCovers } = await import('./covers.mjs');

async function run(args) {
  const [cmd, book] = args;
  const configured = !!getKey();
  if (cmd === 'confirm-unblocked' && args.length === 2 && book === '--confirmed') {
    if (!configured) throw new Error('没有可确认的当前微信读书账户。');
    return {
      ...confirmRecovery(accountId()),
      message: '已记录你确认解封，开始 72 小时保护期。本次没有联网，不会自动恢复任务。',
    };
  }
  if (cmd === 'doctor' && args.length === 1) {
    const status = configured
      ? protectionStatus(accountId())
      : { restricted: false, requiresConfirmation: false, retryAt: null };
    const profile = configured ? readProfile() : null;
    const snapshot = profile?.snapshot;
    const syncedAt = snapshot?.syncedAt ?? null;
    return {
      version: expertVersion,
      onlineSupported: true,
      configured,
      cacheAvailable: !!snapshot || !!profile?.annualStats?.length,
      annualYears: profile?.annualStats?.map((row) => row.year) ?? [],
      authorizationVerified: false,
      protocol: WEREAD_SKILL_VERSION,
      syncedAt,
      taskId: randomUUID(),
      ...status,
    };
  }
  const supplied = args.at(-2) === '--task-id';
  const task = supplied ? args.at(-1) : null;
  if (supplied) {
    if (!/^[a-z0-9_-]{1,100}$/i.test(task)) throw new Error('任务编号无效。');
    args = args.slice(0, -2);
  }
  const annual = cmd === 'sync-year' && args.length === 3 && /^\d{4}$/.test(book);
  const verify = cmd === 'verify' && args.length === 2;
  const basic = cmd === 'sync' && args.length === 2;
  const covers = cmd === 'covers' && args.length === 2;
  const notes = cmd === 'notes' && args.length === 3 && /^[a-zA-Z0-9_-]{1,120}$/.test(book);
  if ((!verify && !basic && !covers && !notes && !annual) || args.at(-1) !== '--confirm-online')
    throw new Error(
      '请使用 doctor 自检。联网操作 sync、covers、notes <bookId> 或 sync-year <年份> 须明确授权，并附 --confirm-online --task-id <taskId>。',
    );
  if (covers) {
    // Static image CDN only: never touches the skill gateway or credential quota.
    const turn = process.env.CODEBUDDY_TURN_ID?.trim();
    if (!turn && !task) throw new Error('缺少任务编号。请使用本轮首次 doctor 返回的 taskId。');
    return cacheBookCovers({ limit: 200 });
  }
  if (!configured)
    throw new Error('微信读书尚未连接。可继续离线阅读。');
  const status = protectionStatus(accountId());
  if (status.restricted) throw Object.assign(Error(status.warning), { status: 423 });
  const turn = process.env.CODEBUDDY_TURN_ID?.trim();
  if (!turn && !task) throw new Error('缺少任务编号，未联网。请使用本轮首次 doctor 返回的 taskId。');
  setExpertTask(turn || task);
  if (verify) {
    // One authenticated, schema-checked response. Never return the statistics
    // to the model, refresh a profile or perform an automatic retry.
    await gatewayCall('/readdata/detail', {mode:'weekly'});
    return {authorizationVerified:true,version:expertVersion};
  }
  if (annual) return syncYear(Number(book));
  if (basic) {
    const result = await syncAll({ scope: 'basic', force: false });
    if (result.error)
      throw Object.assign(new Error(result.error), { status: result.errorStatus, retryAt: result.retryAt });
    const current = readProfile().snapshot;
    return {
      cached: result.skipped,
      syncedAt: current.syncedAt,
      totals: current.totals,
      warnings: current.warnings,
      scope: '周月统计、书架及最近100本笔记目录，不包含笔记正文或全年明细',
    };
  }
  const result = await fetchBookNotes(book, { force: false, pageLimit: 1 });
  return {
    ...result,
    scope: '仅合并所选书的划线与个人想法，历史记录保留。未结束时由读者决定是否继续下一页。',
  };
}
try {
  console.log(JSON.stringify({ ok: true, ...(await run(process.argv.slice(2))) }));
} catch (e) {
  const message =
    e.status || (e.constructor === Error && !e.code) ? e.message : '本机资料无法读取或保存，请检查数据目录。';
  console.error(
    JSON.stringify({
      ok: false,
      restricted: e.status === 423,
      requiresConfirmation: e.status === 423,
      message: message.replace(/wrk-[\w-]+/g, '[已隐藏]'),
      retryAt: e.retryAt ?? null,
    }),
  );
  process.exitCode = 1;
}
