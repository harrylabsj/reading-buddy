import { createHash } from 'node:crypto';
import { acquireGatewayLease, requestState, saveRequestState, recordGatewayFailure } from './storage.mjs';

// Local budgets, not official quotas. Only the expert uses the new normal limits.
const MINUTE = 60_000,
  HOUR = 60 * MINUTE,
  DAY = 24 * HOUR;
const direct =
  typeof __READING_DIRECT_EXPERT__ !== 'undefined'
    ? __READING_DIRECT_EXPERT__
    : process.env.READING_AUTH_MODE === 'expert-direct';
const normal = direct ? [12, 60, 180] : [10, 40, 120];
const recovery = [6, 20, 60];
const pace = Number(process.env.READING_GATEWAY_PACE_MS);
const minimum = !direct && process.env.NODE_TEST_CONTEXT && pace === 0 ? 0 : direct ? 2000 : 3000;
const interval = Number.isFinite(pace) ? Math.max(minimum, Math.min(pace, MINUTE)) : minimum;
const warning =
  '微信读书提示你的账号已被限制使用 API（-2038 或同类限制）。读书搭子已停止联网，不会自动重试。可继续使用本机记录。请先在微信读书确认限制已解除，再明确告诉我“已确认解封”。';
const stopped = () => Object.assign(new Error(warning), { status: 423, restricted: true });
let taskId;
export function setExpertTask(id) {
  // Opaque turn ID only. No conversation content or raw host identifiers on disk.
  taskId = createHash('sha256').update(id).digest('hex').slice(0, 32);
}
function budgetDeadline(starts, limits) {
  return Math.max(
    0,
    ...[MINUTE, HOUR, DAY].map((span, i) => (starts.length >= limits[i] ? starts.at(-limits[i]) + span : 0)),
  );
}
function localDeadline(state, now) {
  const base = budgetDeadline(state.starts, normal);
  // The temporary lower caps expire exactly at the end of the recovery period.
  return state.recoveryUntil > now
    ? Math.max(base, Math.min(state.recoveryUntil, budgetDeadline(state.starts, recovery)))
    : base;
}
function deadline(state, now) {
  return Math.max(state.retryAfter, localDeadline(state, now));
}
export function protectionStatus(identity) {
  const state = requestState(identity),
    now = Date.now(),
    until = deadline(state, now);
  return {
    restricted: state.restricted,
    requiresConfirmation: state.restricted,
    warning: state.restricted ? warning : null,
    recoveryUntil: state.recoveryUntil > now ? new Date(state.recoveryUntil).toISOString() : null,
    retryAt: !state.restricted && until > now ? new Date(until).toISOString() : null,
  };
}
export function confirmRecovery(identity) {
  const release = acquireGatewayLease(identity);
  try {
    const state = requestState(identity);
    if (!state.restricted) throw Object.assign(Error('当前没有待确认的账号限制。'), { status: 400 });
    state.restricted = false;
    state.recoveryUntil = Date.now() + 72 * HOUR;
    state.failures = 0;
    saveRequestState(identity, state); // preserve starts, task counts and Retry-After
    return protectionStatus(identity);
  } finally {
    release();
  }
}
function paused(until, local = false) {
  const retryAt = new Date(until).toISOString();
  const reason = local ? '已达到本机请求上限' : '微信读书请求已暂停';
  return Object.assign(Error(`${reason}，请使用本机记录。最早可在 ${retryAt} 后按需操作，不要自动重试。`), {
    status: 429,
    retryAt,
  });
}
async function reserve(identity, state) {
  const last = state.starts.at(-1) ?? 0;
  for (;;) {
    const now = Date.now(),
      until = deadline(state, now);
    if (until > now) throw paused(until, until > state.retryAfter);
    const gap = state.recoveryUntil > now ? Math.max(5000, interval) : interval;
    if (last > now) throw paused(last + gap, true);
    if (last + gap <= now) break;
    await new Promise((resolve) => setTimeout(resolve, last + gap - now));
  }
  const now = Date.now();
  state.tasks = state.tasks.filter((t) => t.at > now - DAY);
  if (direct) {
    if (!taskId) throw Object.assign(Error('没有有效任务编号，未联网。'), { status: 400 });
    // If the host omits turn identity, rotating client-generated IDs must not
    // buy another burst. Count all attempts in this credential's rolling window.
    if (
      !process.env.CODEBUDDY_TURN_ID?.trim() &&
      state.starts.length >= 12 &&
      state.starts.at(-12) + 5 * MINUTE > now
    )
      throw paused(state.starts.at(-12) + 5 * MINUTE, true);
    if (state.tasks.filter((t) => t.id === taskId).length >= 12)
      throw Object.assign(Error('本次任务已达 12 次请求上限，已停止，余下内容使用本机资料。'), {
        status: 429,
      });
    state.tasks.push({ id: taskId, at: now });
  }
  state.starts = state.starts.filter((t) => t > now - DAY);
  state.starts.push(now);
  state.retryAfter = localDeadline(state, now);
  saveRequestState(identity, state);
}
function retryAfter(response, now) {
  const raw = response.headers?.get?.('retry-after')?.trim();
  if (!raw) return 0;
  const value = /^\d+(\.\d+)?$/.test(raw) ? now + Number(raw) * 1000 : Date.parse(raw);
  return Number.isNaN(value) ? 0 : Math.min(Math.ceil(value), 8.64e15);
}
function checkResponse(identity, state, response, data) {
  const parts = [data, data?.data, data?.error];
  const codes = parts.flatMap((d) => [d?.errcode, d?.errCode, d?.code]).map(Number);
  const message = parts
    .flatMap((d) => [d?.errmsg, d?.message, d?.errMsg, d?.msg, d?.err_msg])
    .filter((s) => typeof s === 'string')
    .join(' ');
  const now = Date.now(),
    until = retryAfter(response, now);
  if (
    codes.includes(-2038) ||
    /(?:^|[^0-9])-2038(?!\d)/.test(message) ||
    /账[号户](?:已被|已|被)?限制使用|账[号户](?:已)?受限|封禁|封号|封停|account (?:banned|blocked)/i.test(
      message,
    )
  ) {
    state.restricted = true;
    state.retryAfter = Math.max(state.retryAfter, until);
    state.recoveryUntil = 0;
    try {
      saveRequestState(identity, state);
    } catch {
      throw Object.assign(Error(warning + ' 本机未能保存限制状态，请勿再次联网。'), {
        status: 423,
        restricted: true,
      });
    }
    recordGatewayFailure('rate_limited', identity);
    throw stopped();
  }
  if (
    [403, 429].some((c) => response.status === c || codes.includes(c)) ||
    (response.status === 503 && until > now) ||
    /频繁|限流|请求过多|超过请求上限|风控|禁止访问|too many requests|rate[ _-]?limit/i.test(message)
  ) {
    state.retryAfter = Math.max(state.retryAfter, now + HOUR, until);
    saveRequestState(identity, state);
    recordGatewayFailure('rate_limited', identity);
    throw paused(state.retryAfter);
  }
  if (codes.includes(401) && response.status !== 401)
    throw Object.assign(Error('微信读书授权失效，请重新配置授权。'), { status: 401 });
  if (response.status === 499 || codes.includes(499))
    throw Object.assign(Error('微信读书返回 499，已停止本次任务。请检查请求参数，不能仅据此判断账号受限。'), {
      status: 499,
    });
}

export async function withGatewayLimit(identity, run, { incremental = false } = {}) {
  const release = acquireGatewayLease(identity);
  try {
    const state = requestState(identity);
    if (state.restricted) throw stopped();
    const last = state.starts.at(-1);
    if (incremental && last !== undefined && last + DAY > Date.now())
      throw paused(Math.max(last + DAY, state.retryAfter), true);
    let attempted = false;
    try {
      const result = await run(
        async () => {
          await reserve(identity, state);
          attempted = true;
        },
        (response, data) => checkResponse(identity, state, response, data),
      );
      if (attempted && state.failures) {
        state.failures = 0;
        saveRequestState(identity, state);
      }
      return result;
    } catch (error) {
      if (direct && attempted && ![423, 429, 401].includes(error.status)) {
        state.failures++;
        if (state.failures >= 3) {
          state.failures = 0;
          state.retryAfter = Math.max(state.retryAfter, Date.now() + 30 * MINUTE);
          saveRequestState(identity, state);
          throw Object.assign(paused(state.retryAfter), {
            message: '连续 3 次请求异常，已暂停联网至少 30 分钟，请使用本机资料。',
          });
        }
        saveRequestState(identity, state);
      }
      throw error;
    }
  } finally {
    release();
  }
}
