const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const root = path.resolve(__dirname, '../..');
const apps = ['squarft-user', 'squarft-broker', 'sales_officer', 'squarft-field-officer', 'squarft-project-panel'];
for (const app of apps) {
  test(`${app}: camera, gallery, files, cancellation and permission denial`, async () => {
    const source = fs.readFileSync(path.join(root, app, 'utils/pickUpload.js'), 'utf8').replace(/^import .*;\n/gm, '').replace('export async function', 'async function');
    for (const scenario of ['Camera', 'Gallery', 'Browse files', 'Cancel', 'Denied']) {
      if (app === 'sales_officer' && scenario === 'Browse files') continue;
      const calls = [];
      const context = {
        Alert: { alert(title, message, buttons) {
          if (!buttons) return;
          assert.ok(buttons.length <= 3);
          const label = buttons.some(b => b.text === 'Add photo') ? (scenario === 'Browse files' ? scenario : 'Add photo') : scenario === 'Denied' ? 'Camera' : scenario;
          buttons.find(b => b.text === label).onPress();
        } },
        ImagePicker: {
          requestCameraPermissionsAsync: async () => ({ granted: scenario !== 'Denied' }),
          requestMediaLibraryPermissionsAsync: async () => ({ granted: true }),
          launchCameraAsync: async opts => { calls.push(['camera', opts]); return { canceled: false, assets: [{ uri: 'camera', mimeType: 'image/jpeg' }] }; },
          launchImageLibraryAsync: async opts => { calls.push(['gallery', opts]); return { canceled: false, assets: [{ uri: 'gallery', mimeType: 'image/png', fileName: 'photo.png' }] }; },
        },
        DocumentPicker: { getDocumentAsync: async opts => { calls.push(['files', opts]); return { canceled: false, assets: [{ uri: 'pdf', name: 'file.pdf' }] }; } },
      };
      vm.runInNewContext(source, context);
      const result = await context.pickUpload({ multiple: true, selectionLimit: 5 }, scenario === 'Browse files');
      if (['Cancel', 'Denied'].includes(scenario)) {
        assert.equal(result.canceled, true);
        assert.equal(calls.length, 0);
      } else {
        assert.equal(result.canceled, false);
        assert.equal(calls.length, 1);
        if (scenario === 'Camera') {
          assert.equal(calls[0][1].allowsMultipleSelection, undefined);
          assert.equal(calls[0][1].selectionLimit, undefined);
          assert.equal(result.assets[0].type, 'image/jpeg');
        }
        if (scenario === 'Gallery') {
          assert.equal(calls[0][1].allowsMultipleSelection, true);
          assert.equal(result.assets[0].name, 'photo.png');
        }
        if (scenario === 'Browse files') assert.equal(result.assets[0].name, 'file.pdf');
      }
    }
  });
}
