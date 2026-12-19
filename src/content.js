'use strict';

// Shows a download button over the photo or video under the mouse, looks the media up
// through Instagram's own web API and asks the background script to save it.

(() => {
  const MIN_SIZE = 100; // px; skips avatars, icons and other small images
  const DEFAULT_APP_ID = '936619743392459'; // Instagram's public web app id
  const SHORTCODE_CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
  const CACHE_TIME = 5 * 60 * 1000; // media addresses expire, so don't keep answers for long

  // ---------- Instagram API ----------

  let appId;
  const responses = new Map(); // path -> { pending, time }

  function getAppId() {
    if (!appId) {
      for (const script of document.scripts) {
        appId = script.textContent.match(/"X-IG-App-ID":"(\d+)"/)?.[1];
        if (appId) break;
      }
      appId ||= DEFAULT_APP_ID;
    }
    return appId;
  }

  async function request(path) {
    const response = await fetch(location.origin + path, {
      credentials: 'include',
      headers: { 'X-IG-App-ID': getAppId(), 'X-Requested-With': 'XMLHttpRequest' },
    });
    let json = null;
    try {
      json = await response.json();
    } catch {}
    if (json?.require_login) throw new Error('Log in to Instagram to download.');
    if (!response.ok || !json || json.status === 'fail') {
      const endpoint = path.split('?')[0].replace(/^\/api\/v1\//, '');
      throw new Error(json?.message || `Instagram answered with error ${response.status} (${endpoint})`);
    }
    return json;
  }

  function api(path) {
    let entry = responses.get(path);
    if (!entry || Date.now() - entry.time > CACHE_TIME) {
      entry = { pending: request(path), time: Date.now() };
      // Never keep a failure, but don't remove a newer request for the same path either.
      entry.pending.catch(() => responses.get(path) === entry && responses.delete(path));
      responses.set(path, entry);
      if (responses.size > 100) responses.delete(responses.keys().next().value);
    }
    return entry.pending;
  }

  // A shortcode (the part after /p/ or /reel/) is the media id written in base 64.
  // Private posts use longer codes, so those are looked up on the post page instead.
  async function mediaId(code) {
    if (code.length <= 11) {
      let id = 0n;
      for (const char of code) id = id * 64n + BigInt(SHORTCODE_CHARS.indexOf(char));
      return id.toString();
    }
    const html = await fetch(`${location.origin}/p/${code}/`, { credentials: 'include' }).then((r) => r.text());
    const match = html.match(/instagram:\/\/media\?id=(\d+)|"media_id":"(\d+)"/);
    if (!match) throw new Error('Could not find this post');
    return match[1] || match[2];
  }

  async function mediaInfo(id) {
    const item = (await api(`/api/v1/media/${id}/info/`)).items?.[0];
    if (!item) throw new Error('This post is not available');
    return item;
  }

  // ---------- Data embedded in Instagram's pages ----------

  // Instagram puts the data of the first page it renders into JSON script tags.
  function* pageJson(doc) {
    for (const script of doc.scripts) {
      const text = script.textContent.trim();
      if (text[0] !== '{') continue;
      try {
        yield JSON.parse(text);
      } catch {}
    }
  }

  function findObject(value, test, depth = 0) {
    if (!value || typeof value !== 'object' || depth > 100) return null;
    if (!Array.isArray(value) && test(value)) return value;
    for (const child of Object.values(value)) {
      const found = findObject(child, test, depth + 1);
      if (found) return found;
    }
    return null;
  }

  // Search this page's data, then a fresh copy of the page at `path`.
  async function searchPage(test, path) {
    const found = findObject([...pageJson(document)], test);
    if (found) return found;
    const html = await fetch(location.origin + path, { credentials: 'include' }).then((r) => r.text());
    return findObject([...pageJson(new DOMParser().parseFromString(html, 'text/html'))], test);
  }

  // ---------- Finding what the mouse is over ----------

  function codeFromPath(path) {
    const code = path.match(/\/(?:p|reels?|tv)\/([\w-]+)/)?.[1];
    return code && code !== 'audio' ? code : null;
  }

  // The path of a link on instagram.com; links to other sites (ads) give ''.
  const pathOf = (a) => (a?.origin === location.origin ? a.pathname : '');

  // True when a covers at least half of b, across and down.
  function overlaps(a, b) {
    const width = Math.min(a.right, b.right) - Math.max(a.left, b.left);
    const height = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
    return width >= b.width / 2 && height >= b.height / 2;
  }

  // Instagram stacks transparent layers over its media, so look at every element under the point.
  // Media behind a pop-up is skipped unless it belongs to that pop-up (an opened post).
  function mediaAt(x, y) {
    const stack = document.elementsFromPoint(x, y).filter((el) => el !== host);
    const dialog = stack[0]?.closest('[role="dialog"]');
    for (const el of stack) {
      if (el.tagName !== 'IMG' && el.tagName !== 'VIDEO') continue;
      if (dialog && !dialog.contains(el)) break;
      const rect = el.getBoundingClientRect();
      if (rect.width < MIN_SIZE || rect.height < MIN_SIZE) continue;
      // A video's cover picture can lie invisibly on top of the video: take the video.
      const video = el.tagName === 'IMG' && stack.find((v) => v.tagName === 'VIDEO' && overlaps(v.getBoundingClientRect(), rect));
      return [video || el, stack];
    }
    return [null, stack];
  }

  // The story viewer shows the previous and next stories as small previews beside the open one.
  // Only the open story, the largest picture or video on the screen, counts.
  function isOpenStory(el) {
    const height = el.getBoundingClientRect().height;
    return ![...document.querySelectorAll('img, video')].some((other) => {
      const r = other.getBoundingClientRect();
      return r.height > height * 1.2 && r.width > 0 && r.bottom > 0 && r.top < innerHeight && r.right > 0 && r.left < innerWidth;
    });
  }

  // Instagram's video player keeps the media id in its React props. Firefox lets the extension
  // read the page's own objects through wrappedJSObject.
  function videoId(video) {
    try {
      const page = video.wrappedJSObject;
      const key = Object.keys(page).find((k) => k.startsWith('__reactFiber'));
      for (let fiber = key && page[key], depth = 0; fiber && depth < 30; depth++, fiber = fiber.return) {
        const id = String(fiber.memoizedProps?.coreVideoPlayerMetaData?.videoFBID ?? '');
        if (/^\d+$/.test(id)) return id;
      }
    } catch {
      // the page's objects changed shape: no id
    }
    return null;
  }

  // The largest version of a picture the page offers.
  function shownImage(img) {
    const [src] = (img.srcset || '')
      .split(',')
      .map((part) => part.trim().split(/\s+/))
      .reduce((a, b) => ((parseFloat(b[1]) || 0) > (parseFloat(a[1]) || 0) ? b : a), ['', 0]);
    return src || img.currentSrc || img.src;
  }

  // What a media element belongs to, or null when there is nothing to download.
  function contextOf(el) {
    const path = location.pathname;
    if (path.startsWith('/stories/')) return { kind: 'story' };

    // Inside a link to its post: a grid or Explore tile (the whole post), or a feed reel.
    const linked = codeFromPath(pathOf(el.closest('a[href]')));
    if (linked) return { kind: 'post', code: linked, whole: !el.closest('article, [role="dialog"]') };

    const article = !el.closest('[role="dialog"]') && el.closest('article');
    if (article) {
      const paths = [...article.querySelectorAll('a[href]')].map(pathOf);
      const code = paths.map(codeFromPath).find(Boolean);
      if (code) return { kind: 'post', code };
      // Ads link to the advertiser, not to the post. Their videos still carry the media id;
      // picture ads use the largest version shown on the page.
      const id = el.tagName === 'VIDEO' && videoId(el);
      if (id) return { kind: 'media', id };
      const username = paths.find((p) => /^\/[\w.]+\/?$/.test(p))?.split('/')[1];
      if (el.tagName === 'IMG') return { kind: 'shown', username };
    }

    const code = codeFromPath(path);
    if (code) return { kind: 'post', code, fromUrl: true };

    if (el.tagName === 'IMG' && el.closest('main header') && /^\/[\w.]+\/?$/.test(path)) {
      return { kind: 'avatar', username: path.split('/')[1] };
    }
    return null;
  }

  const fileKey = (url) => url.split(/[?#]/)[0].split('/').pop();

  const urlsOf = (item) =>
    [...(item.image_versions2?.candidates || []), ...(item.video_versions || [])].map((v) => v.url);

  // Match the element to an item by the file name of its picture (the same in every size).
  function matchBySource(items, el) {
    const keys = [el.currentSrc, el.src, el.poster].filter((u) => u && !u.startsWith('blob:')).map(fileKey);
    return keys.length ? items.findIndex((item) => urlsOf(item).some((u) => keys.includes(fileKey(u)))) : -1;
  }

  function slideIndex(items, el, context) {
    let index = matchBySource(items, el);
    if (index < 0 && context.fromUrl) {
      index = Number(new URLSearchParams(location.search).get('img_index')) - 1;
    }
    if (index < 0) {
      // Carousel slides are positioned with translateX(slide number × slide width).
      const li = el.closest('li');
      const x = parseFloat(li?.style.transform.match(/translateX\((-?[\d.]+)px\)/)?.[1]);
      if (li?.offsetWidth && !Number.isNaN(x)) index = Math.round(x / li.offsetWidth);
    }
    if (index < 0 && el.tagName === 'VIDEO') {
      const videos = items.flatMap((item, i) => (item.video_versions ? [i] : []));
      if (videos.length === 1) index = videos[0];
    }
    if (!(Number.isInteger(index) && index >= 0 && index < items.length)) {
      throw new Error('Could not tell which slide this is. Use "All" instead.');
    }
    return index;
  }

  // The time shown next to the element (unix seconds), or NaN.
  function nearestTime(el) {
    for (let node = el.parentElement; node && node !== document.body; node = node.parentElement) {
      const time = node.querySelector('time[datetime]');
      if (time) return Date.parse(time.getAttribute('datetime')) / 1000;
    }
    return NaN;
  }

  // Story addresses: /stories/<username>/<story id>/ and /stories/highlights/<highlight id>/<story id>/
  // (the story id is not always there).
  async function storyItem(el) {
    const path = location.pathname; // read before waiting: the story may move on meanwhile
    const [, owner, part2, part3] = path.split('/').filter(Boolean);
    const highlight = owner === 'highlights';
    const reelId = highlight ? `highlight:${part2}` : null;
    const itemId = highlight ? part3 : part2;
    const time = nearestTime(el);
    const failures = [];
    const attempt = (promise) => promise.catch((error) => (failures.push(error), null));

    // 1. The story's id from the address, looked up like a post.
    const direct = itemId && (await attempt(mediaInfo(itemId)));
    if (direct) return direct;

    // 2. The whole set of stories: highlights through the API, stories from the page's own data.
    let reel = highlight
      ? (await attempt(api(`/api/v1/feed/reels_media/?reel_ids=${encodeURIComponent(reelId)}`)))?.reels?.[reelId]
      : null;
    reel ||= await attempt(
      searchPage(
        (o) => Array.isArray(o.items) && o.items.length > 0 && (highlight ? o.id === reelId : o.user?.username === owner),
        path,
      ),
    );
    const items = reel?.items || [];

    const index = matchBySource(items, el);
    const item =
      (itemId && items.find((it) => String(it.pk) === itemId || String(it.id).startsWith(`${itemId}_`))) ||
      items.find((it) => Math.abs(it.taken_at - time) <= 1) ||
      items[index] ||
      (items.length === 1 ? items[0] : null);
    if (!item) throw failures[0] || new Error('Could not find this story. It may have expired.');
    return { ...item, user: item.user || reel.user };
  }

  // The profile picture in the best size the page knows of.
  async function avatar(el, username) {
    const user = await searchPage(
      (o) => o.username === username && Boolean(o.hd_profile_pic_url_info || o.profile_pic_url_hd),
      `/${username}/`,
    ).catch(() => null);
    const url = user?.hd_profile_pic_url_info?.url || user?.profile_pic_url_hd || shownImage(el);
    return { url, username, takenAt: Date.now() / 1000, code: 'profile', id: String(user?.pk || user?.id || username) };
  }

  // ---------- Building the list of files ----------

  const largest = (list) =>
    list?.length
      ? list.reduce((a, b) => ((b.width || 0) * (b.height || 0) > (a.width || 0) * (a.height || 0) ? b : a))
      : null;

  function describe(item, parent = item, index) {
    const best = largest(item.video_versions) || largest(item.image_versions2?.candidates);
    if (!best?.url) throw new Error('No downloadable media found');
    return {
      url: best.url,
      video: Boolean(item.video_versions?.length),
      username: item.user?.username || parent.user?.username || parent.owner?.username || 'instagram',
      takenAt: item.taken_at || parent.taken_at,
      code: parent.code || '',
      id: String(item.pk || item.id || '').split('_')[0],
      index,
    };
  }

  async function filesFor(el, context, all) {
    if (context.kind === 'story') return [describe(await storyItem(el))];
    if (context.kind === 'avatar') return [await avatar(el, context.username)];
    if (context.kind === 'shown') {
      const url = shownImage(el);
      const id = fileKey(url).replace(/\.\w+$/, '');
      return [{ url, username: context.username || 'instagram', takenAt: nearestTime(el) || Date.now() / 1000, code: '', id }];
    }
    const post = await mediaInfo(context.kind === 'media' ? context.id : await mediaId(context.code));
    const items = post.carousel_media;
    if (!items?.length) return [describe(post)];
    if (context.kind === 'media') {
      // A video ad's id can be the id of one slide.
      let i = items.findIndex((s) => String(s.pk) === context.id);
      if (i < 0) i = Math.max(0, items.findIndex((s) => s.video_versions));
      return [describe(items[i], post, i + 1)];
    }
    if (all || context.whole) return items.map((item, i) => describe(item, post, i + 1));
    const i = slideIndex(items, el, context);
    return [describe(items[i], post, i + 1)];
  }

  // ---------- Firefox's own video controls ----------

  // Instagram covers its videos with layers that catch every click. While the mouse is over a
  // video, clicks pass through the layers that cover it, so Firefox's controls (play, pause, seek,
  // volume, full screen) work. Smaller parts of those layers, such as captions, names and
  // buttons, stay clickable; small buttons in the way of the bar, like Instagram's own volume
  // button, move up just above it.
  const BAR_HEIGHT = 40; // px; Firefox's control bar
  const ROW_HEIGHT = 90; // px; the tallest row that is moved above the bar
  const BUTTON_SIZE = 48; // px; the largest button that is moved above the bar
  const FIELDS = 'input, textarea, [contenteditable="true"]';
  const BUTTONS = 'button, [role="button"], [role="slider"]';
  let videoControls = true;
  let controlled = null; // { video, hadControls, onVolume, changed: [[element, property, our value, old value, old priority]] }

  browser.storage.local.get({ videoControls: true }).then((s) => (videoControls = s.videoControls));
  browser.storage.onChanged.addListener((changes) => {
    if (!changes.videoControls) return;
    videoControls = changes.videoControls.newValue;
    if (!videoControls) releaseVideo();
  });

  function controlVideo(video, stack) {
    if (video && controlled?.video === video) return;
    releaseVideo();
    if (!videoControls || video?.tagName !== 'VIDEO') return;
    // Grid and Explore tiles are links to the post: clicking them must keep opening it.
    if (video.closest('a[href]') && !video.closest('article, [role="dialog"]')) return;
    const rect = video.getBoundingClientRect();
    const barTop = rect.bottom - BAR_HEIGHT;
    const changed = [];
    const set = (el, property, value) => {
      const old = [el.style.getPropertyValue(property), el.style.getPropertyPriority(property)];
      el.style.setProperty(property, value, 'important');
      changed.push([el, property, el.style.getPropertyValue(property), ...old]);
    };
    // Big parts are layers too: go inside. Parts beside or above the bar stay clickable, small
    // buttons in its way move up, parts across its top edge are split further, and other parts in
    // the bar are hidden (text fields excepted).
    const buttons = [];
    const keepParts = (layer) => {
      for (const child of layer.children) {
        const r = child.getBoundingClientRect();
        const beside = r.right <= rect.left || r.left >= rect.right || r.top >= rect.bottom;
        if (overlaps(r, rect)) keepParts(child);
        else if (beside || r.bottom <= barTop) set(child, 'pointer-events', 'auto');
        else if (isButton(child, r)) {
          set(child, 'pointer-events', 'auto');
          buttons.push(child);
        } else if (r.top < barTop && child.children.length) keepParts(child);
        else if ((r.top + r.bottom) / 2 <= barTop || child.matches(FIELDS) || child.querySelector(FIELDS)) {
          set(child, 'pointer-events', 'auto');
        } else {
          set(child, 'pointer-events', 'none');
          set(child, 'opacity', '0');
        }
      }
    };
    for (const el of stack) {
      if (el === video) break;
      if (el.contains(video) || !overlaps(el.getBoundingClientRect(), rect)) continue;
      set(el, 'pointer-events', 'none');
      keepParts(el);
    }
    // Rows still on top of the bar, like the reply box on stories, and the small buttons found
    // above move up just above it (a button inside a row moves with it). `translate` moves them
    // without changing any layout.
    const rows = rowsOverBar(video, rect);
    for (const part of [...rows, ...buttons.filter((b) => !rows.some((row) => row.contains(b)))]) {
      const lift = Math.ceil(part.getBoundingClientRect().bottom - (barTop - 4));
      if (lift > 0) set(part, 'translate', `0 -${lift}px`);
    }
    controlled = { video, changed, hadControls: video.controls, ...watchSound(video) };
    video.controls = true;
  }

  const isButton = (el, r) => r.width <= BUTTON_SIZE && r.height <= BUTTON_SIZE && (el.matches(BUTTONS) || el.querySelector(BUTTONS));

  // Firefox's bar changes the sound of the video only. Instagram keeps its own sound setting and
  // puts it back whenever the video starts again. Instagram's page sets `muted` on the video, the
  // bar does not, and the bar's clicks never reach the page: so note every value the page sets,
  // and a change to another value came from the bar. Then press Instagram's volume button too.
  function watchSound(video) {
    let fromPage = video.muted;
    Object.defineProperty(video.wrappedJSObject, 'muted', {
      configurable: true,
      get: exportFunction(() => video.muted, window),
      set: exportFunction((value) => {
        fromPage = Boolean(value);
        video.muted = value;
      }, window),
    });
    const onVolume = () => {
      if (video.muted !== fromPage) syncSound(video);
    };
    video.addEventListener('volumechange', onVolume);
    return { onVolume };
  }

  // Instagram sets the video to its new setting after a press. If that is not the one chosen in
  // the bar, Instagram already had that one, and a second press puts it back.
  function syncSound(video) {
    const button = soundButton(video);
    if (!button) return;
    const muted = video.muted;
    button.click();
    setTimeout(() => {
      if (video.muted !== muted) button.click();
    }, 300);
  }

  // Instagram's volume button on a video: a small element marked as a slider.
  function soundButton(video) {
    const rect = video.getBoundingClientRect();
    for (let el = video.parentElement, i = 0; el && i < 10; el = el.parentElement, i++) {
      for (const slider of el.querySelectorAll('[role="slider"]')) {
        const r = slider.getBoundingClientRect();
        if (r.width && r.width <= BUTTON_SIZE && r.height <= BUTTON_SIZE && overlaps(rect, r)) {
          return slider.querySelector('[role="button"]') || slider;
        }
      }
    }
    return null;
  }

  // What sits on top of the bottom edge of the video, each widened to its row (at most ROW_HEIGHT).
  function rowsOverBar(video, rect) {
    const rows = [];
    for (const share of [0.15, 0.5, 0.85]) {
      let row = document.elementFromPoint(rect.left + rect.width * share, rect.bottom - BAR_HEIGHT / 2);
      if (!row || row === video || row === host || row.contains(video)) continue;
      while (row.parentElement && !row.parentElement.contains(video) && row.parentElement.getBoundingClientRect().height <= ROW_HEIGHT) {
        row = row.parentElement;
      }
      if (row.getBoundingClientRect().height <= ROW_HEIGHT) rows.push(row);
    }
    return rows.filter((row, i) => !rows.some((other, j) => (other === row ? j < i : other.contains(row))));
  }

  // Undo in reverse order (an element can be changed twice), skipping what the page changed since.
  function releaseVideo() {
    if (!controlled) return;
    for (const [el, property, ours, value, priority] of controlled.changed.reverse()) {
      if (el.style.getPropertyValue(property) !== ours) continue;
      if (value) el.style.setProperty(property, value, priority);
      else el.style.removeProperty(property);
    }
    controlled.video.controls = controlled.hadControls;
    controlled.video.removeEventListener('volumechange', controlled.onVolume);
    delete controlled.video.wrappedJSObject.muted;
    controlled = null;
  }

  // ---------- The button ----------

  const host = document.createElement('div');
  host.style.cssText = 'position:fixed;top:0;left:0;z-index:2147483647;display:none';
  const root = host.attachShadow({ mode: 'open' });
  root.innerHTML = `
    <style>
      :host { all: initial; }
      .bar { display: flex; gap: 6px; }
      button { display: inline-flex; align-items: center; gap: 6px; height: 32px; padding: 0 12px;
        border: 0; border-radius: 16px; background: rgba(17, 24, 39, .8); color: #fff; cursor: pointer;
        font: 600 13px/1 system-ui, sans-serif; box-shadow: 0 2px 8px rgba(0, 0, 0, .3); }
      button:hover { background: #2563eb; }
      button[hidden] { display: none; }
      button[data-state="busy"] { cursor: progress; opacity: .85; }
      button[data-state="done"] { background: #059669; }
      button[data-state="error"] { background: #dc2626; }
      svg { width: 16px; height: 16px; }
      .message { margin-top: 6px; max-width: 260px; padding: 6px 10px; border-radius: 8px;
        background: #dc2626; color: #fff; font: 500 12px/1.4 system-ui, sans-serif; }
      .message:empty { display: none; }
    </style>
    <div class="bar">
      <button data-label="Download" title="Download">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M12 4v11M7 10l5 5 5-5M5 20h14"/></svg>
        <span>Download</span>
      </button>
      <button data-label="All" data-all title="Download every slide of this post">
        <span>All</span>
      </button>
    </div>
    <div class="message"></div>`;
  document.documentElement.append(host);

  const [mainButton, allButton] = root.querySelectorAll('button');
  const message = root.querySelector('.message');
  let current = null;
  let context = null;
  let shownOn = ''; // the address the button was shown on
  let busy = false;
  let pointer = null;
  let frame = 0;
  let resetTimer = 0;

  function setState(button, state, text = '') {
    clearTimeout(resetTimer);
    for (const b of [mainButton, allButton]) {
      delete b.dataset.state;
      b.querySelector('span').textContent = b.dataset.label;
    }
    message.textContent = text;
    if (!state) return;
    button.dataset.state = state;
    button.querySelector('span').textContent = { busy: 'Saving…', done: 'Saved', error: 'Failed' }[state];
    if (state !== 'busy') resetTimer = setTimeout(() => setState(), state === 'error' ? 5000 : 2000);
  }

  function place() {
    const rect = current.getBoundingClientRect();
    const offset = context.kind === 'story' ? 72 : 10; // keep clear of the story header
    const top = Math.min(Math.max(rect.top, 0) + offset, rect.bottom - 42);
    host.style.transform = `translate(${Math.round(rect.left + 10)}px, ${Math.round(top)}px)`;
  }

  function show(el, ctx) {
    current = el;
    context = ctx;
    shownOn = location.href;
    setState();
    mainButton.title = ctx.whole ? 'Download this post' : 'Download';
    allButton.hidden = !(ctx.kind === 'post' && !ctx.whole && el.closest('ul li'));
    place();
    host.style.display = 'block';
  }

  function hide() {
    if (busy) return;
    current = context = null;
    host.style.display = 'none';
  }

  function track() {
    frame = 0;
    if (!pointer) return;
    let [el, stack] = mediaAt(...pointer);
    if (el && el !== current && location.pathname.startsWith('/stories/') && !isOpenStory(el)) el = null;
    controlVideo(el, stack);
    if (busy) return;
    // Instagram reuses elements when it moves on to another post, so check the address too.
    if (el && el === current && shownOn === location.href) return place();
    const ctx = el && contextOf(el);
    if (ctx) show(el, ctx);
    else if (!host.matches(':hover')) hide();
  }

  addEventListener(
    'mousemove',
    (event) => {
      pointer = [event.clientX, event.clientY];
      frame ||= requestAnimationFrame(track);
    },
    { capture: true, passive: true },
  );
  addEventListener('scroll', () => (frame ||= requestAnimationFrame(track)), { capture: true, passive: true });
  document.addEventListener('mouseleave', () => {
    pointer = null;
    cancelAnimationFrame(frame);
    frame = 0;
    releaseVideo();
    hide();
  });

  // Keep clicks on the button away from Instagram (which pauses stories on press).
  for (const type of ['pointerdown', 'mousedown', 'mouseup', 'click']) {
    host.addEventListener(type, (event) => event.stopPropagation());
  }

  root.addEventListener('click', async (event) => {
    const button = event.target.closest('button');
    if (!event.isTrusted || !button || busy || !current) return; // only real clicks, not page scripts
    // The story or post may have moved on since the button appeared.
    if (!current.isConnected || shownOn !== location.href) {
      const [el] = pointer ? mediaAt(...pointer) : [null];
      const ctx = el && contextOf(el);
      if (!ctx) return hide();
      show(el, ctx);
    }
    busy = true;
    setState(button, 'busy');
    try {
      const files = await filesFor(current, context, button.hasAttribute('data-all'));
      const result = await browser.runtime.sendMessage({ type: 'download', files });
      if (!result?.ok) throw new Error(result?.error || 'The download could not be started');
      setState(button, 'done');
    } catch (error) {
      console.warn('[Photo & Video Downloader for Instagram]', error);
      setState(button, 'error', error.message);
    } finally {
      busy = false;
      if (pointer) frame ||= requestAnimationFrame(track);
      else hide();
    }
  });
})();
