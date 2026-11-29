// identity-pins -- two real browsers against an own chalkd (phase 142).
//
// The script makes a database and a chalkd for itself and removes both at the
// end. It needs the chalk-dev-pg container and a built bin/chalkd.
//   node .claude/skills/run-chalk/identity-pins.mjs
// CHALKD=<path> runs another binary. --only-messages stops after section 2, and
// --skip-takeover leaves section 3 out. Every check must print PASS.
// Screenshots and the server log go to /tmp/chalk-pins/.
import { chromium } from '@playwright/test';
import { createHmac, generateKeyPairSync, randomBytes, sign } from 'node:crypto';
import { execFileSync, spawn } from 'node:child_process';
import { appendFileSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';

const PORT = 8446, DB = 'chalk_pins_e2e', BASE = `http://localhost:${PORT}`;
const OUT = '/tmp/chalk-pins/';
rmSync(OUT, { recursive: true, force: true });
mkdirSync(OUT, { recursive: true });
const SERVERLOG = OUT + 'chalkd.log', PASSWORD = 'chalk Driver Passw0rd!!', RUN = Date.now() % 100000;
const psql = (db, sql) => execFileSync('docker', ['exec', '-i', 'chalk-dev-pg', 'psql', '-U', 'chalk', '-d', db, '-qAt', '-v', 'ON_ERROR_STOP=1', '-c', sql], { encoding: 'utf8' }).trim();
const q = (sql) => psql(DB, sql);
const results = [];
const check = (name, ok, detail = '') => {
  results.push(!!ok);
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${!ok && detail ? ' -- ' + String(detail).slice(0, 220) : ''}`);
};
async function until(fn, ms = 12000) {
  const end = Date.now() + ms;
  for (;;) {
    const v = await Promise.resolve().then(fn).catch(() => false);
    if (v || Date.now() > end) return v;
    await new Promise((r) => setTimeout(r, 150));
  }
}
const t = (id) => `[data-testid='${id}']`;

function totp(secret, skip = 0) {
  const A = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
  let bits = 0, value = 0; const key = [];
  for (const ch of secret.replace(/[=\s]/g, '').toUpperCase()) {
    value = (value << 5) | A.indexOf(ch); bits += 5;
    if (bits >= 8) { key.push((value >>> (bits - 8)) & 255); bits -= 8; }
  }
  const buf = Buffer.alloc(8);
  buf.writeBigUInt64BE(BigInt(Math.floor(Date.now() / 30000) + skip));
  const mac = createHmac('sha1', Buffer.from(key)).update(buf).digest();
  const o = mac[19] & 15;
  return String((mac.readUInt32BE(o) & 0x7fffffff) % 1e6).padStart(6, '0');
}

async function closers(page) {
  for (const [back, buttons] of [['whats-new-backdrop', t('whats-new-dismiss')], ['avatar-nudge-backdrop', `${t('avatar-nudge-later')}, ${t('avatar-nudge-close')}`]]) {
    await page.addLocatorHandler(page.locator(t(back)), async () => {
      await page.locator(buttons).first().dispatchEvent('click').catch(() => {});
    }, { noWaitAfter: true });
  }
}
async function register(page, user) {
  await page.goto('/');
  await page.locator('button.chalk-auth-link', { hasText: 'create an account' }).click();
  await page.locator(t('signup-username')).fill(user.name);
  await page.locator(`${t('signup-step-account')} input[type='email']`).fill(`${user.name}@e2e.invalid`);
  await page.locator(t('signup-account-next')).click();
  const pw = page.locator(`${t('signup-step-password')} input[type='password']`);
  await pw.nth(0).fill(PASSWORD);
  await pw.nth(1).fill(PASSWORD);
  await page.locator(t('signup-password-next')).click();
  await page.locator(t('signup-step-totp')).waitFor({ timeout: 180000 });
  user.secret = (await page.locator(t('signup-secret')).innerText()).trim();
  await page.locator(`${t('signup-step-totp')} input`).fill(totp(user.secret));
  await page.locator(t('signup-finish')).click();
  await page.locator(t('recovery-ack')).check({ timeout: 60000 });
  await page.locator(`${t('recovery-continue')}:not([disabled])`).click({ timeout: 30000 });
  await page.waitForSelector(t('identity-setup-generate'), { timeout: 30000 });
  const words = await page.locator(`${t('identity-phrase-words')} .chalk-recovery-word-text`).allInnerTexts();
  await page.locator(t('identity-ack')).check();
  for (const el of await page.locator(`${t('identity-challenge')} input[data-testid^='identity-challenge-']`).all()) {
    await el.fill(words[Number((await el.getAttribute('data-testid')).replace('identity-challenge-', ''))].trim());
  }
  await page.locator(t('identity-generate-confirm')).click();
  await page.waitForSelector("[data-state='open']", { timeout: 30000 });
  user.id = q(`select id from users where username='${user.name}'`);
}
async function signIn(page, user) {
  const form = page.locator(t('login-step-credentials'));
  await form.waitFor({ timeout: 20000 });
  await form.locator("input:not([type='password'])").first().fill(user.name);
  await form.locator("input[type='password']").fill(PASSWORD);
  await page.locator(t('login-credentials-next')).click();
  await page.locator(t('login-step-totp')).waitFor({ timeout: 120000 });
  // One code opens one sign-in, so wait for a step that this account did not use.
  for (;;) {
    const step = Math.floor(Date.now() / 30000);
    if (step > (user.step ?? 0)) { user.step = step; break; }
    await page.waitForTimeout(500);
  }
  await page.locator(`${t('login-step-totp')} input`).first().fill(totp(user.secret));
  await page.locator(t('login-totp-submit')).click();
  await page.waitForSelector("[data-state='open']", { timeout: 60000 });
}
const signedInAs = (page) => page.locator(t('status-user-menu-trigger')).innerText({ timeout: 8000 }).catch(() => '');
const open = async (page, name) => {
  await page.locator(t('sidebar-item'), { hasText: name }).first().click({ timeout: 15000 });
  await page.locator(t('composer-input')).waitFor();
};
const message = (page, text) => page.locator(t('message'), { hasText: text }).last();
const shown = (page, text, ms) => until(() => message(page, text).isVisible(), ms);
async function say(page, text) {
  await page.locator(t('composer-input')).fill(text);
  await page.locator(t('composer-send')).click();
}
// A scroll closes the menu, and a picture that loads can scroll the list. The
// helper opens the menu again and reports it.
async function menu(page, text, kind) {
  for (let n = 1; ; n++) {
    await message(page, text).locator(t('message-body')).click({ button: 'right' });
    try {
      await page.locator(t(`message-menu-${kind}`)).click({ timeout: 3000 });
      return;
    } catch (e) {
      console.log(`NOTE  the menu for ${kind} was gone, attempt ${n}`);
      await page.screenshot({ path: `${OUT}menu-${kind}-${n}.png` });
      if (n === 3) throw e;
    }
  }
}
async function create(page, name, friend, voice) {
  await page.locator(t('sidebar-new')).click();
  await page.locator(t('create-modal-name')).fill(name);
  if (voice) await page.locator(t('create-modal-voice')).check();
  await page.locator(t('friend-picker-item'), { hasText: friend }).first().click();
  await page.locator(t('create-modal-submit')).click();
  await page.locator(t('create-modal')).waitFor({ state: 'detached', timeout: 15000 });
}
const members = async (page) => {
  if (!(await page.locator('.chalk-members-body').isVisible().catch(() => false))) {
    await page.locator(".chalk-enc-indicator").first().click();
  }
  await page.locator('.chalk-members-body').waitFor();
};
const closeMembers = async (page) => {
  await page.locator(".chalk-modal-close[aria-label='close']").last().click().catch(() => {});
  await page.locator('.chalk-members-body').waitFor({ state: 'detached', timeout: 5000 }).catch(() => {});
};
const row = (page, name) => page.locator('.chalk-members-row', { hasText: name });
const version = (ch) => Number(q(`select current_key_version from channels where id='${ch}'`));
const hasWrap = (ch, v, u) => q(`select count(*) from channel_keys where channel_id='${ch}' and key_version=${v} and recipient_id='${u.id}'`) === '1';
const channel = (name) => q(`select id from channels where name='${name}'`);
const serverLog = () => readFileSync(SERVERLOG, 'utf8');
if (process.argv.includes('--only-messages')) console.log('# sections 1 and 2 only');
const refusals = () => (serverLog().match(/security: device_refused/g) ?? []).length;

let server, browser;
const pages = {};
async function cleanup() {
  await browser?.close().catch(() => {});
  if (server && server.exitCode === null) {
    server.kill('SIGTERM');
    await Promise.race([new Promise((r) => server.once('exit', r)), new Promise((r) => setTimeout(r, 8000))]);
    if (server.exitCode === null) server.kill('SIGKILL');
  }
  psql('postgres', `drop database if exists ${DB} with (force)`);
}

try {
  if (await fetch(BASE + '/healthz').then(() => true, () => false)) throw new Error(`port ${PORT} is in use`);
  psql('postgres', `drop database if exists ${DB} with (force)`);
  psql('postgres', `create database ${DB}`);
  const key = () => randomBytes(32).toString('base64');
  server = spawn(process.env.CHALKD || './bin/chalkd', [`--listen=127.0.0.1:${PORT}`, '--tls-mode=off', '--log-level=info'], {
    stdio: ['ignore', 'pipe', 'pipe'],
    env: {
      PATH: process.env.PATH, HOME: process.env.HOME,
      CHALK_DB_URL: `postgres://chalk:chalk@127.0.0.1:5432/${DB}?sslmode=disable`,
      CHALK_TOTP_ENC_KEY: key(), CHALK_SERVER_ID_KEY: key(), CHALK_OPEN_REGISTRATION: '1', CHALK_PUBLIC_URL: BASE,
      CHALK_RP_ID: 'localhost', CHALK_RP_ORIGINS: BASE,
      CHALK_VOICE_ENABLED: 'true', CHALK_TURN_URLS: 'turn:localhost:3478', CHALK_TURN_SECRET: 'devsecret',
    },
  });
  for (const s of [server.stdout, server.stderr]) s.on('data', (d) => appendFileSync(SERVERLOG, d));
  writeFileSync(SERVERLOG, '');
  if (!(await until(() => fetch(BASE + '/api/auth/config').then((r) => r.ok), 60000))) throw new Error('chalkd did not start');

  const args = ['--no-sandbox', '--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'];
  browser = await chromium.launch({ args });
  const errors = [];
  for (const n of ['A', 'B']) {
    const ctx = await browser.newContext({ baseURL: BASE, viewport: { width: 1280, height: 860 }, permissions: ['microphone', 'camera'] });
    pages[n] = await ctx.newPage();
    pages[n].setDefaultTimeout(15000);
    pages[n].on('pageerror', (e) => errors.push(`${n}: ${e}`));
    pages[n].on('console', (m) => appendFileSync(OUT + `console-${n}.log`, `${m.type()} ${m.text()}\n`));
    await closers(pages[n]);
  }
  const { A, B } = pages;
  const ann = { name: `ann${RUN}` }, bob = { name: `bob${RUN}` };
  console.log('# two accounts (Argon2id in the browser is slow)');
  await register(A, ann);
  await register(B, bob);

  console.log('# 1 friends, channel, messages');
  await A.locator(t('sidebar-add-friend')).click();
  await A.locator(t('friends-directory-row'), { hasText: bob.name }).locator(t('friends-directory-add')).click();
  await A.waitForTimeout(500);
  await A.locator(t('friends-panel-close')).click();
  await B.locator(t('sidebar-add-friend')).click();
  await B.locator(t('friends-tab-pending')).click();
  await B.locator(t('friends-action-accept')).first().click();
  await B.locator(t('friends-tab-friends')).click();
  check('friend request and accept', await until(() => B.locator(t('friends-list-row'), { hasText: ann.name }).isVisible()));
  await B.locator(t('friends-panel-close')).click();
  await create(A, 'alpha', bob.name);
  const ch = channel('alpha');
  check('a new channel hands the key to the member', await until(() => hasWrap(ch, 1, bob)));
  await open(A, 'alpha');
  await say(A, 'one from ann');
  await open(B, 'alpha');
  check('bob reads ann', await shown(B, 'one from ann'));
  await say(B, 'two from bob');
  check('ann reads bob', await shown(A, 'two from bob'));
  check('the author on the server is the account that wrote', q(`select string_agg(u.username, ',' order by m.seq) from messages m join devices d on d.id=m.sender_device_id join users u on u.id=d.user_id where m.channel_id='${ch}'`) === `${ann.name},${bob.name}`);
  await menu(A, 'one from ann', 'edit');
  await until(() => A.locator(t('composer-input')).inputValue().then((v) => v === 'one from ann'));
  await say(A, 'one edited');
  check('edit reaches bob', await shown(B, 'one edited'));
  await say(A, 'three to delete');
  await shown(B, 'three to delete');
  await menu(A, 'three to delete', 'delete');
  await A.locator(t('confirm-modal-confirm')).click({ timeout: 2500 }).catch(() => {});
  check('delete reaches bob', await until(async () => !(await B.locator(t('message-body'), { hasText: 'three to delete' }).count())));
  await message(B, 'one edited').locator(t('message-body')).click({ button: 'right' });
  await B.locator("[data-testid^='message-menu-quick-']").first().click();
  check('reaction reaches ann', await until(() => A.locator("[data-testid^='message-reactions-'] button").first().isVisible()));
  await A.locator(t('composer-file-input')).setInputFiles({ name: 'dot.png', mimeType: 'image/png', buffer: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64') });
  await A.locator(t('composer-chip')).waitFor();
  await A.waitForTimeout(800);
  await A.locator(t('composer-send')).click();
  check('an upload reaches bob', await until(() => B.locator(`${t('attachment-image')}, ${t('attachment-img')}`).first().isVisible(), 20000));
  await menu(B, 'two from bob', 'reply');
  await B.locator(t('thread-panel')).waitFor();
  const reply = B.locator(`${t('thread-panel')} ${t('composer-input')}, ${t('thread-panel')} textarea`).first();
  // The composer clears its draft one time after it appears and then takes the focus.
  await until(() => reply.evaluate((el) => el === document.activeElement));
  await B.waitForTimeout(300);
  await reply.fill('in the thread');
  await reply.press('Enter');
  const stored = await until(() => q(`select count(*) from messages where channel_id='${ch}' and thread_id is not null`) === '1');
  if (!stored) await B.screenshot({ path: OUT + 'thread.png' });
  check('a thread reply is stored', stored, `left in the input: ${JSON.stringify(await reply.inputValue().catch(() => 'gone'))}, panel: ${(await B.locator(t('thread-panel')).innerText().catch(() => '')).replace(/\s+/g, ' ').slice(0, 120)}`);
  await B.locator(t('thread-panel-close')).click();
  check('no verification warning on either side', (await A.locator("[data-testid^='message-verify-']").count()) + (await B.locator("[data-testid^='message-verify-']").count()) === 0);
  await A.reload();
  await A.waitForSelector("[data-state='open']");
  await open(A, 'alpha');
  check('history opens after a reload', await shown(A, 'two from bob'));

  console.log('# 2 remove, rotate, add again');
  await members(A);
  await row(A, bob.name).locator('.chalk-members-remove').click();
  await A.locator(t('confirm-modal-confirm')).click({ timeout: 2500 }).catch(() => {});
  check('remove member', await until(() => q(`select count(*) from channel_members where channel_id='${ch}' and user_id='${bob.id}'`) === '0'));
  await closeMembers(A);
  await say(A, 'bob must not read this');
  check('a send after a removal rotates the key', await until(() => version(ch) === 2 && q(`select count(*) from messages where channel_id='${ch}' and key_version=2`) === '1'));
  check('the removed member has no new key', !hasWrap(ch, 2, bob));
  await members(A);
  await A.locator('.chalk-members-add-toggle', { hasText: 'add member' }).click();
  await A.locator('.chalk-members-add-friend', { hasText: bob.name }).click();
  check('a member added again gets the current key', await until(() => hasWrap(ch, 2, bob)));
  await closeMembers(A);
  await open(B, 'alpha');
  await say(A, 'welcome back bob');
  check('and reads new messages', await shown(B, 'welcome back bob'));

  if (process.argv.includes('--only-messages')) throw Object.assign(new Error('stop'), { stop: true });

  const ID = 'chalk.deviceId';
  if (!process.argv.includes('--skip-takeover')) {
  console.log('# 3 takeover of a device id');
  const annDevice = await A.evaluate((k) => localStorage.getItem(k), ID);
  const authors = () => q(`select string_agg(distinct u.username, ',') from messages m join devices d on d.id=m.sender_device_id join users u on u.id=d.user_id where m.sender_device_id='${annDevice}'`);
  check('control: before the attack, ann wrote the messages of that device', authors() === ann.name, authors());
  const raw = await B.evaluate((device) => new Promise((done) => {
    const ws = new WebSocket(location.origin.replace('http', 'ws') + '/ws', ['chalk.v1']);
    ws.onopen = () => ws.send(JSON.stringify({ type: 'hello', payload: { device_id: device, device_type: 'desktop' } }));
    ws.onmessage = (e) => { done('accepted ' + String(e.data).slice(0, 40)); ws.close(); };
    ws.onclose = (e) => done(`${e.code} ${e.reason}`);
  }), annDevice);
  check('a raw connection with the device id of ann is refused', raw === '1008 device unavailable', raw);
  check('the stored messages of ann still have ann as their author', authors() === ann.name, authors());
  check('the server logged it', refusals() === 1, refusals());
  const upload = (page, device) => page.evaluate(async ([dev, cid]) => {
    const r = await fetch('/api/attachments/init', {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ channel_id: cid, device_id: dev, key_version: 2, byte_len: 64, enc_meta: 'AAAA' }),
    });
    return `${r.status} ${JSON.stringify(await r.json().catch(() => ''))}`;
  }, [device, ch]);
  const own = await upload(B, await B.evaluate((k) => localStorage.getItem(k), ID));
  check('control: an upload with the own device id is accepted', /^20\d /.test(own), own);
  const foreign = await upload(B, annDevice);
  check('an upload that names the device id of ann is refused', foreign.startsWith('403 ') && foreign.includes('device_unavailable'), foreign);
  check('the device still belongs to ann', q(`select user_id from devices where id='${annDevice}'`) === ann.id);
  let loads = 0;
  B.on('load', () => loads++);
  await B.evaluate(([k, v]) => localStorage.setItem(k, v), [ID, annDevice]);
  await B.reload();
  const fresh = await until(() => B.evaluate(([k, v]) => { const id = localStorage.getItem(k); return id && id !== v ? id : false; }, [ID, annDevice]));
  await B.waitForSelector("[data-state='open']", { timeout: 30000 });
  await B.waitForTimeout(2500);
  check('the page of bob made a new id', !!fresh, fresh);
  check('with exactly one extra reload', loads === 2, loads);
  check('bob is still bob', (await signedInAs(B)).includes(bob.name));
  check('the new id belongs to bob', q(`select user_id from devices where id='${fresh}'`) === bob.id);
  await open(B, 'alpha');
  await say(B, 'bob with a new device');
  check('bob still writes, and as bob', (await shown(A, 'bob with a new device')) && q(`select u.username from messages m join devices d on d.id=m.sender_device_id join users u on u.id=d.user_id where m.channel_id='${ch}' order by m.seq desc limit 1`) === bob.name);
  await say(A, 'ann is still ann');
  check('ann was not disturbed', (await shown(B, 'ann is still ann')) && (await signedInAs(A)).includes(ann.name));

  }

  console.log('# 4 voice');
  await create(A, 'lounge', bob.name, true);
  await A.locator(t('call-rail-foot')).waitFor({ timeout: 20000 }).catch(async () => { await A.locator(t('voice-join')).click(); await A.locator(t('call-rail-foot')).waitFor(); });
  const room = channel('lounge');
  const joinVoice = async () => {
    await B.locator(t('sidebar-item'), { hasText: 'lounge' }).first().click();
    // Opening a voice room joins it. The button shows only when that did not happen.
    await B.locator(t('voice-join')).dispatchEvent('click', undefined, { timeout: 2500 }).catch(() => {});
    return until(() => q(`select count(*) from voice_participants where channel_id='${room}'`) === '2', 20000);
  };
  const connected = (p) => until(() => p.locator('.chalk-voice-peer, .chalk-call-rail-tile').count().then((n) => n >= 1), 15000);
  check('both are in the voice room', await joinVoice());
  const linked = await until(() => /conn state .* = connected/.test(readFileSync(OUT + 'console-B.log', 'utf8')), 25000);
  check('the call connects', linked && (await connected(A)));
  await B.screenshot({ path: OUT + 'voice.png' });
  await B.locator(t('call-rail-leave')).first().click();
  check('leave clears the participant', await until(() => q(`select count(*) from voice_participants where channel_id='${room}' and user_id='${bob.id}'`) === '0'));
  await A.locator(t('call-rail-leave')).first().click();
  await A.waitForTimeout(500);

  console.log('# 4b voice with a replaced identity');
  // The pin that ann holds for bob becomes another key. For ann, the key that
  // the server serves for bob is then a replacement, and bob signs with it.
  const pin = (value) => A.evaluate(([id, v]) => new Promise((done, fail) => {
    const open = indexedDB.open('chalk');
    open.onerror = () => fail(open.error);
    open.onsuccess = () => {
      const db = open.result, store = db.transaction('verifications', 'readwrite').objectStore('verifications'), get = store.get(id);
      get.onsuccess = () => {
        const old = get.result?.ed25519PubB64 ?? null;
        if (old === null) { db.close(); done(null); return; }
        const put = store.put({ ...get.result, ed25519PubB64: v ?? old });
        put.onsuccess = () => { db.close(); done(old); };
        put.onerror = () => fail(put.error);
      };
      get.onerror = () => fail(get.error);
    };
  }), [bob.id, value]);
  const realPin = await pin(null);
  check('control: ann pinned bob', realPin === q(`select replace(encode(ed25519_pub,'base64'), E'\\n', '') from identity_keys where user_id='${bob.id}'`), realPin);
  const consoleOf = (n) => readFileSync(OUT + `console-${n}.log`, 'utf8');
  const enter = async (p) => {
    await p.locator(t('sidebar-item'), { hasText: 'lounge' }).first().click();
    await p.locator(t('voice-join')).dispatchEvent('click', undefined, { timeout: 2500 }).catch(() => {});
    await p.locator(t('call-rail-leave')).waitFor();
  };
  const talk = async () => {
    const mark = consoleOf('A').length;
    await enter(A);
    await enter(B);
    const here = await until(() => q(`select count(*) from voice_participants where channel_id='${room}'`) === '2');
    const log = () => consoleOf('A').slice(mark);
    const outcome = await until(() => (/ABORT .*identity check failed/.test(log()) ? 'refused' : /conn state .* = connected/.test(log()) ? 'connected' : false), 25000);
    await A.screenshot({ path: OUT + `voice-${outcome}.png` });
    for (const p of [B, A]) await p.locator(t('call-rail-leave')).click();
    await until(() => q(`select count(*) from voice_participants where channel_id='${room}'`) === '0');
    return here ? outcome : 'not in the room';
  };
  await pin(randomBytes(32).toString('base64'));
  const refusedCall = await talk();
  check('ann refuses the call of the replaced identity', refusedCall === 'refused', refusedCall);
  await pin(realPin);
  const goodCall = await talk();
  check('control: with the right pin the same call connects', goodCall === 'connected', goodCall);

  console.log('# 5 a replaced identity');
  await open(A, 'alpha');
  await open(B, 'alpha');
  const before = version(ch);
  const x = generateKeyPairSync('x25519'), ed = generateKeyPairSync('ed25519');
  const rawPub = (k) => k.publicKey.export({ type: 'spki', format: 'der' }).subarray(-32);
  const old = q(`select encode(x25519_pub,'hex')||' '||encode(ed25519_pub,'hex')||' '||encode(self_sig,'hex') from identity_keys where user_id='${bob.id}'`).split(' ');
  const put = (xp, ep, sg) => q(`update identity_keys set x25519_pub='\\x${xp}', ed25519_pub='\\x${ep}', self_sig='\\x${sg}' where user_id='${bob.id}'`);
  put(rawPub(x).toString('hex'), rawPub(ed).toString('hex'), sign(null, rawPub(x), ed.privateKey).toString('hex'));
  await A.reload();
  await A.waitForSelector("[data-state='open']");
  await open(A, 'alpha');
  await A.waitForTimeout(1500);
  await members(A);
  await A.locator('.chalk-members-rotate').click();
  await A.locator(t('confirm-modal-confirm')).click({ timeout: 2500 }).catch(() => {});
  check('the rotation goes through without bob', await until(() => version(ch) === before + 1), `v${version(ch)}`);
  await A.waitForTimeout(1500);
  check('the replaced identity got no key', !hasWrap(ch, before + 1, bob));
  check('ann has the new key', hasWrap(ch, before + 1, ann));
  check('the members panel shows the identity wall', await until(() => A.locator(t('identity-wall')).isVisible()));
  await A.screenshot({ path: OUT + 'wall.png' });
  const reshare = A.locator('.chalk-members-reshare');
  if (await reshare.isVisible().catch(() => false)) await reshare.click();
  await A.waitForTimeout(1500);
  check('a manual re-share gives no key either', !hasWrap(ch, before + 1, bob));
  await closeMembers(A);
  const bar = A.locator(t('roster-notice'));
  check('the channel shows the key-changed warning', (await until(() => bar.isVisible())) && /identity key changed/.test(await bar.innerText()), await bar.innerText().catch(() => 'no bar'));
  await A.screenshot({ path: OUT + 'notice.png' });
  await say(A, 'sealed without bob');
  check('ann can still write', await until(() => q(`select count(*) from messages where channel_id='${ch}' and key_version=${before + 1}`) === '1'));
  await A.waitForTimeout(1200);
  check('bob cannot read it', !(await message(B, 'sealed without bob').isVisible().catch(() => false)));
  await members(A);
  await row(A, bob.name).locator('.chalk-verify-badge').click();
  await A.locator('.chalk-verify-mark').click();
  check('looking at the new identity is not a confirmation', !hasWrap(ch, before + 1, bob));
  await A.locator(".chalk-verify-confirm-yes, button:text-is('confirm')").first().click();
  check('after the confirm, bob gets the key', await until(() => hasWrap(ch, before + 1, bob)));
  await A.screenshot({ path: OUT + 'confirmed.png' });
  await closeMembers(A);
  put(...old);

  console.log('# 6 two people in one browser');
  const logout = async () => {
    await B.locator(t('status-user-menu-trigger')).click();
    await B.locator(t('status-user-menu-logout')).click();
  };
  await logout();
  await signIn(B, ann);
  check('ann signs in on the browser of bob', (await signedInAs(B)).includes(ann.name));
  check('with a device of ann', q(`select user_id from devices where id='${await B.evaluate((k) => localStorage.getItem(k), ID)}'`) === ann.id);
  await logout();
  await signIn(B, bob);
  check('bob signs in again', (await signedInAs(B)).includes(bob.name));
  check('no further takeover was refused', refusals() === (process.argv.includes('--skip-takeover') ? 0 : 2), refusals());
  check('no page error', errors.length === 0, errors.join(' | '));
} catch (e) {
  if (!e.stop) check('the run completed', false, e.stack ?? e);
  for (const [n, p] of Object.entries(pages)) await p.screenshot({ path: OUT + `failure-${n}.png` }).catch(() => {});
} finally {
  await cleanup();
}
const bad = results.filter((r) => !r).length;
console.log(`\n${results.length - bad}/${results.length} checks passed. Output: ${OUT}`);
process.exit(bad ? 1 : 0);
