import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import test from 'node:test';

import { resolveShellCspHeaders } from '../../node_modules/@shellui/cli/src/utils/csp.js';
import {
  applyHostSecurity,
  enforcedPolicy,
  nginxSnippet,
} from '../../docker/write-security-headers.mjs';
import { configProblems, documentProblems, sessionProblems } from './smoke.mjs';

test('the image policy is the enforced CLI policy', () => {
  const config = {
    backend: { type: 'shellui', url: 'https://id.eu.shellui.com' },
    marketplace: { apiUrl: 'https://api.marketplace.shellui.com' },
  };
  const policy = enforcedPolicy(structuredClone(config));
  const expected = resolveShellCspHeaders(applyHostSecurity(structuredClone(config)), {
    useScriptHash: true,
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
