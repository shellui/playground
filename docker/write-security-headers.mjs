#!/usr/bin/env node
// Build the nginx security snippet from the Shellui CLI policy.
// Usage: node docker/write-security-headers.mjs <shellui.config.json> <security-headers.conf>
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { resolveShellCspHeaders } from '../node_modules/@shellui/cli/src/utils/csp.js';

const HSTS = 'max-age=31536000';

export function applyHostSecurity(config) {
  const security = config.security && typeof config.security === 'object' ? config.security : {};
  const bffAuth = security.bffAuth && typeof security.bffAuth === 'object' ? security.bffAuth : {};
  const csp = security.csp && typeof security.csp === 'object' ? security.csp : {};
  config.security = {
    ...security,
    bffAuth: { ...bffAuth, enabled: true },
    csp: { ...csp, enforce: true, reportOnly: false },
  };
  return config;
}

function inlineScriptHashes(html) {
  const inline = /<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/g;
  return [...html.matchAll(inline)].map(
    ([, body]) => `'sha256-${createHash('sha256').update(body).digest('base64')}'`,
  );
}

export function enforcedPolicy(config, documents = []) {
  applyHostSecurity(config);
  const headers = resolveShellCspHeaders(config, { useScriptHash: true });
  let policy = headers['Content-Security-Policy'] ?? '';
  if (!policy.includes("frame-ancestors 'self'")) {
    throw new Error('CLI policy is missing frame-ancestors');
  }
  for (const hash of documents.flatMap(inlineScriptHashes)) {
    if (!policy.includes(hash)) {
      if (!policy.includes('script-src ')) throw new Error('CLI policy is missing script-src');
      policy = policy.replace('script-src ', `script-src ${hash} `);
    }
  }
  if (policy.includes('"') || policy.includes('\n')) {
    throw new Error('CSP cannot be placed in one nginx quoted header');
  }
  return policy;
}

export function nginxSnippet(policy) {
  return [
    'add_header X-Content-Type-Options "nosniff" always;',
    'add_header Referrer-Policy "strict-origin-when-cross-origin" always;',
    `add_header Strict-Transport-Security "${HSTS}" always;`,
    `add_header Content-Security-Policy "${policy}" always;`,
    '',
  ].join('\n');
}

function readDocuments(configPath) {
  const root = path.dirname(configPath);
  return ['index.html', path.join('app', 'index.html')]
    .map((name) => path.join(root, name))
    .filter((file) => fs.existsSync(file))
    .map((file) => fs.readFileSync(file, 'utf8'));
}

function main() {
  const configPath = process.argv[2];
  const outPath = process.argv[3];
  if (!configPath || !outPath) {
    throw new Error('usage: write-security-headers.mjs <shellui.config.json> <out.conf>');
  }
  const config = JSON.parse(fs.readFileSync(configPath, 'utf8'));
  const policy = enforcedPolicy(config, readDocuments(configPath));
  fs.writeFileSync(configPath, `${JSON.stringify(config)}\n`);
  fs.writeFileSync(outPath, nginxSnippet(policy));
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main();
}
