/**
 * Shellui auth host for the production image.
 * nginx proxies /api/auth/ here. The handler is the shell host auth plugin
 * from @shellui/cli (same routes as `shellui start`).
 */
import fs from 'node:fs';
import http from 'node:http';

import { handleAuthBffRequest } from './auth-bff-plugin.js';

const configPath = process.env.SHELLUI_CONFIG_PATH || '/usr/share/nginx/html/shellui.config.json';
const port = Number(process.env.SHELLUI_AUTH_BFF_PORT || 8090);
const host = '127.0.0.1';

let shelluiConfig;
try {
  shelluiConfig = JSON.parse(fs.readFileSync(configPath, 'utf8'));
} catch (error) {
  console.error('shellui: cannot read shell config for the auth host', error);
  process.exit(1);
}

const server = http.createServer((req, res) => {
  handleAuthBffRequest(req, res, shelluiConfig)
    .then((handled) => {
      if (handled || res.headersSent || res.writableEnded) return;
      res.writeHead(404, {
        'Content-Type': 'application/json; charset=utf-8',
        'Cache-Control': 'no-store',
      });
      res.end(JSON.stringify({ error: 'not found' }));
    })
    .catch((error) => {
      console.error('[shellui-auth-bff]', error);
      if (res.headersSent || res.writableEnded) return;
      res.writeHead(500, {
        'Content-Type': 'application/json; charset=utf-8',
        'Cache-Control': 'no-store',
      });
      res.end(JSON.stringify({ error: 'internal error' }));
    });
});

server.listen(port, host, () => {
  console.log(`shellui: auth host listening on ${host}:${port}`);
});
