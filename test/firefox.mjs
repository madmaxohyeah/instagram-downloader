// Starts Firefox headless with a throwaway profile and drives it over WebDriver BiDi.
// Set FIREFOX to the path of firefox(.exe) if it is not in the usual place for your system.

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';

const DEFAULT_FIREFOX = {
  win32: 'C:/Program Files/Mozilla Firefox/firefox.exe',
  darwin: '/Applications/Firefox.app/Contents/MacOS/firefox',
}[process.platform] || 'firefox';

export async function launch(prefs = {}) {
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'igdl-test-'));
  const allPrefs = {
    'app.update.enabled': false,
    'browser.aboutwelcome.enabled': false,
    'browser.shell.checkDefaultBrowser': false,
    'datareporting.policy.dataSubmissionEnabled': false,
    'toolkit.telemetry.enabled': false,
    ...prefs,
  };
  fs.writeFileSync(
    path.join(profile, 'user.js'),
    Object.entries(allPrefs).map(([k, v]) => `user_pref(${JSON.stringify(k)}, ${JSON.stringify(v)});`).join('\n'),
  );

  const firefox = spawn(
    process.env.FIREFOX || DEFAULT_FIREFOX,
    ['--headless', '--no-remote', '--profile', profile, '--remote-debugging-port', '0', '--remote-allow-system-access'],
    { stdio: ['ignore', 'ignore', 'pipe'], env: { ...process.env, MOZ_REMOTE_ALLOW_SYSTEM_ACCESS: '1' } },
  );
  let log = '';
  let timer;
  const wsUrl = await new Promise((resolve, reject) => {
    timer = setTimeout(() => reject(new Error(`Firefox did not start\n${log}`)), 60_000);
    firefox.stderr.on('data', (chunk) => {
      log += chunk;
      const match = log.match(/WebDriver BiDi listening on (ws:\/\/\S+)/);
      if (match) resolve(match[1]);
    });
    firefox.on('error', reject); // Firefox not found
    firefox.on('exit', (code) => reject(new Error(`Firefox exited (${code})\n${log}`)));
  }).finally(() => clearTimeout(timer)).catch((error) => {
    firefox.kill();
    fs.rmSync(profile, { recursive: true, force: true });
    throw error;
  });

  const socket = new WebSocket(`${wsUrl}/session`);
  await new Promise((resolve, reject) => {
    socket.onopen = resolve;
    socket.onerror = reject;
  });
  let lastId = 0;
  const pending = new Map();
  socket.onmessage = ({ data }) => {
    const message = JSON.parse(data);
    const handlers = pending.get(message.id);
    if (!handlers) return;
    pending.delete(message.id);
    if (message.type === 'error') handlers.reject(new Error(`${message.error}: ${message.message}`));
    else handlers.resolve(message.result);
  };
  const send = (method, params = {}) =>
    new Promise((resolve, reject) => {
      pending.set(++lastId, { resolve, reject });
      socket.send(JSON.stringify({ id: lastId, method, params }));
    });

  await send('session.new', { capabilities: { alwaysMatch: { acceptInsecureCerts: true } } });
  const { context } = await send('browsingContext.create', { type: 'tab' });

  return {
    send,
    context,
    // Runs an expression in the page and returns its value (round-tripped through JSON).
    async evaluate(expression) {
      const result = await send('script.evaluate', {
        expression: `(async () => JSON.stringify(await (${expression})))()`,
        target: { context },
        awaitPromise: true,
      });
      if (result.type === 'exception') throw new Error(result.exceptionDetails.text);
      return result.result.value === undefined ? undefined : JSON.parse(result.result.value);
    },
    async close() {
      await Promise.race([send('browser.close').catch(() => {}), sleep(3000)]);
      await sleep(1500);
      if (firefox.exitCode === null) firefox.kill();
      await sleep(500);
      fs.rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 });
    },
  };
}

export const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
