#!/usr/bin/env node
// Guard for hosted builds (the Docker image and the macOS disk image). The starter
// leaves the company, admin app and files app unset, so a hosted build must fail
// instead of publishing a playground without them.
// SHELLUI_ADMIN_URL must be https, without userinfo, on admin.shellui.com.
// FILES_URL must be https, without userinfo, on files.shellui.com.
// SHELLUI_ALLOWED_HOSTS (comma-separated) adds hosts.
// When SHELLUI_IDENTITY_URL is set, it follows the same rules for id.eu.shellui.com.
//
//   node tools/config/check-hosted-config.mjs env    fail when an Actions variable is unset
//   node tools/config/check-hosted-config.mjs dist   fail when dist/web/shellui.config.json
//                                                    does not carry the variable values
import { readFileSync } from 'node:fs';

const NAMES = ['SHELLUI_COMPANY_ID', 'SHELLUI_ADMIN_URL', 'FILES_URL'];
const APP_URLS = [
  [
    'SHELLUI_ADMIN_URL',
    'backend.adminUrl',
    'admin.shellui.com',
    (config) => config.backend?.adminUrl,
  ],
  ['FILES_URL', 'storage.filesUrl', 'files.shellui.com', (config) => config.storage?.filesUrl],
];
const mode = process.argv[2];

function fail(message) {
  console.error(`::error::${message}`);
  process.exit(1);
}

function extraHosts() {
  return (process.env.SHELLUI_ALLOWED_HOSTS ?? '')
    .split(',')
    .map((host) => host.trim().toLowerCase())
    .filter(Boolean);
}

function hostedUrlError(label, value, host) {
  let url;
  try {
    url = new URL(String(value ?? ''));
  } catch {
    return `${label} is not an https URL`;
  }
  if (url.protocol !== 'https:' || url.username !== '' || url.password !== '') {
    return `${label} must be https without userinfo`;
  }
  const allowed = new Set([host.toLowerCase(), ...extraHosts()]);
  if (!allowed.has(url.hostname.toLowerCase())) return `${label} host is not allowlisted`;
  return '';
}

function identityError() {
  const value = process.env.SHELLUI_IDENTITY_URL ?? '';
  if (!value) return '';
  return hostedUrlError('SHELLUI_IDENTITY_URL', value, 'id.eu.shellui.com');
}

if (mode === 'env') {
  const missing = NAMES.filter((name) => !process.env[name]);
  if (missing.length > 0) {
    fail(`Hosted build needs Actions variables: ${missing.join(' ')}.`);
  }
  const problems = APP_URLS.map(([name, , host]) =>
    hostedUrlError(name, process.env[name], host),
  ).filter(Boolean);
  const identity = identityError();
  if (identity) problems.push(identity);
  if (problems.length > 0) fail(problems.join(' '));
  console.log('hosted config variables are set');
} else if (mode === 'dist') {
  const file = process.argv[3] || 'dist/web/shellui.config.json';
  const config = JSON.parse(readFileSync(file, 'utf8'));
  const wrong = [];
  const check = (label, actual, expected) => {
    if (String(actual ?? '') !== expected) wrong.push(label);
  };
  check('backend.companyId', config.backend?.companyId, process.env.SHELLUI_COMPANY_ID ?? '');
  for (const [name, label, host, read] of APP_URLS) {
    const actual = read(config);
    check(label, actual, process.env[name] ?? '');
    const reason = hostedUrlError(label, actual, host);
    if (reason) wrong.push(reason);
  }
  if (process.env.SHELLUI_IDENTITY_URL) {
    check('backend.url', config.backend?.url, process.env.SHELLUI_IDENTITY_URL);
    const reason = hostedUrlError('backend.url', config.backend?.url, 'id.eu.shellui.com');
    if (reason) wrong.push(reason);
  }
  const all = JSON.stringify(config);
  if (all.includes('${')) wrong.push('unresolved ${...} placeholder');
  if (wrong.length > 0) {
    fail(`${file} does not match the Actions variables: ${wrong.join(', ')}.`);
  }
  console.log(`${file} carries the Actions variable values`);
} else {
  fail('usage: check-hosted-config.mjs env|dist [file]');
}
