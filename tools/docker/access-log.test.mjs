import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

import {
  FULL_IP,
  QUERY_SECRET,
  REFERER,
  REFERER_QUERY,
  leakProblems,
  stdoutAccessProblems,
  syslogPayloadProblems,
  syslogStdoutProblems,
} from './access-log-smoke.mjs';

const script = fileURLToPath(new URL('../../docker/45-shellui-access-log.sh', import.meta.url));
const sink = '/tmp/shellui-access-log.conf';

function runScript(env) {
  execFileSync('sh', [script], {
    env: { PATH: process.env.PATH ?? '/usr/bin', ...env },
    encoding: 'utf8',
  });
}

test('access log script writes one sink', () => {
  runScript({ SHELLUI_ACCESS_LOG_SYSLOG_TAG: 'playground' });
  assert.equal(fs.readFileSync(sink, 'utf8'), 'access_log /dev/stdout shellui_access;\n');

  runScript({
    SHELLUI_ACCESS_LOG_SYSLOG_ADDRESS: 'host.docker.internal:15140',
    SHELLUI_ACCESS_LOG_SYSLOG_TAG: 'playground',
  });
  const syslog = fs.readFileSync(sink, 'utf8');
  assert.equal(
    syslog,
    'access_log syslog:server=host.docker.internal:15140,tag=playground shellui_access;\n',
  );
  assert.equal(syslog.includes('/dev/stdout'), false);
  assert.equal(syslog.trim().split('\n').length, 1);

  const before = fs.readFileSync(sink, 'utf8');
  for (const env of [
    { SHELLUI_ACCESS_LOG_SYSLOG_TAG: 'bad tag' },
    { SHELLUI_ACCESS_LOG_SYSLOG_TAG: 'has-hyphen' },
    {
      SHELLUI_ACCESS_LOG_SYSLOG_ADDRESS: 'host name:5454',
      SHELLUI_ACCESS_LOG_SYSLOG_TAG: 'playground',
    },
    {
      SHELLUI_ACCESS_LOG_SYSLOG_ADDRESS: 'host;rm',
      SHELLUI_ACCESS_LOG_SYSLOG_TAG: 'playground',
    },
  ]) {
    assert.throws(() => runScript(env));
    assert.equal(fs.readFileSync(sink, 'utf8'), before);
  }
});

test('nginx access log config drops query, Referer, and the full IP', () => {
  const conf = fs.readFileSync(new URL('../../docker/nginx.conf', import.meta.url), 'utf8');
  const serverAt = conf.indexOf('\nserver {');
  const includeAt = conf.indexOf('include /tmp/shellui-access-log.conf;');
  assert.ok(serverAt > 0);
  assert.ok(includeAt > serverAt);
  assert.equal(conf.split('access_log off').length - 1, 2);
  assert.equal(/real_?ip/i.test(conf), false);

  const format = conf.slice(conf.indexOf('log_format shellui_access'), serverAt);
  assert.match(format, /escape=json/);
  assert.ok(format.includes('$shellui_log_ip'));
  assert.ok(format.includes('$shellui_log_path'));
  assert.ok(format.includes('$shellui_log_ua'));
  assert.equal(format.includes('$http_referer'), false);
  assert.equal(format.includes('$http_user_agent'), false);
  assert.equal(format.includes('$remote_addr'), false);
  assert.equal(/\$request(?![_a-z])/.test(format), false);
  assert.ok(conf.includes('[^?]{0,200}'));
  assert.ok(conf.includes('.{0,200}'));

  const dockerfile = fs.readFileSync(new URL('../../Dockerfile', import.meta.url), 'utf8');
  assert.ok(dockerfile.includes('ENV SHELLUI_ACCESS_LOG_SYSLOG_TAG=playground'));
  assert.ok(dockerfile.includes('/docker-entrypoint.d/45-shellui-access-log.sh'));
  assert.ok(dockerfile.includes('chown 101:101 /tmp/shellui-access-log.conf'));
  assert.ok(dockerfile.includes('nginx -t'));
});

test('auth host source does not log client addresses', () => {
  for (const file of [
    '../../docker/auth-bff-server.mjs',
    '../../docker/supervise-auth-bff.sh',
    '../../docker/50-shellui-auth-bff.sh',
  ]) {
    const text = fs.readFileSync(new URL(file, import.meta.url), 'utf8');
    assert.equal(text.includes('remoteAddress'), false, file);
    assert.equal(text.toLowerCase().includes('x-forwarded-for'), false, file);
  }

  const plugin = fs.readFileSync(
    new URL('../../node_modules/@shellui/cli/src/utils/auth-bff-plugin.js', import.meta.url),
    'utf8',
  );
  assert.equal(plugin.includes('remoteAddress'), false);
  assert.equal(plugin.toLowerCase().includes('x-forwarded-for'), false);
  assert.equal(/console\.(log|info|debug)\(/.test(plugin), false);
});

const cleanLine =
  '{"time":"2026-12-14T13:42:10+01:00","client_ip":"203.0.113.0","host":"127.0.0.1",' +
  '"method":"GET","path":"/","status":200,"bytes":3,"duration":0.000,"protocol":"HTTP/1.1",' +
  '"user_agent":"playground-access-log-smoke"}';

test('stdout and syslog assertions catch leaks and a second sink', () => {
  assert.deepEqual(stdoutAccessProblems(`shellui: auth host listening\n${cleanLine}\n`), []);
  assert.ok(stdoutAccessProblems('no access line').some((item) => item.includes('no client_ip')));
  assert.ok(leakProblems(`path /?token=${QUERY_SECRET}`, 'stdout').length > 0);
  assert.ok(leakProblems(FULL_IP, 'stdout').length > 0);
  assert.ok(leakProblems(REFERER, 'stdout').length > 0);
  assert.ok(leakProblems(REFERER_QUERY, 'syslog').length > 0);

  const prefixed = `<190>Dec 14 13:42:10 host playground: ${cleanLine}`;
  assert.deepEqual(syslogPayloadProblems(prefixed), []);
  assert.deepEqual(syslogStdoutProblems('shellui: auth host listening on 127.0.0.1:8090\n'), []);
  assert.ok(syslogStdoutProblems(cleanLine).some((item) => item.includes('access line')));
  assert.ok(
    syslogPayloadProblems(`${prefixed}\n${REFERER}`).some((item) => item.includes(REFERER_QUERY)),
  );
});
