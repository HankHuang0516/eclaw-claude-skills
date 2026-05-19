#!/usr/bin/env node
// Playwright-free matrix runner. Drives a system Chromium via raw Chrome
// DevTools Protocol over WebSocket. Adds zero npm dependencies.
//
// Usage:  node raw-cdp-runner.js
// Assumes /usr/bin/chromium exists (apt: chromium, brew: chromium). Adjust
// CHROME_BIN env var if your binary lives elsewhere.

const { spawn } = require('node:child_process');
const fs = require('node:fs/promises');
const path = require('node:path');

const CHROME_BIN = process.env.CHROME_BIN || '/usr/bin/chromium';
const HARNESS = `file://${path.join(__dirname, 'harness.html')}`;
const VIEWPORTS = [[360, 740], [412, 892], [768, 1024], [1280, 800], [456, 1023]];
const PORT = 9224 + Math.floor(Math.random() * 400);

const chrome = spawn(CHROME_BIN, [
  '--headless=new', '--no-sandbox', '--disable-gpu',
  `--remote-debugging-port=${PORT}`,
  `--user-data-dir=/tmp/cdp-matrix-${process.pid}`,
  'about:blank',
], { stdio: ['ignore', 'ignore', 'pipe'] });

let stderr = '';
chrome.stderr.on('data', d => { stderr += d.toString(); });

async function waitForWs() {
  for (let i = 0; i < 80; i++) {
    try {
      const res = await fetch(`http://127.0.0.1:${PORT}/json/list`);
      if (res.ok) {
        const pages = await res.json();
        const page = pages.find(p => p.type === 'page' && p.webSocketDebuggerUrl);
        if (page) return page.webSocketDebuggerUrl;
      }
    } catch (_) { /* not up yet */ }
    await new Promise(r => setTimeout(r, 100));
  }
  throw new Error('Timed out waiting for Chromium CDP. stderr=' + stderr.slice(-1000));
}

function cdp(wsUrl) {
  const ws = new WebSocket(wsUrl);
  let id = 0;
  const pending = new Map();
  ws.onmessage = ev => {
    const msg = JSON.parse(ev.data);
    if (msg.id && pending.has(msg.id)) {
      const { resolve, reject } = pending.get(msg.id);
      pending.delete(msg.id);
      if (msg.error) reject(new Error(JSON.stringify(msg.error)));
      else resolve(msg.result || {});
    }
  };
  const ready = new Promise((resolve, reject) => {
    ws.onopen = resolve;
    ws.onerror = reject;
  });
  return {
    async send(method, params = {}) {
      await ready;
      const msgId = ++id;
      ws.send(JSON.stringify({ id: msgId, method, params }));
      return new Promise((resolve, reject) => pending.set(msgId, { resolve, reject }));
    },
    close() { ws.close(); },
  };
}

async function settle(client) {
  for (let i = 0; i < 30; i++) {
    const r = await client.send('Runtime.evaluate', {
      expression: 'document.readyState + "|" + !!document.body.getAttribute("data-metrics")',
      returnByValue: true,
    });
    if (r.result?.value === 'complete|true') return;
    await new Promise(r => setTimeout(r, 100));
  }
}

async function capture(client, w, h, mode) {
  await client.send('Emulation.setDeviceMetricsOverride', {
    width: w, height: h, deviceScaleFactor: 1, mobile: w <= 768,
  });
  await client.send('Page.navigate', { url: `${HARNESS}?mode=${mode}` });
  await settle(client);
  const m = await client.send('Runtime.evaluate', {
    expression: 'document.body.getAttribute("data-metrics")',
    returnByValue: true,
  });
  const metrics = JSON.parse(m.result.value);
  const shot = await client.send('Page.captureScreenshot', {
    format: 'png', captureBeyondViewport: false, fromSurface: true,
  });
  const file = `${mode}-${w}x${h}.png`;
  await fs.writeFile(path.join(__dirname, file), Buffer.from(shot.data, 'base64'));
  return { file, ...metrics };
}

(async () => {
  const ws = await waitForWs();
  const client = cdp(ws);
  await client.send('Page.enable');
  await client.send('Runtime.enable');
  const results = [];
  for (const [w, h] of VIEWPORTS) {
    for (const mode of ['before', 'after']) {
      results.push(await capture(client, w, h, mode));
    }
  }
  await fs.writeFile(path.join(__dirname, 'matrix-results.json'), JSON.stringify(results, null, 2));
  console.log(JSON.stringify(results, null, 2));
  client.close();
  chrome.kill('SIGTERM');
})().catch(err => {
  console.error(err);
  chrome.kill('SIGTERM');
  process.exit(1);
});
