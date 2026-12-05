import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import test from 'node:test';

import { resolveShellCspHeaders } from '../../node_modules/@shellui/cli/src/utils/csp.js';
import {
  applyHostSecurity,
  enforcedPolicy,
  fetchedServiceOrigins,
  nginxSnippet,
} from '../../docker/write-security-headers.mjs';
import { cacheProblems, configProblems, documentProblems, sessionProblems } from './smoke.mjs';

test('the image policy is the enforced CLI policy', () => {
  const config = {
    backend: { type: 'shellui', url: 'https://id.eu.shellui.com' },
    marketplace: { apiUrl: 'https://api.marketplace.shellui.com' },
  };
  const policy = enforcedPolicy(structuredClone(config));
  const expected = resolveShellCspHeaders(applyHostSecurity(structuredClone(config)), {
    useScriptHash: true,
    connectSrc: fetchedServiceOrigins(config),
  })['Content-Security-Policy'];
  assert.equal(policy, expected);
  assert.match(policy, /frame-ancestors 'self'/);
  assert.equal(config.security, undefined);

  const snippet = nginxSnippet(policy);
  assert.match(snippet, /X-Content-Type-Options "nosniff"/);
  assert.match(snippet, /Referrer-Policy "strict-origin-when-cross-origin"/);
  assert.match(snippet, /Strict-Transport-Security "max-age=31536000"/);
  assert.equal(/preload/i.test(snippet), false);
  assert.match(snippet, /Content-Security-Policy "/);
});

test('connect-src includes every service URL the shell fetches', () => {
  const config = {
    backend: { type: 'shellui', url: 'https://id.eu.shellui.com' },
    marketplace: {
      url: 'https://marketplace.shellui.com',
      apiUrl: 'https://api.marketplace.shellui.com',
    },
    aiService: {
      url: 'https://ai.eu.shellui.com',
      mcpUrl: 'https://ai.shellui.com/mcp',
    },
    storage: {
      url: 'https://storage.eu.shellui.com',
      filesUrl: 'https://files.shellui.com',
    },
    email: { url: 'https://email.eu.shellui.com' },
    hosting: { url: 'https://eu.shellui.app' },
  };
  const policy = enforcedPolicy(structuredClone(config));
  const connect = policy.split(';').find((part) => part.trim().startsWith('connect-src'));
  for (const origin of [
    'https://id.eu.shellui.com',
    'https://api.marketplace.shellui.com',
    'https://ai.eu.shellui.com',
    'https://ai.shellui.com',
    'https://storage.eu.shellui.com',
  ]) {
    assert.match(connect, new RegExp(origin.replaceAll('.', '\\.')));
  }
  assert.equal(connect.includes('https://files.shellui.com'), false);
  assert.equal(connect.includes('https://email.eu.shellui.com'), false);
  assert.equal(connect.includes('https://eu.shellui.app'), false);
});

test('an inline script hash from the built page is added', () => {
  const body = 'window.playground=1';
  const html = `<script>${body}</script>`;
  const hash = createHash('sha256').update(body).digest('base64');
  const policy = enforcedPolicy(
    { backend: { type: 'shellui', url: 'https://id.eu.shellui.com' } },
    [html],
  );
  assert.match(policy, new RegExp(hash.replace(/[+/]/g, '\\$&')));
});

test('smoke checks require CSP, nosniff, Referrer-Policy, and HSTS', () => {
  const headers = new Headers({
    'content-security-policy': "default-src 'self'; frame-ancestors 'self'",
    'x-content-type-options': 'nosniff',
    'referrer-policy': 'strict-origin-when-cross-origin',
    'strict-transport-security': 'max-age=31536000',
  });
  assert.deepEqual(documentProblems('/', 200, headers), []);
  assert.deepEqual(documentProblems('/assets/missing.js', 404, headers, 404), []);
  assert.deepEqual(documentProblems('/health', 200, headers), []);
  headers.set('strict-transport-security', 'max-age=31536000; preload');
  assert.equal(documentProblems('/', 200, headers).length > 0, true);

  assert.deepEqual(sessionProblems(200, 'application/json', { ready: true }), []);
  assert.equal(sessionProblems(404, 'text/html', null).length > 0, true);
  assert.deepEqual(
    configProblems({
      backend: { type: 'shellui' },
      security: { bffAuth: { enabled: true }, csp: { enforce: true } },
    }),
    [],
  );
  assert.equal(
    configProblems({ backend: { type: 'shellui' }, security: { bffAuth: { enabled: false } } })
      .length > 0,
    true,
  );
});

test('cacheProblems requires the expected Cache-Control and ETag', () => {
  const headers = new Headers({
    'cache-control': 'public, max-age=31536000, immutable',
    etag: '"abc"',
  });
  assert.deepEqual(
    cacheProblems('/assets/main.js', headers, 'public, max-age=31536000, immutable'),
    [],
  );
  assert.equal(cacheProblems('/assets/main.js', headers, 'no-cache').length > 0, true);
  const noEtag = new Headers({ 'cache-control': 'no-cache' });
  assert.equal(cacheProblems('/', noEtag, 'no-cache').length > 0, true);
  assert.deepEqual(cacheProblems('/x.js', noEtag, 'no-cache', { requireEtag: false }), []);
});
