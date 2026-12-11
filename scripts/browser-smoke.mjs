import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { setTimeout as pause } from 'node:timers/promises';

const browserPath = process.argv[2] || 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const tempRoot = resolve(tmpdir());
const folder = await mkdtemp(join(tempRoot, 'vita-browser-'));
const server = spawn(process.execPath, ['server.mjs'], {
  env: { ...process.env, VITA_PORT: '0', VITA_DB: join(folder, 'smoke.sqlite'), GEMINI_API_KEY: '' },
  stdio: ['ignore', 'pipe', 'inherit']
});
let browser;
let socket;

function deadline(promise, label, duration = 5000) {
  const timeout = new AbortController();
  const expiry = pause(duration, undefined, { signal: timeout.signal }).then(() => {
    throw new Error('Timed out waiting for ' + label);
  });
  return Promise.race([promise, expiry]).finally(() => timeout.abort());
}

async function waitFor(operation, label, attempts = 100) {
  for (let attempt = 0; attempt < attempts; attempt++) {
    const result = await operation();
    if (result) return result;
    await pause(100);
  }
  throw new Error('Timed out waiting for ' + label);
}

try {
  const base = await deadline(Promise.race([
    once(server.stdout, 'data').then(([message]) => String(message).trim().split(' ').at(-1)),
    once(server, 'exit').then(([code]) => { throw new Error('VITA server exited with ' + code); })
  ]), 'VITA startup');
  const profile = join(folder, 'profile');
  browser = spawn(browserPath, [
    '--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check', '--disable-background-networking',
    '--remote-debugging-port=0', '--user-data-dir=' + profile, 'about:blank'
  ], { windowsHide: true, stdio: ['ignore', 'ignore', 'pipe'] });
  let browserErrors = '';
  browser.stderr.on('data', message => { browserErrors = (browserErrors + message).slice(-3500); });
  browser.on('error', error => { browserErrors += error.message; });
  let port;
  try {
    port = await waitFor(async () => (await readFile(join(profile, 'DevToolsActivePort'), 'utf8')
      .catch(() => '')).split(/\r?\n/)[0], 'Edge DevTools');
  } catch (error) {
    throw new Error(error.message + '\n' + browserErrors);
  }
  const targets = await (await fetch('http://127.0.0.1:' + port + '/json/list', { signal: AbortSignal.timeout(5000) })).json();
  const page = targets.find(target => target.type === 'page');
  assert.ok(page);
  // This ephemeral Edge profile owns the sole debugger target.
  socket = new WebSocket(page.webSocketDebuggerUrl);
  await deadline(Promise.race([
    once(socket, 'open'),
    once(socket, 'error').then(([event]) => { throw new Error(event.message || 'Edge debugger connection failed'); })
  ]), 'Edge WebSocket');
  let nextId = 0;
  const pending = new Map();
  const pageErrors = [];
  socket.addEventListener('message', event => {
    const message = JSON.parse(event.data);
    if (message.method === 'Runtime.exceptionThrown') pageErrors.push(message.params.exceptionDetails);
    const entry = pending.get(message.id);
    if (!entry) return;
    pending.delete(message.id);
    if (message.error) entry.reject(new Error(message.error.message));
    else entry.accept(message.result);
  });
  function cdp(method, params = {}) {
    return deadline(new Promise((accept, reject) => {
      const id = ++nextId;
      pending.set(id, { accept, reject });
      socket.send(JSON.stringify({ id, method, params }));
    }), method);
  }
  async function evaluate(expression) {
    const result = await cdp('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
    if (result.exceptionDetails) throw new Error(result.exceptionDetails.exception?.description || result.exceptionDetails.text);
    return result.result.value;
  }
  async function show(view) {
    await evaluate(`window.dispatchEvent(new CustomEvent('vita:navigate', { detail: ${JSON.stringify(view)} }))`);
    await waitFor(() => evaluate(`[document.body.dataset.view, document.body.dataset.vitaPage].includes(${JSON.stringify(view)})`), view + ' page');
  }
  async function screenshot(name, width, height, mobile = false) {
    if (!process.env.VITA_SCREENSHOT_DIR) return;
    const destination = resolve(process.env.VITA_SCREENSHOT_DIR);
    await mkdir(destination, { recursive: true });
    await cdp('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile });
    await pause(350);
    const { data } = await cdp('Page.captureScreenshot', { format: 'png', fromSurface: true });
    await writeFile(join(destination, name + '.png'), Buffer.from(data, 'base64'));
  }
  await cdp('Runtime.enable');
  await cdp('Page.enable');
  // Inject a deterministic speech adapter to verify the real browser UI and backend,
  // without depending on microphone hardware or an external speech service.
  await cdp('Page.addScriptToEvaluateOnNewDocument', { source: `
    window.SpeechRecognition = class {
      start() {
        this.onstart();
        const result = [{ transcript: 'I walked home. I had an idli. I felt chest tightness for two minutes.' }];
        result.isFinal = true;
        this.onresult({ resultIndex: 0, results: [result] });
      }
      stop() { this.onend(); }
    };
  ` });
  await cdp('Emulation.setDeviceMetricsOverride', { width: 1280, height: 900, deviceScaleFactor: 1, mobile: false });
  await cdp('Page.navigate', { url: base });
  await waitFor(() => evaluate("Boolean(document.querySelector('#mic')?.onclick)"), 'journal module');
  await show('journal');
  assert.equal(await evaluate("document.querySelector('#mic').getClientRects().length > 0"), true);
  await screenshot('vita-voice-1366', 1366, 768);
  await evaluate("document.querySelector('#mic').click()");
  assert.equal(await evaluate("document.querySelector('#mic').getAttribute('aria-pressed')"), 'true');
  assert.match(await evaluate("document.querySelector('#note').value"), /walked home/);
  await evaluate("document.querySelector('#mic').click(); document.querySelector('#extract').click()");
  await waitFor(() => evaluate("document.querySelectorAll('#drafts .draft').length === 3"), 'voice drafts');
  assert.deepEqual(await (await fetch(base + '/api/events')).json(), []);
  await evaluate("document.querySelector('#follow-up-reply').value = 'About 20 minutes.'; document.querySelector('#follow-up-form button').click()");
  await waitFor(() => evaluate("Array.from(document.querySelectorAll('#drafts textarea')).some(field => field.value.includes('20 minutes'))"), 'follow-up draft');
  await evaluate("document.querySelector('#save').click()");
  await show('timeline');
  await waitFor(() => evaluate("document.querySelector('#events').textContent.includes('20 minutes')"), 'saved entry');
  await show('wearables');
  await evaluate(`
    const transfer = new DataTransfer();
    transfer.items.add(new File(['timestamp,type,value\\n' + new Date().toISOString().slice(0, 19) + 'Z,steps,123'], 'smoke.csv', { type: 'text/csv' }));
    document.querySelector('#wearable-file').files = transfer.files;
    document.querySelector('#wearable-import').click();
  `);
  await waitFor(() => evaluate("document.querySelector('#wearable-detail').textContent.includes('123 steps')"), 'wearable chart');
  await waitFor(() => evaluate(`(() => {
    const canvas = document.querySelector('#wearable-chart');
    const rect = canvas.getBoundingClientRect();
    canvas.dispatchEvent(new PointerEvent('pointermove', { clientX: rect.left + rect.width / 2 }));
    return document.querySelector('#wearable-tooltip').textContent.includes('123 steps');
  })()`), 'wearable pointer tooltip');
  await show('reports');
  await waitFor(() => evaluate(`(() => {
    const visit = document.querySelector('#clinician-reports');
    return visit.textContent.includes('Activity · 1') && visit.textContent.includes('Latest 123 steps')
      && Boolean(visit.querySelector('.awareness-card'));
  })()`), 'visit report and awareness refresh');
  await show('medical-documents');
  await evaluate(`
    function reportButton(text) {
      return Array.from(document.querySelectorAll('#clinician-reports button')).find(button => button.textContent === text);
    }
    reportButton('Use fictional example').click();
    reportButton('Preview instructions').click();
  `);
  await waitFor(() => evaluate("Boolean(reportButton('Confirm selected instructions'))"), 'clinician preview');
  assert.deepEqual(await (await fetch(base + '/api/clinician/instructions')).json(), []);
  await evaluate("reportButton('Confirm selected instructions').click()");
  await waitFor(() => evaluate("/Saved [0-9]+ confirmed instructions/.test(document.querySelector('#clinician-reports').textContent)"), 'clinician confirmation');
  await show('reports');
  await waitFor(() => evaluate("reportButton('Print visit summary')?.disabled === false"), 'print-ready report');
  await evaluate(`
    window.print = () => {
      window.printPreviewText = document.querySelector('#visit-print')?.textContent;
    };
    reportButton('Print visit summary').click();
  `);
  assert.match(await evaluate('window.printPreviewText'), /VITA.*Visit/i);
  await show('overview');
  await waitFor(() => evaluate("!document.querySelector('#demo-toggle').disabled"), 'fictional profile control');
  await evaluate("document.querySelector('#demo-toggle').click()");
  await waitFor(() => evaluate(`
    document.querySelector('#insight-scope').value === 'fictional' &&
    Boolean(document.querySelector('#insight-cards .insight-evidence'))
  `), 'fictional insights and evidence');
  const fictionalRows = await (await fetch(base + '/api/events')).json();
  assert.equal(new Set(fictionalRows.filter(row => row.source === 'fictional').map(row => row.occurredOn)).size, 7);
  await screenshot('vita-overview-1920', 1920, 1080);
  await screenshot('vita-overview-mobile', 390, 844, true);
  await show('preventive-insights');
  await evaluate("document.querySelector('#insight-cards .insight-evidence summary').click()");
  await evaluate("document.querySelector('#insight-cards .insight-evidence a').click()");
  assert.match(await evaluate('document.activeElement.id'), /^(journal|measurement)--[0-9]+$/);
  await show('overview');
  await evaluate("document.querySelector('#demo-toggle').click()");
  await waitFor(() => evaluate("document.querySelector('#insight-scope').value === 'personal'"), 'fictional profile removal');
  assert.equal((await (await fetch(base + '/api/events')).json()).length, 3);
  await show('intelligence');
  await waitFor(() => evaluate("Boolean(document.querySelector('#evaluation table'))"), 'stroke baseline table');
  await waitFor(() => evaluate("/random forest/i.test(document.querySelector('#health-intelligence').textContent)"), 'new model dashboard');
  await evaluate(`
    const [dataset, model] = document.querySelectorAll('#health-intelligence .study-tools select');
    dataset.value = '1';
    dataset.dispatchEvent(new Event('change'));
    model.value = '1';
    model.dispatchEvent(new Event('change'));
  `);
  assert.equal(await evaluate("Boolean(document.querySelector('#health-intelligence .study-matrix')) && document.querySelector('#health-intelligence').textContent.includes('Recorded stroke')"), true);
  await show('settings');
  assert.equal(await evaluate("document.querySelector('#demo-toggle').getClientRects().length > 0"), true);
  await show('intelligence');
  await cdp('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
  assert.equal(await evaluate('document.documentElement.scrollWidth <= window.innerWidth'), true, 'mobile layout fits viewport');
  assert.deepEqual(pageErrors, []);
  console.log('Edge browser smoke passed: transcription, review and save, wearable chart, visit report and print, demo load and removal, linked evidence, model dashboard, and mobile width.');
} finally {
  socket?.close();
  if (browser?.pid && browser.exitCode === null) browser.kill();
  if (server.exitCode === null) server.kill();
  if (resolve(folder).startsWith(tempRoot + '\\vita-browser-') || resolve(folder).startsWith(tempRoot + '/vita-browser-'))
    await rm(folder, { recursive: true, force: true, maxRetries: 8, retryDelay: 100 }).catch(() => {});
}
