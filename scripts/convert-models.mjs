// FBX -> compressed GLB. Keeps every mesh name and the skeleton.  Run: npm run models
import { execFileSync } from 'node:child_process';
import { mkdirSync, statSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
const convert = createRequire(import.meta.url)('fbx2gltf');
mkdirSync('.tmp', { recursive: true });
mkdirSync('public/models', { recursive: true });
const cli = path.resolve('node_modules/@gltf-transform/cli/bin/cli.js');
for (const name of ['Remy', 'Megan']) {
  const raw = `.tmp/${name.toLowerCase()}.glb`, out = `public/models/${name.toLowerCase()}.glb`;
  await convert(`models/${name}.fbx`, raw);
  execFileSync(process.execPath, [cli, 'optimize', raw, out, '--compress', 'meshopt', '--texture-compress', 'webp',
    '--texture-size', '2048', '--simplify', 'false', '--join', 'false', '--flatten', 'false', '--palette', 'false', '--instance', 'false'], { stdio: 'inherit' });
  const mb = statSync(out).size / 1048576;
  console.log(out, mb.toFixed(2), 'MB');
  if (mb > 10) throw new Error(`${out} is over 10 MB`);
}
