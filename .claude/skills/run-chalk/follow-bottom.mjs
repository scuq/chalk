// follow-bottom -- 143-4a: a reader at the bottom stays there while rows grow.
//
// It needs a browser, because the fault is the order of a scroll event and the
// resize observer in one frame. The pure rules are in web/src/chat/follow.test.ts.
// PASS = each growth without a scroll of the reader ends at the bottom, and a
// reader who scrolls up stays where they are.
//
// The test server must have `CHALK_TOTP_ENC_KEY` set, because the probe
// registers users with TOTP. SKILL.md shows how to start such a server.
//
// Run from the repo root against a test server:
//   CHALK_BASE=http://localhost:8443 node .claude/skills/run-chalk/follow-bottom.mjs
import { chromium, devices } from '@playwright/test';
import { createHmac } from 'node:crypto';
import { deflateSync } from 'node:zlib';
import { mkdirSync, rmSync, writeFileSync, appendFileSync } from 'node:fs';

// 147-2: on the phone, add a friend and new channel sit in the "more" sheet
// of the bottom bar. On the desktop the sheet does not exist, so the helper does nothing.
const openMore = async (page) => {
  const more = page.locator("[data-testid='zucker-more']:visible");
  if (await more.count()) await more.click();
};

const BASE = process.env.CHALK_BASE || 'http://localhost:8443';
const OUT = '/tmp/chalk-follow/';
rmSync(OUT, { recursive: true, force: true });
mkdirSync(OUT, { recursive: true });
const LOG = OUT + 'probe.log';
writeFileSync(LOG, '');
const log = (...a) => appendFileSync(LOG, a.map((x) => (typeof x === 'string' ? x : JSON.stringify(x))).join(' ') + '\n');
const say = (...a) => { console.log(...a); log(...a); };

const RUN = Date.now() % 100000;
const USER_A = `lprobe${RUN}`;
const USER_B = `lpeer${RUN}`;
const PASSWORD = 'chalk Driver Passw0rd!!';
const GROUP = 'grp' + RUN;

// ---- TOTP -------------------------------------------------------------
function base32Decode(s) {
  const A = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
  let bits = 0, value = 0; const out = [];
  for (const ch of s.replace(/=+$/, '').replace(/\s/g, '').toUpperCase()) {
    const i = A.indexOf(ch); if (i < 0) continue;
    value = (value << 5) | i; bits += 5;
    if (bits >= 8) { out.push((value >>> (bits - 8)) & 0xff); bits -= 8; }
  }
  return Buffer.from(out);
}
function totpNow(secretB32) {
  const key = base32Decode(secretB32);
  const counter = Math.floor(Date.now() / 1000 / 30);
  const buf = Buffer.alloc(8);
  buf.writeUInt32BE(Math.floor(counter / 2 ** 32), 0);
  buf.writeUInt32BE(counter >>> 0, 4);
  const mac = createHmac('sha1', key).update(buf).digest();
  const off = mac[mac.length - 1] & 0x0f;
  const bin = ((mac[off] & 0x7f) << 24) | (mac[off + 1] << 16) | (mac[off + 2] << 8) | mac[off + 3];
  return String(bin % 1_000_000).padStart(6, '0');
}

// ---- PNG generator ----------------------------------------------------
const CRC_T = (() => {
  const t = new Int32Array(256);
  for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c; }
  return t;
})();
const crc32 = (buf) => { let c = ~0; for (const b of buf) c = CRC_T[(c ^ b) & 0xff] ^ (c >>> 8); return (~c) >>> 0; };
function pngChunk(type, data) {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const t = Buffer.from(type, 'ascii');
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(Buffer.concat([t, data])));
  return Buffer.concat([len, t, data, crc]);
}
function makePNG(w, h, seed) {
  const raw = Buffer.alloc((w * 3 + 1) * h);
  for (let y = 0; y < h; y++) {
    const off = y * (w * 3 + 1);
    for (let x = 0; x < w; x++) {
      const p = off + 1 + x * 3;
      raw[p] = (x + seed) % 256; raw[p + 1] = (y * 2 + seed) % 256; raw[p + 2] = (seed * 37) % 256;
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 2;
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    pngChunk('IHDR', ihdr), pngChunk('IDAT', deflateSync(raw)), pngChunk('IEND', Buffer.alloc(0)),
  ]);
}
const imgFile = (name, w, h, seed) => { const p = OUT + name; writeFileSync(p, makePNG(w, h, seed)); return p; };

// ---- registration -----------------------------------------------------
async function register(page, username) {
  // 135-3: The "what's new" note and the avatar nudge open at an unknown time after sign-in.
  // Their backdrops block every tap, so each handler closes its overlay.
  // The handlers dispatch the click event and use `noWaitAfter: true`,
  // so the run never waits for an overlay to disappear.
  await page.addLocatorHandler(page.locator("[data-testid='whats-new-backdrop']"), async () => {
    await page.locator("[data-testid='whats-new-dismiss']").dispatchEvent('click').catch(() => {});
  }, { noWaitAfter: true });
  await page.addLocatorHandler(page.locator("[data-testid='avatar-nudge-backdrop']"), async () => {
    await page.locator("[data-testid='avatar-nudge-later'], [data-testid='avatar-nudge-close']").first().dispatchEvent('click').catch(() => {});
  }, { noWaitAfter: true });
  await page.goto('/');
  await page.waitForSelector("[data-testid='password-login']", { timeout: 20000 });
  await page.locator('button.chalk-auth-link', { hasText: 'create an account' }).click();
  await page.waitForSelector("[data-testid='signup-wizard']", { timeout: 10000 });
  await page.locator("[data-testid='signup-username']").fill(username);
  await page.locator("[data-testid='signup-step-account'] input[type='email']").fill(`${username}@e2e.invalid`);
  await page.locator("[data-testid='signup-account-next']").click();
  await page.waitForSelector("[data-testid='signup-step-password']", { timeout: 10000 });
  const pw = page.locator("[data-testid='signup-step-password'] input[type='password']");
  await pw.nth(0).fill(PASSWORD);
  await pw.nth(1).fill(PASSWORD);
  await page.locator("[data-testid='signup-password-next']").click();
  const totpStep = page.locator("[data-testid='signup-step-totp']");
  await totpStep.waitFor({ timeout: 180000 });
  const secret = (await page.locator("[data-testid='signup-secret']").innerText()).trim();
  await totpStep.locator('input').fill(totpNow(secret));
  await page.locator("[data-testid='signup-finish']").click();
  await page.waitForSelector("[data-testid='recovery-screen']", { timeout: 30000 });
  await page.locator("[data-testid='recovery-ack']").check();
  const cont = page.locator("[data-testid='recovery-continue']");
  await cont.waitFor({ state: 'visible' });
  await page.waitForFunction(() => !document.querySelector("[data-testid='recovery-continue']").disabled, null, { timeout: 20000 });
  await cont.click();
  await page.waitForSelector("[data-testid='identity-setup-generate']", { timeout: 30000 });
  const words = await page.locator("[data-testid='identity-phrase-words'] .chalk-recovery-word-text").allInnerTexts();
  await page.locator("[data-testid='identity-ack']").check();
  const inputs = page.locator("[data-testid='identity-challenge'] input[data-testid^='identity-challenge-']");
  const n = await inputs.count();
  for (let i = 0; i < n; i++) {
    const el = inputs.nth(i);
    const idx = Number((await el.getAttribute('data-testid')).replace('identity-challenge-', ''));
    await el.fill(words[idx].trim());
  }
  await page.locator("[data-testid='identity-generate-confirm']").click();
  await page.waitForSelector("[data-state='open']", { timeout: 40000 });
  const whatsNew = page.locator("[data-testid='whats-new-dismiss']");
  if (await whatsNew.waitFor({ state: 'visible', timeout: 4000 }).then(() => true).catch(() => false)) await whatsNew.click();
  await page.waitForTimeout(1000);
  say(`  registered ${username}`);
}
const dismissNudge = async (page, wait = 2500) => {
  const later = page.locator("[data-testid='avatar-nudge-later']");
  if (await later.waitFor({ timeout: wait }).then(() => true).catch(() => false)) { await later.click(); await page.waitForTimeout(300); }
};
// The nudge can come back at any time; a quick look before every pointer action.
const clearNudge = async () => {};
const dismissWhatsNew = async (page, wait = 4000) => {
  const w = page.locator("[data-testid='whats-new-dismiss']");
  if (await w.waitFor({ timeout: wait }).then(() => true).catch(() => false)) { await w.click(); await page.waitForTimeout(300); }
};

// ---- sending ----------------------------------------------------------
async function sendText(page, body) {
  await clearNudge(page);
  await page.locator("[data-testid='composer-input']").fill(body);
  await page.locator("[data-testid='composer-send']").click();
  await page.waitForTimeout(180);
}
async function sendImages(page, files, caption) {
  await clearNudge(page);
  await page.locator("[data-testid='composer-file-input']").setInputFiles(files);
  await page.waitForSelector("[data-testid='composer-chip']", { timeout: 15000 });
  if (caption) await page.locator("[data-testid='composer-input']").fill(caption);
  await page.waitForFunction(() => !document.querySelector("[data-testid='composer-chip-progress']"), null, { timeout: 40000 }).catch(() => {});
  await page.waitForTimeout(400);
  await page.locator("[data-testid='composer-send']").click();
  await page.waitForFunction(() => !document.querySelector("[data-testid='composer-chip']"), null, { timeout: 40000 }).catch(() => {});
  await page.waitForTimeout(600);
}


const NAME_A='fola'+RUN,NAME_B='folb'+RUN;let bad=0;const check=(ok,what)=>{if(!ok)bad++;say(ok?'PASS':'FAIL',what);};
const br=await chromium.launch({args:['--no-sandbox']});
const cB=await br.newContext({baseURL:BASE,viewport:{width:1300,height:900}});const B=await cB.newPage();
const cA=await br.newContext({...devices['iPhone 14'],baseURL:BASE});const A=await cA.newPage();
await register(A,NAME_A);await register(B,NAME_B);await A.waitForTimeout(9000);await B.waitForTimeout(1000);
await B.locator("[data-testid='sidebar-add-friend']").click();await B.locator("[data-testid='friends-directory-row']",{hasText:'@'+NAME_A}).locator("[data-testid='friends-directory-add']").click();await B.waitForTimeout(800);await B.locator("[data-testid='friends-panel-close']").click();
await openMore(A); await A.locator("[data-testid='zucker-add-friend']:visible").click();await A.locator("[data-testid='friends-tab-pending']").click();await A.locator("[data-testid='friends-action-accept']").first().click();await A.waitForTimeout(800);await A.locator("[data-testid='friends-panel-close']").click();
await B.locator("[data-testid='sidebar-new']").click();await B.locator("[data-testid='create-modal-name']").fill('two');await B.locator("[data-testid='friend-picker-item']").first().click();await B.locator("[data-testid='create-modal-submit']").click();await B.waitForTimeout(2500);
await B.locator("[data-testid='sidebar-list']").getByText('two',{exact:true}).first().click();await B.waitForSelector("[data-testid='composer-input']");
for(let i=1;i<=40;i++)await sendText(B,'old '+i);
await A.locator("[data-testid='zucker-row']:visible",{hasText:'two'}).first().click();await A.waitForTimeout(2500);
const gap=()=>A.evaluate(()=>{const s=document.querySelector('.chalk-main');return Math.round(s.scrollHeight-s.scrollTop-s.clientHeight)});
await A.evaluate(()=>{window.__w=[];const el=()=>document.querySelector('.chalk-main');const P=Element.prototype;const st=P.scrollTo;P.scrollTo=function(...a){if(this===el())__w.push([Math.round(performance.now()),'to',a[0]?.behavior,Math.round(this.scrollTop),this.scrollHeight]);return st.apply(this,a)};const d=Object.getOwnPropertyDescriptor(P,'scrollTop');Object.defineProperty(P,'scrollTop',{configurable:true,get:d.get,set(v){if(this===el())__w.push([Math.round(performance.now()),'set',Math.round(v-d.get.call(this)),Math.round(d.get.call(this)),this.scrollHeight]);return d.set.call(this,v)}})});

const tap=async()=>{await A.touchscreen.tap(200,330);await A.waitForTimeout(400);await A.keyboard.press('Escape');};
const bottom=async()=>{await A.evaluate(()=>{const s=document.querySelector('.chalk-main');s.scrollTop=s.scrollHeight});await A.waitForTimeout(400);};
const place=()=>A.evaluate(()=>{const p=JSON.parse(localStorage.getItem('chalk.place.v1')??'null');return p&&[p.atBottom,p.seq]});
// grow a row that is on screen or above it; nudge makes one scroll event of 1px in the same frame, as a bounce or a glide does
const grow=(px,nudge,which)=>A.evaluate(([px,nudge,which])=>new Promise(r=>setTimeout(()=>{const s=document.querySelector('.chalk-main');const rows=document.querySelectorAll('[data-testid=messages] [data-message-id]');const e=rows[which==='above'?2:rows.length-3];e.style.paddingBottom=px+'px';if(nudge)s.scrollTop-=1;setTimeout(()=>{r()},400)},50)),[px,nudge,which]);
const clear=()=>A.evaluate(()=>{for(const e of document.querySelectorAll('[data-testid=messages] [data-message-id]'))e.style.paddingBottom=''});
await tap();
const sc=(f)=>A.evaluate(f);
const reset=async()=>{await clear();await A.waitForTimeout(300);await bottom();await tap();await bottom();};
for(const which of ['near','above'])for(const px of [60,350])for(const nudge of [false,true])for(let r=0;r<2;r++){await reset();await grow(px,nudge,which);await A.waitForTimeout(1200);const g=await gap(),pl=await place();await sendText(B,'after');await A.waitForTimeout(1500);const g2=await gap();
 check(g<=1&&pl?.[0]===true&&g2<=1,`growth ${px} ${which} ${nudge?'with':'without'} a scroll event: gap ${g}, place ${JSON.stringify(pl)}, after a message ${g2}`);}
// several pictures in a row, each with a scroll event
await reset();for(let i=0;i<6;i++){await A.evaluate(([i])=>new Promise(r=>setTimeout(()=>{const s=document.querySelector('.chalk-main');const rows=document.querySelectorAll('[data-testid=messages] [data-message-id]');rows[rows.length-3-i].style.paddingBottom='350px';s.scrollTop-=1;setTimeout(r,60)},20)),[i]);}
await A.waitForTimeout(1500);{const g=await gap();check(g<=1,'six growths in a row: gap '+g);}
for(const nudge of [false,true]){await clear();await A.evaluate(()=>document.querySelector('[data-testid=zucker-back]').click());await A.waitForTimeout(700);await A.evaluate(()=>[...document.querySelectorAll('[data-testid=zucker-row]')].find(e=>e.innerText.includes('two')).click());await A.waitForTimeout(1500);await grow(350,nudge,'near');await A.waitForTimeout(900);const g=await gap();check(g<=1,`untouched, growth 350 ${nudge?'with':'without'} a scroll event: gap ${g}`);}
// a real finger: drag up 300px. The reader left the bottom, so growth and messages must not bring them back.
const cdp=await cA.newCDPSession(A);const drag=async(dy,hold=0,inside)=>{await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:200,y:300}]});for(let i=1;i<=10;i++){await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:200,y:300+dy*i/10}]});await A.waitForTimeout(16);}if(inside)await inside();await A.waitForTimeout(hold);await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});};
await reset();await drag(250);await A.waitForTimeout(1500);{const g=await gap();check(g>100,'a drag up leaves the bottom: gap '+g);await sendText(B,'while away');await A.waitForTimeout(1500);const g2=await gap();check(g2>=g,'a message does not bring the reader back: gap '+g2);}
// slow moves up, with a finger and with a wheel, that stop a little above the end
for(const step of [4,15]){await reset();await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:200,y:300}]});for(let y=0;y<=135;y+=step){await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:200,y:300+y}]});await A.waitForTimeout(30);}await A.waitForTimeout(400);const g0=await gap();await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});await A.waitForTimeout(1500);const g=await gap();check(g0>85&&Math.abs(g-g0)<=2,`slow drag up in steps of ${step}px stays: gap ${g0} then ${g}`);}
// growth under a reader who stopped a little above the end, inside the threshold
await reset();await drag(40);await A.waitForTimeout(800);{const g0=await gap();await grow(350,true,'near');await A.waitForTimeout(1200);const g=await gap();check(g<=1,`growth under a reader ${g0}px above the end goes to the end: gap ${g}`);}
// a finger that rests on the screen while a row grows: the view goes to the end after it lifts.
await reset();{let held=0;await drag(10,900,async()=>{await grow(350,false,'near');held=await gap();});await A.waitForTimeout(1500);const g=await gap();check(held>1,'no write while a finger is down: gap '+held);check(g<=1,'the end comes after the finger lifts: gap '+g);}
// a message that arrives while a finger is down
await reset();{await drag(10,300,async()=>{await sendText(B,'under a finger');await A.waitForTimeout(700);});await A.waitForTimeout(1500);const g=await gap();check(g<=1,'a message under a finger: gap '+g);}
// desktop: wheel
const cD=await br.newContext({baseURL:BASE,viewport:{width:1300,height:900}});await B.waitForTimeout(500);
const dgap=()=>B.evaluate(()=>{const s=document.querySelector('.chalk-main');return Math.round(s.scrollHeight-s.scrollTop-s.clientHeight)});
await B.mouse.move(700,450);await B.mouse.wheel(0,4000);await B.waitForTimeout(600);await B.mouse.wheel(0,-600);await B.waitForTimeout(900);{const g=await dgap();check(g>300,'desktop wheel up leaves the bottom: gap '+g);}
await B.mouse.wheel(0,4000);await B.waitForTimeout(700);await B.mouse.wheel(0,-40);await B.waitForTimeout(1200);{const g=await dgap();check(g>=30&&g<=50,'desktop wheel up 40px is not taken back: gap '+g);}
await B.mouse.wheel(0,4000);await B.waitForTimeout(700);for(let i=0;i<12;i++){await B.mouse.wheel(0,-10);await B.waitForTimeout(60);}await B.waitForTimeout(1200);{const g=await dgap();check(g>=110&&g<=130,'desktop slow wheel up 120px stays: gap '+g);}
await B.mouse.wheel(0,4000);await B.waitForTimeout(700);await sendText(B,'desk\nline\nline');await B.waitForTimeout(1500);{const g=await dgap();check(g<=1,'desktop follow of a message: gap '+g);}
await cD.close();
say(bad?`FAILED ${bad}`:'ALL PASS');await br.close();process.exit(bad?1:0);
