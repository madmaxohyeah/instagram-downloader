export default {
  sourceDir: 'src',
  artifactsDir: 'dist',
  ignoreFiles: ['icons/icon.svg'], // source of the PNG icons, not used by the add-on
  build: { overwriteDest: true },
  run: { startUrl: ['https://www.instagram.com/'] },
};
