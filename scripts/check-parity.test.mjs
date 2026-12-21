import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const script = fileURLToPath(new URL('./check-parity.mjs', import.meta.url));
function check(t, change, args = []) {
  const root = mkdtempSync(join(tmpdir(), 'nav-parity-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const languages = ['en', 'ko'].map(language => {
    mkdirSync(join(root, language));
    for (const page of ['privacy', 'status']) writeFileSync(join(root, language, `${page}.mdx`), page);
    return { language, groups: [{ group: language, pages: [`/${language}/privacy`, `${language}/status`] }] };
  });
  change(languages[1].groups[0].pages, languages, root);
  writeFileSync(join(root, 'docs.json'), JSON.stringify({ navigation: { languages } }));
  return spawnSync(process.execPath, [script, root, ...args], { encoding: 'utf8' });
}

test('null navigation entries produce a machine-readable failure without a trace', t => {
  const result = check(t, (_, languages) => languages.push(null), ['--json']);
  assert.equal(result.status, 1);
  assert.deepEqual(JSON.parse(result.stdout), { schema_version: 1, status: 'fail', errors: 1 });
  assert.equal(result.stderr, '');
});

test('translated group labels and optional leading slashes are valid', t => {
  const result = check(t, pages => { pages[0] = 'ko/privacy'; });
  assert.equal(result.status, 0, result.stderr);
});

test('resolves literal document links and ignores examples and assets', t => {
  const result = check(t, (_, __, root) => {
    writeFileSync(join(root, 'en/privacy.mdx'), [
      '[Status](./status.mdx?view=all#section)',
      '<Card href="/ko/status" />',
      '![System diagram](/en/missing.png)',
      '[external](https://example.com/not-a-page)',
      '[fragment](#section)',
      '`[example](/en/not-real)`',
      '<!-- [comment](/en/not-real) -->',
      '```md',
      '[example](/en/not-real)',
      '```',
    ].join('\n'));
  });
  assert.equal(result.status, 0, result.stderr);
});

test('reports missing Markdown and MDX document links', t => {
  const result = check(t, (_, __, root) => {
    writeFileSync(join(root, 'en/privacy.mdx'), '[missing](./missing)\n<Card href="/ko/missing" />');
  });
  assert.equal(result.status, 1);
  assert.match(result.stderr, /link: en\/privacy\.mdx -> \.\/missing has no document/);
  assert.match(result.stderr, /link: en\/privacy\.mdx -> \/ko\/missing has no document/);
});

test('checks headings, explicit anchors and image alternatives outside examples', t => {
  const result = check(t, (_, __, root) => {
    writeFileSync(join(root, 'en/privacy.mdx'), [
      '---', 'title: Example', '---',
      '## First', '#### `Skipped`', '### Recovered',
      '<div id="shared" />', '## Another {#shared}',
      '![screenshot](example.png)', '<img src="example.png" data-alt="diagram" />',
      '```md', '###### Example', '<img src="example.png" />', '<div id="shared" />', '```',
    ].join('\n'));
  });
  assert.equal(result.status, 1);
  assert.match(result.stderr, /heading: en\/privacy\.mdx skips from h2 to h4/);
  assert.match(result.stderr, /anchor: en\/privacy\.mdx duplicates id "shared"/);
  assert.match(result.stderr, /non-descriptive alt "screenshot"/);
  assert.match(result.stderr, /img without alt/);
  const json = check(t, (_, __, root) => {
    writeFileSync(join(root, 'en/privacy.mdx'), '<img src="example.png" />');
  }, ['--json']);
  assert.equal(json.status, 1);
  assert.deepEqual(JSON.parse(json.stdout), { schema_version: 1, status: 'fail', errors: 1 });
});

test('allows decorative images, descriptions, dynamic alt and independent anchors', t => {
  const result = check(t, (_, __, root) => {
    writeFileSync(join(root, 'en/privacy.mdx'), [
      '## Overview', '### Details', '## Other',
      '![Architecture diagram](diagram.png)', '![](decoration.png)',
      '<img src="a.png" alt="A service diagram" />',
      '<img src="b.png" alt="" />', '<img src="c.png" role="presentation" />',
      '<img src="d.png" alt={description} />', '<div data-id="x" />',
      '<!-- <div id="x" /><div id="x" /> -->',
      '<div id="x" />', '`<img src="example.png" />`',
    ].join('\n'));
    writeFileSync(join(root, 'ko/privacy.mdx'), '<div id="x" />');
  });
  assert.equal(result.status, 0, result.stderr);
});

test('compares uppercase placeholders in fenced examples across locales', t => {
  const result = check(t, (_, __, root) => {
    writeFileSync(join(root, 'en/privacy.mdx'), '```sh\n${API_KEY} {{HOST}}\n${API_KEY}\n```\n`${IGNORED}`');
    writeFileSync(join(root, 'ko/privacy.mdx'), '```sh\n${API_KEY} {{OTHER}}\n```\n`${DIFFERENT}`');
  });
  assert.equal(result.status, 1);
  assert.match(result.stderr, /\$\{API_KEY\} occurs 2 times in en and 1 times in ko/);
  assert.match(result.stderr, /\{\{HOST\}\} occurs 1 times in en and 0 times in ko/);
  assert.match(result.stderr, /\{\{OTHER\}\} occurs 0 times in en and 1 times in ko/);
  assert.doesNotMatch(result.stderr, /IGNORED|DIFFERENT/);
});

test('accepts equal placeholders with translated example comments', t => {
  const result = check(t, (_, __, root) => {
    writeFileSync(join(root, 'en/privacy.mdx'), '```sh\n# English\n${API_KEY} {{HOST}}\n```');
    writeFileSync(join(root, 'ko/privacy.mdx'), '```sh\n# 한국어\n${API_KEY} {{HOST}}\n```');
  });
  assert.equal(result.status, 0, result.stderr);
});

test('JSON output contains only aggregate results', t => {
  const pass = check(t, () => {}, ['--json']);
  assert.equal(pass.status, 0);
  assert.equal(pass.stderr, '');
  assert.deepEqual(JSON.parse(pass.stdout), { schema_version: 1, status: 'pass', errors: 0 });

  const fail = check(t, (_, __, root) => {
    writeFileSync(join(root, 'en/privacy.mdx'), '[private](/en/missing)');
  }, ['--json']);
  assert.equal(fail.status, 1);
  assert.equal(fail.stderr, '');
  assert.deepEqual(JSON.parse(fail.stdout), { schema_version: 1, status: 'fail', errors: 1 });
});
for (const [name, mutate, diagnostic] of [
  ['duplicate page', pages => pages.push('ko/privacy'), /duplicate route ko\/privacy/],
  ['swapped pages', pages => pages.reverse(), /privacy is at en.*but ko/],
  ['wrong locale', pages => { pages[0] = 'en/privacy'; }, /expected ko\/ prefix/],
  ['duplicate language', (_, langs) => langs.push(langs[1]), /expected one "ko"/],
  ['shadowing file', (_, __, root) => writeFileSync(join(root, 'ko/privacy.md'), ''), /file: duplicate route/],
  ['missing page', pages => pages.pop(), /file->nav: ko\/status/],
]) {
  test(name, t => {
    const result = check(t, mutate);
    assert.equal(result.status, 1);
    assert.match(result.stderr, diagnostic);
  });
}
