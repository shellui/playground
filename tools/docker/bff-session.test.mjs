import assert from 'node:assert/strict';
import test from 'node:test';

import {
  dispatchAuthBff,
  identityHttp,
} from '../../node_modules/@shellui/cli/src/utils/auth-bff-plugin.js';

const config = {
  backend: { type: 'shellui', url: 'https://id.eu.shellui.com' },
  security: { bffAuth: { enabled: true } },
};

const headers = {
  'content-type': 'application/json',
  host: 'playground.shellui.com',
  'x-forwarded-proto': 'https',
  origin: 'https://playground.shellui.com',
};

test('session exchange keeps the refresh token in the Secure cookie', async () => {
  const original = identityHttp.postJson;
  identityHttp.postJson = async () => ({
    ok: true,
    status: 200,
    payload: {
      access_token: 'access-token',
      refresh_token: 'refresh-token-value',
      expires_in: 300,
      token_type: 'bearer',
    },
  });
  try {
    const ready = await dispatchAuthBff({
      method: 'GET',
      pathname: '/session',
      headers,
      shelluiConfig: config,
      secure: true,
    });
    assert.equal(ready.status, 200);
    assert.equal(JSON.parse(ready.body).ready, true);

    const result = await dispatchAuthBff({
      method: 'POST',
      pathname: '/session',
      headers,
      body: {
        auth_code: 'one-time-code',
        redirect_to: 'https://playground.shellui.com/',
      },
      shelluiConfig: config,
      secure: true,
    });
    const body = JSON.parse(result.body);
    assert.equal(result.status, 200);
    assert.equal(body.access_token, 'access-token');
    assert.equal('refresh_token' in body, false);
    assert.match(result.headers['Set-Cookie'], /shellui_refresh=refresh-token-value/);
    assert.match(result.headers['Set-Cookie'], /HttpOnly/);
    assert.match(result.headers['Set-Cookie'], /Secure/);
  } finally {
    identityHttp.postJson = original;
  }
});
