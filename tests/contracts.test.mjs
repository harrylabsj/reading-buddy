import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { annual, annualHtml } from '../server/reading-assets.mjs';
import {
  coreVersion,
  skillVersion,
  expertVersion,
  connectorVersion,
  legacyConnectorVersion,
} from '../server/versions.mjs';

const read = (path) => readFileSync(new URL('../' + path, import.meta.url), 'utf8');
const json = (path) => JSON.parse(read(path));

function skillManifest(path) {
  const frontmatter = read(path).split(/^---\s*$/m)[1];
  return frontmatter.match(/^version:\s*([\d.]+)\s*$/m)?.[1];
}

test('local version lines match their manifests and README, independently of submission history', () => {
  const expert = 'experts/reading-buddy-expert';
  assert.equal(json('package.json').version, coreVersion);
  assert.equal(json('package-lock.json').packages[''].version, coreVersion);
  assert.equal(json(`${expert}/.codebuddy-plugin/plugin.json`).version, expertVersion);
  assert.equal(skillManifest(`${expert}/skills/reading-buddy/SKILL.md`), expertVersion);
  assert.equal(skillManifest('skills/reading-buddy/SKILL.md'), skillVersion);
  assert.equal(skillManifest('workbuddy/skills/reading-buddy/SKILL.md'), connectorVersion);
  assert.equal(json('workbuddy/connector-meta.json').version, legacyConnectorVersion);

  const readme = read('README.md');
  for (const [name, version] of Object.entries({
    'Node 核心': coreVersion,
    '双模式专家（含内置 Skill）': expertVersion,
    '独立 Skill': skillVersion,
    新构建连接器: connectorVersion,
    历史连接器: legacyConnectorVersion,
  })) {
    assert.ok(readme.includes(`| ${name} | ${version} |`), `${name}: expected ${version}`);
  }
});

test('annual contract: local bookmark year, selected evidence and a private-text-free default card', () => {
  const { instant, dates, private: text } = json('annual-report/tests/annual-contract.json');
  const id = 'a'.repeat(64);
  const entry = {
    id,
    key: 'book-a',
    savedAt: instant,
    title: text.title,
    question: text.question,
    judgment: text.thought,
    source: { kind: 'manual', excerpt: text.quote },
  };
  for (const [timeZone, date] of Object.entries(dates)) {
    const year = Number(date.slice(0, 4));
    const profile = { settings: { timeZone }, bookmarkEntries: [entry], favorites: [id] };
    const request = { year, ids: [id], quoteIds: [id] };
    const report = annual(profile, 'report', request);
    assert.equal(report.entries[0].date, date);
    assert.equal(report.entries[0].judgment, text.thought);
    assert.equal(report.highlights[0].excerpt, text.quote);
    assert.equal(report.count, 1);
    assert.equal(report.bookTitles.length, 1);
    assert.equal(report.finishedBooks, undefined);
    assert.equal(report.totalHours, undefined);
    assert.throws(() => annual(profile, 'report', { ...request, year: year - 1 }), /不属于所选年份/);
    const html = annualHtml(report);
    assert.match(html, /id="choice0"[^>]*checked/);
    const encoded = html.match(/src="data:image\/svg\+xml;base64,([^"]+)"/)[1];
    const card = Buffer.from(encoded, 'base64').toString();
    assert.match(card, /年度一问/);
    for (const value of Object.values(text)) assert.ok(!card.includes(value));
  }
});
