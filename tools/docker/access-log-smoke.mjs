#!/usr/bin/env node
// Privacy checks for the playground image logs.
// stdout: the JSON line keeps a truncated client IP and drops the query string.
// syslog: that line goes to UDP only, with no access line on stdout.
// An upstream 502 error line goes to that same syslog sink, not stdout or stderr.
import { execFile } from 'node:child_process';
import dgram from 'node:dgram';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const FULL_IP = '203.0.113.77';
export const QUERY_SECRET = 'SECRET';
export const REFERER = 'https://login.example/callback?code=REFQUERYVALUE';
export const REFERER_QUERY = 'REFQUERYVALUE';
export const ACCESS_PATH = `/?token=${QUERY_SECRET}`;
export const ERROR_PROBE = 'ERR502PROBE';

const ACCESS_HEADERS = {
  'X-Forwarded-For': FULL_IP,
  Referer: REFERER,
  'User-Agent': 'playground-access-log-smoke',
};

const LEAKS = [FULL_IP, QUERY_SECRET, REFERER, REFERER_QUERY];

function exec(cmd, args) {
  return new Promise((resolve, reject) => {
    execFile(
      cmd,
      args,
      { encoding: 'utf8', maxBuffer: 10 * 1024 * 1024 },
      (error, stdout, stderr) => {
        if (error) {
          error.stdout = stdout;
          error.stderr = stderr;
          reject(error);
          return;
        }
        resolve({ stdout, stderr });
      },
    );
  });
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export function leakProblems(text, label) {
  const problems = [];
  for (const secret of LEAKS) {
    if (text.includes(secret)) problems.push(`${label} contains ${secret}`);
  }
  return problems;
}

export function parseAccessJson(line) {
  const start = line.indexOf('{');
  const end = line.lastIndexOf('}');
  if (start < 0 || end <= start) return null;
  try {
    return JSON.parse(line.slice(start, end + 1));
  } catch {
    return null;
  }
}

function recordProblems(record, label) {
  const problems = [];
  if (!record || record.client_ip !== '203.0.113.0') {
    problems.push(`${label} client_ip is ${record?.client_ip ?? 'missing'}`);
    return problems;
  }
  if (record.path !== '/') problems.push(`${label} path is ${record.path}`);
  if (String(record.path ?? '').includes('?')) problems.push(`${label} path keeps a query string`);
  if ('referer' in record || 'http_referer' in record) {
    problems.push(`${label} records Referer`);
  }
  return problems;
}

export function stdoutAccessProblems(text) {
  const problems = [...leakProblems(text, 'stdout')];
  const records = text
    .split('\n')
    .map((line) => parseAccessJson(line))
    .filter((record) => record?.client_ip === '203.0.113.0');
  if (records.length === 0) problems.push('stdout has no client_ip 203.0.113.0');
  for (const record of records) problems.push(...recordProblems(record, 'stdout'));
  return problems;
}

export function syslogStdoutProblems(text) {
  const problems = [...leakProblems(text, 'stdout')];
  if (text.includes('"client_ip"')) problems.push('stdout has an access line');
  if (text.includes('token=SECRET')) problems.push('stdout has the request query');
  return problems;
}

export function syslogPayloadProblems(text) {
  const problems = [...leakProblems(text, 'syslog')];
  const records = text
    .split('\n')
    .map((line) => parseAccessJson(line))
    .filter((record) => record?.client_ip === '203.0.113.0');
  if (records.length === 0) problems.push('syslog has no client_ip 203.0.113.0');
  for (const record of records) problems.push(...recordProblems(record, 'syslog'));
  return problems;
}

export function errorLineProblems({ status, payload, stdout, stderr }) {
  const problems = [];
  if (status !== 502) problems.push(`upstream status is ${status}, expected 502`);
  const lines = payload.split('\n').filter((line) => line.includes(ERROR_PROBE));
  if (lines.length === 0) problems.push('syslog has no error line for the upstream 502');
  for (const line of lines) {
    if (!line.includes('[error]')) problems.push('syslog error line is missing [error]');
    if (!line.includes('upstream')) problems.push('syslog error line does not mention upstream');
    if (!line.includes('playground')) problems.push('syslog error line tag is not playground');
  }
  if (stdout.includes(ERROR_PROBE)) problems.push('stdout has the upstream error line');
  if (stderr.includes(ERROR_PROBE)) problems.push('stderr has the upstream error line');
  return problems;
}

function request(url, headers = ACCESS_HEADERS) {
  return new Promise((resolve, reject) => {
    const req = http.request(
      url,
      {
        headers,
      },
      (res) => {
        res.resume();
        res.on('end', () => resolve(res.statusCode ?? 0));
      },
    );
    req.on('error', reject);
    req.end();
  });
}

async function dockerLogStreams(name) {
  try {
    return await exec('docker', ['logs', name]);
  } catch (error) {
    return { stdout: error.stdout || '', stderr: error.stderr || '' };
  }
}

async function dockerLogs(name) {
  const { stdout, stderr } = await dockerLogStreams(name);
  return `${stdout}${stderr}`;
}

async function waitForHttp(url) {
  let last;
  for (let attempt = 0; attempt < 40; attempt += 1) {
    try {
      const status = await request(url);
      if (status >= 200 && status < 500) return;
      last = new Error(`status ${status}`);
    } catch (error) {
      last = error;
    }
    await sleep(500);
  }
  throw last;
}

async function checkStdout(base, container) {
  const url = new URL(ACCESS_PATH, base);
  await request(url);
  let text = '';
  let problems = ['stdout has no client_ip 203.0.113.0'];
  for (let attempt = 0; attempt < 20; attempt += 1) {
    text = await dockerLogs(container);
    problems = stdoutAccessProblems(text);
    if (!problems.some((problem) => problem.includes('no client_ip'))) break;
    await sleep(250);
  }
  await sleep(1000);
  text = await dockerLogs(container);
  problems = stdoutAccessProblems(text);
  const sink = await exec('docker', ['exec', container, 'cat', '/tmp/shellui-access-log.conf']);
  const sinkText = sink.stdout.trim();
  if (sinkText !== 'access_log /dev/stdout shellui_access;') {
    problems.push(`access log sink is ${sinkText || 'empty'}`);
  }
  const errorSink = await exec('docker', ['exec', container, 'cat', '/tmp/shellui-error-log.conf']);
  const errorSinkText = errorSink.stdout.trim();
  if (errorSinkText !== 'error_log stderr crit;') {
    problems.push(`error log sink is ${errorSinkText || 'empty'}`);
  }
  if (problems.length > 0) {
    throw new Error(`${problems.join('\n')}\n--- stdout ---\n${text}`);
  }
  console.log(`stdout access log ok at ${base}`);
}

function openSyslogSocket() {
  const socket = dgram.createSocket('udp4');
  const messages = [];
  socket.on('message', (msg) => {
    messages.push(msg.toString());
  });
  return new Promise((resolve, reject) => {
    const onError = (error) => reject(error);
    socket.once('error', onError);
    socket.bind(0, '0.0.0.0', () => {
      socket.off('error', onError);
      socket.on('error', (error) => {
        console.error(error);
      });
      resolve({
        port: socket.address().port,
        messages,
        close() {
          socket.close();
        },
      });
    });
  });
}

async function removeSyslogFixtures() {
  await exec('docker', ['rm', '-f', 'playground-syslog']).catch(() => {});
}

// Stop the auth host so /api/auth/ has no upstream. Skip this shell: its
// command line also contains those names.
const STOP_AUTH_HOST = [
  'self=$$',
  'for dir in /proc/[0-9]*; do',
  '  pid=${dir##*/}',
  '  [ "$pid" = "$self" ] && continue',
  '  if grep -aqF supervise.sh "$dir/cmdline" 2>/dev/null; then',
  '    kill "$pid" 2>/dev/null || true',
  '  fi',
  'done',
  'for dir in /proc/[0-9]*; do',
  '  pid=${dir##*/}',
  '  [ "$pid" = "$self" ] && continue',
  '  if grep -aqF server.mjs "$dir/cmdline" 2>/dev/null; then',
  '    kill "$pid" 2>/dev/null || true',
  '  fi',
  'done',
].join('\n');

async function checkUpstreamError(base, syslog) {
  await exec('docker', ['exec', 'playground-syslog', 'sh', '-c', STOP_AUTH_HOST]);
  const url = new URL(`/api/auth/session?probe=${ERROR_PROBE}`, base);
  let status = 0;
  for (let attempt = 0; attempt < 20; attempt += 1) {
    try {
      status = await request(url, { 'User-Agent': 'playground-error-log-smoke' });
    } catch {
      status = 0;
    }
    if (status === 502) break;
    await sleep(100);
  }
  let payload = '';
  for (let attempt = 0; attempt < 40; attempt += 1) {
    payload = syslog.messages.join('\n');
    if (payload.includes(ERROR_PROBE)) break;
    await sleep(250);
  }
  const logs = await dockerLogStreams('playground-syslog');
  const problems = errorLineProblems({
    status,
    payload,
    stdout: logs.stdout || '',
    stderr: logs.stderr || '',
  });
  if (problems.length > 0) {
    let processes = '';
    try {
      const listed = await exec('docker', ['exec', 'playground-syslog', 'ps', 'w']);
      processes = listed.stdout || '';
    } catch (error) {
      processes = `${error.stdout || ''}${error.stderr || ''}`;
    }
    throw new Error(
      [
        problems.join('\n'),
        '--- syslog ---',
        payload,
        '--- stdout ---',
        logs.stdout || '',
        '--- stderr ---',
        logs.stderr || '',
        '--- ps ---',
        processes,
      ].join('\n'),
    );
  }
}

async function checkSyslog(image) {
  await removeSyslogFixtures();
  const syslog = await openSyslogSocket();
  const address = `host.docker.internal:${syslog.port}`;
  let ok = false;
  try {
    await exec('docker', [
      'run',
      '-d',
      '--name',
      'playground-syslog',
      '--add-host',
      'host.docker.internal:host-gateway',
      '-p',
      '127.0.0.1::8080',
      '-e',
      `SHELLUI_ACCESS_LOG_SYSLOG_ADDRESS=${address}`,
      image,
    ]);

    const { stdout: portText } = await exec('docker', ['port', 'playground-syslog', '8080']);
    const port = portText.trim().split('\n')[0].split(':').pop();
    const base = `http://127.0.0.1:${port}`;
    await waitForHttp(`${base}/health`);
    await request(new URL(ACCESS_PATH, base));

    let payload = '';
    let payloadProblems = ['syslog has no client_ip 203.0.113.0'];
    for (let attempt = 0; attempt < 40; attempt += 1) {
      payload = syslog.messages.join('\n');
      payloadProblems = syslogPayloadProblems(payload);
      if (!payloadProblems.some((problem) => problem.includes('no client_ip'))) break;
      await sleep(250);
    }
    await sleep(1000);
    payload = syslog.messages.join('\n');
    payloadProblems = syslogPayloadProblems(payload);
    const stdout = await dockerLogs('playground-syslog');
    const sink = await exec('docker', [
      'exec',
      'playground-syslog',
      'cat',
      '/tmp/shellui-access-log.conf',
    ]);
    const sinkText = sink.stdout.trim();
    const problems = [...payloadProblems, ...syslogStdoutProblems(stdout)];
    if (sinkText !== `access_log syslog:server=${address},tag=playground shellui_access;`) {
      problems.push(`access log sink is ${sinkText || 'empty'}`);
    }
    if (sinkText.includes('/dev/stdout')) problems.push('syslog mode still configures stdout');
    const errorSink = await exec('docker', [
      'exec',
      'playground-syslog',
      'cat',
      '/tmp/shellui-error-log.conf',
    ]);
    const errorSinkText = errorSink.stdout.trim();
    const errorSinkExpected = [
      `error_log syslog:server=${address},tag=playground warn;`,
      'error_log /dev/null emerg;',
    ].join('\n');
    if (errorSinkText !== errorSinkExpected) {
      problems.push(`error log sink is ${errorSinkText || 'empty'}`);
    }
    if (errorSinkText.includes('stderr')) problems.push('syslog mode still configures stderr');
    if (problems.length > 0) {
      throw new Error(
        `${problems.join('\n')}\n--- syslog ---\n${payload}\n--- stdout ---\n${stdout}`,
      );
    }
    console.log(`syslog access log ok at ${base}`);
    await checkUpstreamError(base, syslog);
    console.log(`syslog error log ok at ${base}`);
    ok = true;
  } catch (error) {
    if (!String(error.message).includes('--- stdout ---')) {
      const payload = syslog.messages.join('\n');
      const stdout = await dockerLogs('playground-syslog');
      error.message += `\n--- syslog ---\n${payload}\n--- stdout ---\n${stdout}`;
    }
    throw error;
  } finally {
    syslog.close();
    if (ok) await removeSyslogFixtures();
  }
}

async function main() {
  const [mode, first, second] = process.argv.slice(2);
  if (mode === 'stdout') {
    if (!first || !second) {
      console.error(
        'usage: node tools/docker/access-log-smoke.mjs stdout http://127.0.0.1:8080 playground',
      );
      process.exit(1);
    }
    await checkStdout(first, second);
    return;
  }
  if (mode === 'syslog') {
    await checkSyslog(first || 'playground:ci');
    return;
  }
  console.error(
    'usage: node tools/docker/access-log-smoke.mjs stdout <base> <container> | syslog <image>',
  );
  process.exit(1);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((error) => {
    console.error(error);
    process.exit(1);
  });
}
