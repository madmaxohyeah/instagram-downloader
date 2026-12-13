'use strict';

// Used by the background script and the options page.

const DEFAULTS = {
  template: '{username}_{date}_{time}_{id}',
  folder: 'Instagram',
  videoControls: true,
};

const pad = (n) => String(n).padStart(2, '0');

// Strip characters that are not allowed in file names on Windows, macOS or Linux.
function cleanName(text) {
  return String(text)
    .replace(/[\\/:*?"<>|\u0000-\u001f]+/g, '_')
    .replace(/\s+/g, ' ')
    .replace(/([_ -])\1+/g, '$1')
    .replace(/^[\s._-]+|[\s._-]+$/g, '')
    .slice(0, 150);
}

function cleanFolder(path) {
  return String(path)
    .split(/[\\/]+/)
    .map(cleanName)
    .filter(Boolean)
    .join('/');
}

// file: { username, takenAt (unix seconds), code, id, index }
function fileName(template, file) {
  const d = new Date((file.takenAt || 0) * 1000);
  const values = {
    username: file.username,
    code: file.code,
    id: file.id,
    index: file.index ?? '',
    date: `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`,
    time: `${pad(d.getHours())}-${pad(d.getMinutes())}-${pad(d.getSeconds())}`,
  };
  const name = (template || DEFAULTS.template).replace(/\{(\w+)\}/g, (token, key) =>
    Object.hasOwn(values, key) ? String(values[key] ?? '') : token,
  );
  return cleanName(name) || cleanName(file.id) || 'instagram';
}
