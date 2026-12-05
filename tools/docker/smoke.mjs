#!/usr/bin/env node
// Check a running playground image. The shell uses the host cookie after
// GET /api/auth/session returns { ready: true }. This script checks that
// route and the served config. It does not drive a browser sign-in.
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export function documentProblems(route, status, headers, expectedStatus = 200) {
  const problems = [];
  if (status !== expectedStatus) problems.push(`${route} status ${status}`);
  const csp = headers.get('content-security-policy') ?? '';
  if (!csp.includes("frame-ancestors 'self'")) {
    problems.push(`${route} CSP missing frame-ancestors 'self'`);
  }
  if ((headers.get('x-content-type-options') ?? '') !== 'nosniff') {
    problems.push(`${route} missing nosniff`);
  }
  if ((headers.get('referrer-policy') ?? '') !== 'strict-origin-when-cross-origin') {
    problems.push(`${route} missing Referrer-Policy`);
  }
  const hsts = headers.get('strict-transport-security') ?? '';
  if (!/^max-age=\d+/.test(hsts) || /preload/i.test(hsts)) {
    problems.push(`${route} HSTS must set max-age and omit preload`);
  }
  return problems;
}

export function sessionProblems(status, contentType, body) {
  const problems = [];
  if (status !== 200) problems.push(`session status ${status}`);
  if (!String(contentType ?? '').includes('application/json')) problems.push('session is not JSON');
  if (!body || body.ready !== true) problems.push('session is not ready');
  return problems;
}

export function configProblems(config) {
  const problems = [];
  if (config?.backend?.type !== 'shellui') problems.push('backend.type is not shellui');
  if (config?.security?.bffAuth?.enabled !== true) {
    problems.push('bffAuth.enabled is not true');
  }
  if (config?.security?.csp?.enforce !== true) problems.push('csp.enforce is not true');
  return problems;
}

async function get(url, options) {
  let last;
  for (let attempt = 0; attempt < 40; attempt += 1) {
    try {
      return await fetch(url, options);
    } catch (error) {
      last = error;
      await new Promise((resolve) => setTimeout(resolve, 500));
    }
  }
  throw last;
}

async function check(base) {
  const root = base.replace(/\/$/, '');
  const problems = [];

  const health = await get(`${root}/health`);
  const healthBody = await health.text();
  if (!healthBody.startsWith('ok')) problems.push('/health body');
  problems.push(...documentProblems('/health', health.status, health.headers));

  for (const route of ['/', '/app/']) {
    const response = await get(`${root}${route}`);
    problems.push(...documentProblems(route, response.status, response.headers));
    await response.arrayBuffer();
  }

  // A folder without a trailing slash redirects. The Location must stay relative, or the
  // proxy in front sends visitors to http and the internal port.
  const folder = await get(`${root}/app`, { redirect: 'manual' });
  if (folder.status !== 301 || folder.headers.get('location') !== '/app/') {
    problems.push(`/app redirect is ${folder.status} ${folder.headers.get('location')}`);
  }

  const missing = await get(`${root}/assets/missing.js`);
  problems.push(...documentProblems('/assets/missing.js', missing.status, missing.headers, 404));
  await missing.arrayBuffer();

  const hidden = await get(`${root}/.hidden`);
  const hiddenBody = await hidden.text();
  if (hidden.status !== 404 || hiddenBody.includes('hidden')) problems.push('/.hidden is served');
  problems.push(...documentProblems('/.hidden', hidden.status, hidden.headers, 404));

  const known = await get(`${root}/.well-known/security.txt`);
  const knownBody = await known.text();
  if (known.status !== 200 || !knownBody.startsWith('ok')) {
    problems.push('/.well-known/security.txt is not served');
  }

  const session = await get(`${root}/api/auth/session`);
  const sessionType = session.headers.get('content-type');
  const sessionBody = await session.json().catch(() => null);
  problems.push(...sessionProblems(session.status, sessionType, sessionBody));

  const configResponse = await get(`${root}/shellui.config.json`);
  const config = await configResponse.json();
  problems.push(...configProblems(config));

  if (problems.length > 0) {
    throw new Error(problems.join('\n'));
  }
  console.log(`playground image ok at ${root}`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const base = process.argv[2];
  if (!base) {
    console.error('usage: node tools/docker/smoke.mjs http://127.0.0.1:8080');
    process.exit(1);
  }
  check(base).catch((error) => {
    console.error(error);
    process.exit(1);
  });
}
