// End-to-end test: loads the extension into headless Firefox, serves fake Instagram pages
// and API answers from a local HTTPS server, hovers media, clicks the button and checks
// which files land in the downloads folder. Nothing is sent to the real Instagram.
//
//   npm test            (needs Firefox and openssl)

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import https from 'node:https';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { launch, sleep } from './firefox.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const CDN = 'https://scontent.cdninstagram.com/v/t51';
const CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
const idOf = (code) => [...code].reduce((id, c) => id * 64n + BigInt(CHARS.indexOf(c)), 0n).toString();
const LONG_CODE = 'Dh0aBcDeFgHiJkLmNoPqRsTuVwXyZ0123456';

// ---------- fake Instagram data ----------

const image = (name, pk) => ({
  pk,
  image_versions2: {
    candidates: [
      { url: `${CDN}/${name}_n.jpg?stp=s320`, width: 320, height: 320 },
      { url: `${CDN}/${name}_n.jpg?stp=s1080`, width: 1080, height: 1080 },
      { url: `${CDN}/${name}_n.jpg?stp=s640`, width: 640, height: 640 },
    ],
  },
});
const video = (name, pk) => ({
  ...image(`${name}-cover`, pk),
  video_versions: [
    { url: `${CDN}/${name}-low.mp4?x=1`, width: 480, height: 480 },
    { url: `${CDN}/${name}.mp4?x=1`, width: 1080, height: 1080 },
  ],
});
const user = { username: 'natgeo' };
const posts = {
  [idOf('FEED1')]: { ...image('feed1', '101'), code: 'FEED1', user, taken_at: 1765530000 },
  [idOf('CAR1')]: {
    pk: '200', code: 'CAR1', user, taken_at: 1765530000,
    carousel_media: [image('car1a', '201'), video('car1b', '202'), image('car1c', '203')],
  },
  [idOf('REEL1')]: { ...video('reel1', '301'), code: 'REEL1', user, taken_at: 1765530000 },
  999: { ...image('private1', '999'), code: LONG_CODE, user, taken_at: 1765530000 },
  [idOf('FEEDV')]: { ...video('feedv', '401'), code: 'FEEDV', user, taken_at: 1765530000 },
  5002: { ...video('story2', '5002'), user, taken_at: 1765500100 }, // a story, looked up by its id
  5001: { ...video('story1', '5001'), user, taken_at: 1765500000 }, // the story opened beside its previews
  8001: { ...video('advideo', '8001'), user: { username: 'brand' }, taken_at: 1765540000 }, // a video ad
};
const reels = {
  'highlight:777': {
    user,
    items: [video('hl1', '7001'), video('hl2', '7002'), image('hl3', '7003')].map((i, n) => ({ ...i, taken_at: 1765000000 + n * 100 })),
  },
};

// ---------- fake Instagram pages ----------

// The data Instagram embeds in a page it renders first (stories opened directly, profiles).
const embedded = (data) => `<script type="application/json">${JSON.stringify({ require: [['Page', { data }]], padding: 'x'.repeat(200) })}</script>`;
const storyReel = { id: '42', user, items: [{ ...image('story1', '5001'), taken_at: 1765500000 }, { ...video('story2', '5002'), taken_at: 1765500100 }] };

const box = 'display:block;width:400px;height:400px';
// Plays a canvas stream in every video on the page, like a real playing video.
const playing = `<script>
  const canvas = document.createElement('canvas'); canvas.width = canvas.height = 16;
  setInterval(() => canvas.getContext('2d').fillRect(0, 0, 16, 16), 100);
  for (const v of document.querySelectorAll('video')) { v.muted = true; v.srcObject = canvas.captureStream(); v.play(); }
</script>`;
const cover = '<div style="position:absolute;inset:0"></div>'; // Instagram's transparent layer
const page = (body) =>
  `<!DOCTYPE html><html><head><meta charset="utf-8"></head><body style="margin:0">${body}<script>window.c={"X-IG-App-ID":"1217981644879628"}</script></body></html>`;
const pages = {
  '/': page(`
    <article id="single"><header><a href="/natgeo/"><img src="${CDN}/avatar_s.jpg" width="32" height="32"></a></header>
      <div style="position:relative"><img src="${CDN}/feed1_n.jpg?stp=s640" style="${box}">${cover}</div>
      <a href="/p/FEED1/"><time datetime="2025-12-12T09:00:00.000Z">1h</time></a></article>
    <article id="carousel"><a href="/natgeo/">natgeo</a>
      <ul style="position:relative;width:800px;height:400px;margin:0;padding:0;list-style:none">
        <li style="position:absolute;transform:translateX(0px);width:400px"><img src="${CDN}/car1a_n.jpg?stp=s640" style="${box}"></li>
        <li style="position:absolute;transform:translateX(400px);width:400px"><video src="blob:https://www.instagram.com/1" style="${box}"></video></li>
      </ul>
      <a href="/p/CAR1/liked_by/">likes</a></article>`),
  '/natgeo/': page(`${embedded({ user: { pk: '42', username: 'natgeo', hd_profile_pic_url_info: { url: `${CDN}/avatar_hd.jpg` } } })}<main><header><img src="${CDN}/avatar_m.jpg" style="width:150px;height:150px"><h2>natgeo</h2></header>
    <div><a href="/natgeo/p/CAR1/"><img src="${CDN}/car1a_n.jpg?stp=s320" style="width:300px;height:300px;display:block"></a></div></main>`),
  '/plainuser/': page(`<main><header><img src="${CDN}/av150_n.jpg" srcset="${CDN}/av150_n.jpg 150w, ${CDN}/av320_n.jpg 320w" style="width:150px;height:150px"></header></main>`),
  '/reel/REEL1/': page(`<main><div id="player" style="position:relative;width:400px;margin-left:100px"><video src="blob:https://www.instagram.com/2" style="${box}"></video>
    <div id="cover" role="button" style="position:absolute;inset:0"><div style="position:absolute;left:0;right:0;bottom:0">
      <div id="name" style="height:36px"><a href="/natgeo/">natgeo</a> · Follow</div>
      <div id="caption" style="height:24px">Some caption … more</div></div>
      <div id="sound" role="slider" aria-label="Adjust volume" style="position:absolute;right:12px;bottom:12px;width:28px;height:28px"><div role="button" style="width:28px;height:28px"></div></div></div></div></main>
    <script>
      // Like Instagram: its own sound setting, a volume button that switches it, and the setting
      // put back on the video whenever it starts again.
      window.igMuted = true;
      const reel = document.querySelector('#player video');
      reel.muted = true;
      document.querySelector('#sound [role="button"]').addEventListener('click', () => (reel.muted = window.igMuted = !window.igMuted));
      window.replay = () => (reel.muted = window.igMuted);
    </script>`),
  '/stories/natgeo/5002/': page(`<section><div><header><time datetime="2025-12-12T00:40:00.000Z">8h</time></header>
    <video src="blob:https://www.instagram.com/3" style="width:400px;height:700px;display:block"></video></div></section>`),
  '/stories/natgeo/': page(`${embedded({ xdt_api__v1__feed__reels_media: { reels_media: [storyReel] } })}<section><div><header><time datetime="${new Date(1765500100e3).toISOString()}">8h</time></header>
    <video src="blob:https://www.instagram.com/5" style="width:400px;height:700px;display:block"></video></div></section>`),
  '/stories/highlights/777/7003/': page(`<section><div><img src="${CDN}/other_n.jpg" style="width:400px;height:700px;display:block"></div></section>`),
  '/stories/highlights/777/': page(`<section><div><header><time datetime="${new Date(1765000100e3).toISOString()}">1w</time></header>
    <video src="blob:https://www.instagram.com/4" style="width:400px;height:700px;display:block"></video></div></section>`),
  '/p/GONE1/': page(`<main><img src="${CDN}/gone_n.jpg" style="${box}"></main>`),
  [`/p/${LONG_CODE}/`]: page(`<main><img src="${CDN}/private1_n.jpg" style="${box}"></main><!-- instagram://media?id=999 -->`),
  // Ads link to the advertiser and the shop, never to the post. Instagram's video player keeps
  // the media id in its React props, like on the real site.
  '/ads/': page(`<article id="videoad"><a href="/brand/">brand</a> Sponsored
      <a href="https://shop.example/" style="display:block;position:relative;width:400px"><video style="${box}"></video>${cover}</a></article>
    <article id="photoad"><a href="/brand/">brand</a> Sponsored
      <a href="https://shop.example/"><img src="${CDN}/adphoto-small_n.jpg" srcset="${CDN}/adphoto-small_n.jpg 320w, ${CDN}/adphoto_n.jpg 1080w, ${CDN}/adphoto-mid_n.jpg 640w" style="${box}"></a></article>
    ${playing}
    <script>
      const fiber = { memoizedProps: { className: 'x' }, return: { memoizedProps: { coreVideoPlayerMetaData: { videoFBID: '8001' } }, return: null } };
      document.querySelector('#videoad video').__reactFiber$test = fiber;
    </script>`),
  '/feed-video/': page(`<article><a href="/natgeo/">natgeo</a><a href="/reel/FEEDV/" style="display:block;position:relative;width:400px">
      <video style="${box}"></video><img src="${CDN}/feedv-cover_n.jpg" style="position:absolute;inset:0;${box};opacity:0">${cover}</a></article>
    <a href="/natgeo/reel/FEEDV/" id="tile" style="display:block;position:relative;width:300px;margin-top:20px"><video style="display:block;width:300px;height:300px"></video>${cover}</a>
    ${playing}`),
  '/stories/natgeo/5001/': page(`<section style="display:flex;align-items:center;justify-content:center;gap:40px;height:880px">
    <div id="previous" role="button" style="position:relative;width:180px"><img src="${CDN}/prev_n.jpg" style="display:block;width:180px;height:315px"></div><div id="story" style="position:relative;width:400px">
      <video style="display:block;width:400px;aspect-ratio:4/7;object-fit:cover"></video>
      <div id="tap" style="position:absolute;inset:0"></div>
      <div id="reply" style="position:absolute;left:0;right:0;bottom:8px;height:44px;display:flex"><textarea placeholder="Reply" style="flex:1"></textarea><button>♥</button></div>
    </div>
    <div id="next" role="button" style="position:relative;width:180px"><video style="display:block;width:180px;height:315px"></video></div></section>${playing}
    <script>window.storyStart = JSON.stringify(document.querySelector('#story video').getBoundingClientRect());</script>`),
  '/direct/inbox/': page(`<main><img src="${CDN}/dm_n.jpg" style="${box}"></main>`),
};

// ---------- local HTTPS server behind a proxy ----------

const work = fs.mkdtempSync(path.join(os.tmpdir(), 'igdl-e2e-'));
execFileSync('openssl', [
  'req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-days', '1', '-subj', '/CN=instagram.com',
  '-addext', 'subjectAltName=DNS:*.instagram.com,DNS:*.cdninstagram.com',
  '-keyout', path.join(work, 'key.pem'), '-out', path.join(work, 'cert.pem'),
], { stdio: 'ignore' });

const appIds = new Set();
const server = https.createServer(
  { key: fs.readFileSync(path.join(work, 'key.pem')), cert: fs.readFileSync(path.join(work, 'cert.pem')) },
  (req, res) => {
    const url = new URL(req.url, `https://${req.headers.host}`);
    const send = (type, body, status = 200) => {
      res.writeHead(status, { 'Content-Type': type, 'Cache-Control': 'no-store' });
      res.end(body);
    };
    const json = (body, status) => send('application/json', JSON.stringify(body), status);
    if (url.hostname.endsWith('cdninstagram.com')) return send('application/octet-stream', url.pathname.split('/').pop());
    if (url.pathname.startsWith('/api/')) appIds.add(req.headers['x-ig-app-id']);

    const info = url.pathname.match(/^\/api\/v1\/media\/(\d+)\/info\/$/);
    if (info) {
      return posts[info[1]]
        ? json({ items: [posts[info[1]]], status: 'ok' })
        : json({ message: 'Media not found or unavailable', status: 'fail' }, 400);
    }
    if (url.pathname === '/api/v1/feed/reels_media/') {
      const id = url.searchParams.get('reel_ids');
      return json({ reels: reels[id] ? { [id]: reels[id] } : {}, status: 'ok' });
    }
    if (pages[url.pathname]) return send('text/html; charset=utf-8', pages[url.pathname]);
    send('text/plain', 'not found', 404);
  },
);
const proxy = http.createServer().on('connect', (req, socket, head) => {
  socket.on('error', () => {});
  if (!/(^|\.)(instagram|cdninstagram)\.com:443$/.test(req.url)) return socket.end('HTTP/1.1 403 Forbidden\r\n\r\n');
  socket.write('HTTP/1.1 200 Connection Established\r\n\r\n');
  if (head.length) socket.unshift(head);
  server.emit('connection', socket);
});
await new Promise((resolve) => proxy.listen(0, '127.0.0.1', resolve));

// ---------- the test run ----------

const downloads = path.join(work, 'downloads');
fs.mkdirSync(downloads);
const ff = await launch({
  'network.proxy.type': 1,
  'network.proxy.ssl': '127.0.0.1',
  'network.proxy.ssl_port': proxy.address().port,
  'network.proxy.http': '127.0.0.1',
  'network.proxy.http_port': proxy.address().port,
  'browser.download.dir': downloads,
  'browser.download.folderList': 2,
  'browser.download.useDownloadDir': true,
});

const saved = () => {
  const dir = path.join(downloads, 'Instagram');
  return fs.existsSync(dir) ? fs.readdirSync(dir).filter((f) => !f.endsWith('.part')) : [];
};

let failures = 0;
async function check(name, url, { hover, button = 0, expect, error }) {
  await ff.send('browsingContext.navigate', { context: ff.context, url: `https://www.instagram.com${url}`, wait: 'complete' });
  const before = new Set(saved());
  const [x, y] = await ff.evaluate(`(() => { const r = document.querySelector(${JSON.stringify(hover)}).getBoundingClientRect(); return [Math.round(r.x + r.width / 2), Math.round(r.y + r.height / 2)]; })()`);
  await ff.send('input.performActions', {
    context: ff.context,
    actions: [{ type: 'pointer', id: 'mouse', actions: [{ type: 'pointerMove', x: x - 5, y }, { type: 'pointerMove', x, y, duration: 100 }] }],
  });
  await sleep(300);
  const target = await ff.evaluate(`(() => {
    const host = [...document.documentElement.children].find((el) => el.shadowRoot?.querySelector('.bar'));
    if (!host || host.style.display === 'none') return null;
    const b = host.shadowRoot.querySelectorAll('button')[${button}];
    if (b.hidden) return null;
    const r = b.getBoundingClientRect();
    return [Math.round(r.x + r.width / 2), Math.round(r.y + r.height / 2)];
  })()`);

  let files = [];
  let message = '';
  if (target) {
    await ff.send('input.performActions', {
      context: ff.context,
      actions: [{ type: 'pointer', id: 'mouse', actions: [{ type: 'pointerMove', x: target[0], y: target[1] }, { type: 'pointerDown', button: 0 }, { type: 'pointerUp', button: 0 }] }],
    });
    for (let i = 0; i < 30; i++) {
      await sleep(200);
      files = saved().filter((f) => !before.has(f));
      message = await ff.evaluate(`[...document.documentElement.children].find((el) => el.shadowRoot?.querySelector('.bar')).shadowRoot.querySelector('.message').textContent`);
      if ((expect && files.length >= expect.length) || message) break;
    }
    await sleep(300);
    files = saved().filter((f) => !before.has(f));
  }

  const contents = files.map((f) => fs.readFileSync(path.join(downloads, 'Instagram', f), 'utf8')).sort();
  const ok = expect === null
    ? !target
    : error
      ? Boolean(target) && files.length === 0 && message.includes(error)
      : Boolean(target) && JSON.stringify(contents) === JSON.stringify([...expect].sort());
  if (!ok) failures++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}`);
  if (!ok || process.env.VERBOSE) console.log(`      button=${Boolean(target)} files=${JSON.stringify(files)} contents=${JSON.stringify(contents)} message=${JSON.stringify(message)}`);
}

async function videoControls() {
  await ff.send('browsingContext.navigate', { context: ff.context, url: 'https://www.instagram.com/reel/REEL1/', wait: 'complete' });
  const move = (x, y) => ff.send('input.performActions', { context: ff.context, actions: [{ type: 'pointer', id: 'mouse', actions: [{ type: 'pointerMove', x, y, duration: 50 }] }] });
  const state = () => ff.evaluate(`(() => {
    const video = document.querySelector('video'), r = video.getBoundingClientRect();
    return {
      controls: video.hasAttribute('controls'),
      clickReachesVideo: document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 3) === video,
      controlBarReachable: document.elementFromPoint(r.x + 20, r.bottom - 10) === video,
      nameClickable: document.elementFromPoint(r.x + 10, r.bottom - 45)?.closest('#name') !== null,
    };
  })()`);
  const [x, y] = await ff.evaluate(`(() => { const r = document.querySelector('video').getBoundingClientRect(); return [Math.round(r.x + r.width / 2), Math.round(r.y + r.height / 3)]; })()`);
  await move(x - 5, y);
  await move(x, y);
  await sleep(300);
  const over = await state();
  await move(20, 20);
  await sleep(300);
  const away = await state();
  const ok = over.controls && over.clickReachesVideo && over.controlBarReachable && over.nameClickable &&
    !away.controls && !away.clickReachesVideo && !away.controlBarReachable && away.nameClickable;
  if (!ok) failures++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  Firefox video controls while hovering, Instagram's layers back afterwards`);
  if (!ok || process.env.VERBOSE) console.log(`      over=${JSON.stringify(over)} away=${JSON.stringify(away)}`);
}

// Instagram's volume button sits where Firefox's bar has its full-screen button: it moves above the
// bar. Sound switched in the bar (which sets the video directly, never through the page) is passed
// on to Instagram's own setting, so it stays when Instagram starts the video again.
async function soundButton() {
  await ff.send('browsingContext.navigate', { context: ff.context, url: 'https://www.instagram.com/reel/REEL1/', wait: 'complete' });
  const [x, y] = await ff.evaluate(`(() => { const r = document.querySelector('video').getBoundingClientRect(); return [Math.round(r.x + r.width / 2), Math.round(r.y + r.height / 3)]; })()`);
  await ff.send('input.performActions', { context: ff.context, actions: [{ type: 'pointer', id: 'mouse', actions: [{ type: 'pointerMove', x: x - 5, y }, { type: 'pointerMove', x, y, duration: 80 }] }] });
  await sleep(300);
  const placed = await ff.evaluate(`(() => {
    const v = document.querySelector('video'), r = v.getBoundingClientRect(), s = document.querySelector('#sound').getBoundingClientRect();
    return {
      aboveBar: s.bottom <= r.bottom - 40,
      clickable: document.querySelector('#sound').contains(document.elementFromPoint(s.x + 14, s.y + 14)),
      fullScreenFree: document.elementFromPoint(r.right - 20, r.bottom - 15) === v,
    };
  })()`);
  const bar = (muted) => ff.evaluate(`Object.getOwnPropertyDescriptor(HTMLMediaElement.prototype, 'muted').set.call(document.querySelector('video'), ${muted})`);
  const state = () => ff.evaluate(`(() => { const v = document.querySelector('video'); return { muted: v.muted, instagram: window.igMuted }; })()`);
  await bar(false);
  await sleep(700);
  const unmuted = await state();
  await ff.evaluate('window.replay()');
  const replayed = await state();
  await bar(true);
  await sleep(700);
  const muted = await state();
  const ok = placed.aboveBar && placed.clickable && placed.fullScreenFree &&
    !unmuted.muted && !unmuted.instagram && !replayed.muted && muted.muted && muted.instagram;
  if (!ok) failures++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  Instagram's volume button above the bar, sound from the bar kept on replay`);
  if (!ok || process.env.VERBOSE) console.log(`      ${JSON.stringify({ placed, unmuted, replayed, muted })}`);
}

// Hovers an element, then runs `expression` in the page; `passes` judges its result.
async function probe(name, url, hover, expression, passes = (result) => result === true) {
  await ff.send('browsingContext.navigate', { context: ff.context, url: `https://www.instagram.com${url}`, wait: 'complete' });
  await sleep(300);
  const [x, y] = await ff.evaluate(`(() => { const r = document.querySelector(${JSON.stringify(hover)}).getBoundingClientRect(); return [Math.round(r.x + r.width / 2), Math.round(r.y + r.height / 3)]; })()`);
  await ff.send('input.performActions', { context: ff.context, actions: [{ type: 'pointer', id: 'mouse', actions: [{ type: 'pointerMove', x: x - 5, y }, { type: 'pointerMove', x, y, duration: 80 }] }] });
  await sleep(300);
  const result = await ff.evaluate(expression);
  const ok = passes(result);
  if (!ok) failures++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}`);
  if (!ok || process.env.VERBOSE) console.log(`      ${JSON.stringify(result)}`);
}

try {
  await ff.send('browsingContext.setViewport', { context: ff.context, viewport: { width: 1200, height: 900 } });
  const { extension } = await ff.send('webExtension.install', { extensionData: { type: 'path', path: path.join(root, 'src') } });
  console.log(`Installed ${extension}`);

  await check('feed photo, under a transparent layer', '/', { hover: '#single img[style]', expect: ['feed1_n.jpg'] });
  await check('feed carousel, photo slide', '/', { hover: '#carousel img', expect: ['car1a_n.jpg'] });
  await check('feed carousel, video slide', '/', { hover: '#carousel video', expect: ['car1b.mp4'] });
  await check('feed carousel, All', '/', { hover: '#carousel img', button: 1, expect: ['car1a_n.jpg', 'car1b.mp4', 'car1c_n.jpg'] });
  await check('profile grid tile downloads the whole post', '/natgeo/', { hover: 'a img', expect: ['car1a_n.jpg', 'car1b.mp4', 'car1c_n.jpg'] });
  await check('profile picture, full size from page data', '/natgeo/', { hover: 'header img', expect: ['avatar_hd.jpg'] });
  await check('profile picture, largest size shown', '/plainuser/', { hover: 'header img', expect: ['av320_n.jpg'] });
  await check('reel page video', '/reel/REEL1/', { hover: 'video', expect: ['reel1.mp4'] });
  await check('story, id from the address', '/stories/natgeo/5002/', { hover: 'video', expect: ['story2.mp4'] });
  await check('story without id, from page data and shown time', '/stories/natgeo/', { hover: 'video', expect: ['story2.mp4'] });
  await check('highlight with id, falls back to the highlight list', '/stories/highlights/777/7003/', { hover: 'img', expect: ['hl3_n.jpg'] });
  await check('highlight, item from the shown time', '/stories/highlights/777/', { hover: 'video', expect: ['hl2.mp4'] });
  await check('private post with a long shortcode', `/p/${LONG_CODE}/`, { hover: 'img', expect: ['private1_n.jpg'] });
  await check('missing post shows the error', '/p/GONE1/', { hover: 'img', error: 'Media not found' });
  await check('no button outside posts', '/direct/inbox/', { hover: 'img', expect: null });
  await check('no button on small images', '/', { hover: 'header img', expect: null });

  await videoControls();
  await soundButton();
  await check('video ad, id from the video player', '/ads/', { hover: '#videoad video', expect: ['advideo.mp4'] });
  await check('picture ad, largest version shown', '/ads/', { hover: '#photoad img', expect: ['adphoto_n.jpg'] });
  await probe('video ad gets Firefox controls', '/ads/', '#videoad video', `document.querySelector('#videoad video').hasAttribute('controls')`);
  await check('feed video under its invisible cover picture', '/feed-video/', { hover: 'article video', expect: ['feedv.mp4'] });
  await probe('feed video inside a link gets Firefox controls', '/feed-video/', 'article video', `(() => {
    const v = document.querySelector('article video'), r = v.getBoundingClientRect();
    return v.hasAttribute('controls') && document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2) === v;
  })()`);
  await probe('grid tile video keeps opening the post', '/feed-video/', '#tile video', `(() => {
    const v = document.querySelector('#tile video'), r = v.getBoundingClientRect();
    return !v.hasAttribute('controls') && document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2) !== v;
  })()`);
  const storyState = `(() => {
    const v = document.querySelector('#story video'), r = v.getBoundingClientRect(), reply = document.querySelector('#reply').getBoundingClientRect();
    return {
      controls: v.hasAttribute('controls'),
      videoUnmoved: JSON.stringify(r) === window.storyStart,
      replyAboveBar: reply.bottom <= r.bottom - 40,
      barReachable: document.elementFromPoint(r.x + r.width / 2, r.bottom - 15) === v,
      replyUsable: document.elementFromPoint(reply.x + 40, reply.y + 20)?.tagName === 'TEXTAREA',
    };
  })()`;
  await check('no button on the previous story preview', '/stories/natgeo/5001/', { hover: '#previous img', expect: null });
  await check('no button on the next story preview', '/stories/natgeo/5001/', { hover: '#next video', expect: null });
  await probe('no video controls on the story previews', '/stories/natgeo/5001/', '#next video', `!document.querySelector('#next video').hasAttribute('controls')`);
  await check('the open story beside its previews', '/stories/natgeo/5001/', { hover: '#story video', expect: ['story1.mp4'] });
  await probe('story: Firefox controls, reply box moved just above them, video unmoved', '/stories/natgeo/5001/', '#story video', storyState,
    (r) => Object.values(r).every(Boolean));
  if (process.env.SHOTS) {
    const { data } = await ff.send('browsingContext.captureScreenshot', { context: ff.context });
    fs.writeFileSync(path.join(process.env.SHOTS, 'story-controls.png'), Buffer.from(data, 'base64'));
  }
  await ff.send('input.performActions', { context: ff.context, actions: [{ type: 'pointer', id: 'mouse', actions: [{ type: 'pointerMove', x: 1150, y: 20, duration: 50 }] }] });
  await sleep(300);
  {
    const r = await ff.evaluate(storyState);
    const ok = !r.controls && r.videoUnmoved && !r.replyAboveBar && r.replyUsable;
    if (!ok) failures++;
    console.log(`${ok ? 'PASS' : 'FAIL'}  story: everything back in place after the mouse leaves`);
    if (!ok || process.env.VERBOSE) console.log(`      ${JSON.stringify(r)}`);
  }

  const names = saved();
  const named = names.some((n) => /^natgeo_\d{4}-\d\d-\d\d_\d\d-\d\d-\d\d_202\.mp4$/.test(n));
  if (!named) failures++;
  console.log(`${named ? 'PASS' : 'FAIL'}  file names follow the default pattern (e.g. ${names.find((n) => n.includes('_202')) || names[0]})`);
  const usedAppId = appIds.size > 0 && [...appIds].every((id) => id === '1217981644879628');
  if (!usedAppId) failures++;
  console.log(`${usedAppId ? 'PASS' : 'FAIL'}  API calls use the app id from the page (${[...appIds]})`);
} catch (error) {
  failures++;
  console.log('ERROR', error);
} finally {
  await ff.close();
  proxy.close();
  server.close();
  fs.rmSync(work, { recursive: true, force: true });
}
console.log(failures ? `\n${failures} failed` : '\nAll passed');
process.exit(failures ? 1 : 0);
