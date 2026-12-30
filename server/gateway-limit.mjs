import { acquireGatewayLease, requestState, saveRequestState, recordGatewayFailure } from './storage.mjs';

// Local safety budgets, not official WeRead quotas. Every wire attempt counts.
const MINUTE = 60_000, HOUR = 60 * MINUTE, DAY = 24 * HOUR;
const windows = [[10, MINUTE], [40, HOUR], [120, DAY]];
const pace = Number(process.env.READING_GATEWAY_PACE_MS);
const direct = typeof __READING_DIRECT_EXPERT__ !== "undefined" && __READING_DIRECT_EXPERT__;
const minimum = !direct && process.env.NODE_TEST_CONTEXT && pace === 0 ? 0 : 3000;
const interval = Number.isFinite(pace) ? Math.max(minimum, Math.min(pace, MINUTE)) : minimum;

function paused(deadline, local = false) {
  const retryAt = new Date(deadline).toISOString();
  const reason = local ? '已达到本机请求上限' : '微信读书请求已暂停';
  return Object.assign(new Error(`${reason}，请使用本机记录。最早可在 ${retryAt} 后按需操作，不要自动重试。`), { status: 429, retryAt });
}

async function reserve(identity, state) {
  const last = state.starts.at(-1) ?? 0;
  const budget = budgetDeadline(state.starts);
  const deadline = Math.max(state.retryAfter, budget);
  for (;;) {
    const now = Date.now();
    if (deadline > now) throw paused(deadline, deadline === budget);
    if (last > now) throw paused(last + interval, true); // clock moved backwards
    const wait = last + interval - now;
    if (wait <= 0) break;
    await new Promise(resolve => setTimeout(resolve, wait));
  }
  const now = Date.now();
  state.starts = state.starts.filter(t => t > now - DAY);
  state.starts.push(now);
  state.retryAfter = budgetDeadline(state.starts);
  saveRequestState(identity, state); // even a timeout or crash consumes the slot
}

function budgetDeadline(starts) {
  return Math.max(0, ...windows.map(([limit, span]) => starts.length >= limit ? starts.at(-limit) + span : 0));
}

function retryAfter(response, now) {
  const raw = response.headers?.get?.('retry-after')?.trim();
  if (!raw) return 0;
  const value = /^\d+(\.\d+)?$/.test(raw) ? now + Number(raw) * 1000 : Date.parse(raw);
  return Number.isNaN(value) ? 0 : Math.min(value, 8.64e15);
}

// Fail fast on overlap rather than accumulating a backlog to replay after a pause.
export async function withGatewayLimit(identity, run, { incremental = false } = {}) {
  const release = acquireGatewayLease(identity);
  try {
    const state = requestState(identity);
    // The optional one-page import requires a quiet day. This is checked inside
    // the shared lease, so multiple processes cannot each claim the same day.
    const last = state.starts.at(-1);
    if (incremental && last !== undefined && last + DAY > Date.now())
      throw paused(Math.max(last + DAY, state.retryAfter), true);
    function checkResponse(response, data) {
      const code = Number(data?.errcode);
      const message = [data?.errmsg, data?.message, data?.errMsg, data?.msg, data?.err_msg]
        .filter(s => typeof s === 'string').join(' ');
      const blocked = response.status === 403 || code === 403 || /封禁|封号|封停|风控|账[号户]受限|禁止访问|account (?:banned|blocked)/i.test(message);
      const now = Date.now();
      const until = retryAfter(response, now);
      if (!blocked && response.status !== 429 && code !== 429 && !(response.status === 503 && until > now) &&
          !/频繁|限流|请求过多|超过请求上限|too many requests|rate[ _-]?limit/i.test(message)) return;
      state.retryAfter = Math.max(state.retryAfter, now + (blocked ? DAY : HOUR), until);
      saveRequestState(identity, state);
      recordGatewayFailure('rate_limited', identity);
      throw paused(state.retryAfter);
    }
    return await run(() => reserve(identity, state), checkResponse);
  } finally {
    release();
  }
}
