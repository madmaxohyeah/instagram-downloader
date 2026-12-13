'use strict';

// Saves the files the content script found. Only Instagram's media servers are accepted.

const MEDIA_HOST = /(^|\.)(cdninstagram\.com|fbcdn\.net)$/;

browser.runtime.onMessage.addListener((message) => {
  if (message?.type !== 'download') return;
  return saveAll(message.files).then(
    () => ({ ok: true }),
    (error) => ({ ok: false, error: error.message }),
  );
});

async function saveAll(files) {
  const { template, folder } = await browser.storage.local.get(DEFAULTS);
  const dir = cleanFolder(folder);
  const urls = files.map((file) => new URL(file.url));
  if (!urls.every((url) => url.protocol === 'https:' && MEDIA_HOST.test(url.hostname))) {
    throw new Error('Unexpected media address'); // checked for all files before saving any
  }
  for (const [i, file] of files.entries()) {
    const url = urls[i];
    const ext = url.pathname.match(/\.(\w{2,5})$/)?.[1]?.toLowerCase() || (file.video ? 'mp4' : 'jpg');
    await browser.downloads.download({
      url: url.href,
      filename: `${dir ? dir + '/' : ''}${fileName(template, file)}.${ext}`,
      conflictAction: 'uniquify',
      saveAs: false,
    });
  }
}
