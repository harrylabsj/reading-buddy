// Local artifacts have independent release lines. These are not marketplace statuses.
export const coreVersion = '1.1.0';
export const skillVersion = '0.9.2';
export const expertVersion = '3.0.2';
export const connectorVersion = '0.3.0';
export const legacyConnectorVersion = '0.2.0';

// The wire version is not a package release or an instruction to install a URL.
export function protocolVersion(value) {
  return typeof value === 'string' && /^\d{1,6}\.\d{1,6}\.\d{1,6}$/.test(value) ? value : null;
}

export function newerProtocol(current, candidate) {
  if (!protocolVersion(candidate)) return current;
  if (!protocolVersion(current)) return candidate;
  const parts = current.split('.').map(Number);
  for (const [i, n] of candidate.split('.').map(Number).entries()) {
    if (n !== parts[i]) return n > parts[i] ? candidate : current;
  }
  return current;
}

export function runtimeInfo(channel) {
  if (!['expert', 'connector', 'skill'].includes(channel)) {
    throw Object.assign(new Error(`未知运行渠道：${channel}`), { status: 400 });
  }
  const product =
    channel === 'expert'
      ? { expert: expertVersion, builtInSkill: expertVersion }
      : channel === 'connector'
        ? { connector: connectorVersion }
        : { standaloneSkill: skillVersion };
  return {
    channel,
    versions: { core: coreVersion, ...product },
    onlineSupported: channel !== 'expert',
    marketplaceVersion: null,
    updateHint:
      '仅代表当前任务运行的版本，无法确认市场最新版。请核对任务在云电脑还是这台电脑运行；更新后在目标任务重新自检。',
  };
}

export function protocolHint(mode) {
  const target = mode === 'workbuddy' ? 'WorkBuddy 连接器' : mode === 'skill' ? '独立 Skill' : '本地服务';
  return `微信读书网关协议与产品版本不同。请核对当前任务所用${target}的兼容更新，不要因此更换凭证。`;
}
