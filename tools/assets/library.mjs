import {
  activateVersion, importVersion, initLibrary, recoverLibrary, restoreLibrary, snapshotLibrary, validateLibrary,
} from './library-store.mjs';

const usage = `Usage: node tools/assets/library.mjs COMMAND ...
  init ROOT
  verify ROOT
  import ROOT BUNDLE EXPECTED
  activate ROOT KIND ID VERSION EXPECTED
  backup ROOT BACKUP
  restore BACKUP NEW_ROOT
  recover ROOT --all-writers-stopped

EXPECTED is the current active version, or "-" for a new asset.
To roll back, use activate with the previous version as VERSION.`;

const expected = (value) => value === '-' ? null : value;
const commands = new Map([
  ['init', [1, initLibrary]],
  ['verify', [1, async (root) => {
    const { catalogs, versions } = await validateLibrary(root);
    for (const [kind, catalog] of catalogs) console.log(kind + ': ' + catalog.assets.length);
    console.log('Verified versions: ' + versions.size);
  }]],
  ['import', [3, (root, bundle, version) => importVersion(root, bundle, expected(version))]],
  ['activate', [5, (root, kind, id, version, current) =>
    activateVersion(root, { kind, id, version }, expected(current))]],
  ['backup', [2, snapshotLibrary]],
  ['restore', [2, restoreLibrary]],
  ['recover', [2, (root, confirmation) => {
    if (confirmation !== '--all-writers-stopped') throw new Error('Stop all library writers before recovery');
    return recoverLibrary(root);
  }]],
]);

const [command, ...args] = process.argv.slice(2);
try {
  if (!command || command === '--help') {
    console.log(usage);
  } else {
    const config = commands.get(command);
    if (!config || config[0] !== args.length) throw new Error(usage);
    await config[1](...args);
  }
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
