'use strict';

const form = document.forms[0];
const example = document.querySelector('output');
const sample = { username: 'jane.doe', takenAt: 1765530000, code: 'DgxsxNoEWsd', id: '3791045563830416397', index: 2 };

function update() {
  const settings = {
    template: form.template.value.trim() || DEFAULTS.template,
    folder: cleanFolder(form.folder.value),
    videoControls: form.videoControls.checked,
  };
  example.textContent = `${settings.folder ? settings.folder + '/' : ''}${fileName(settings.template, sample)}.jpg`;
  return settings;
}

browser.storage.local.get(DEFAULTS).then((settings) => {
  form.template.value = settings.template;
  form.folder.value = settings.folder;
  form.videoControls.checked = settings.videoControls;
  update();
});

form.addEventListener('input', () => browser.storage.local.set(update()));
form.addEventListener('submit', (event) => event.preventDefault());
