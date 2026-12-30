/* Bundles three.js r160 with every addon the marble pages import into one minified, hashed file in assets/cache/vendor,
   and cannon-es beside it. The pages' import maps point "three" and each "three/addons/..." path at that one file.
   Run: NODE_PATH=/tmp/x/node_modules node scripts/vendor-three.cjs   (needs three@0.160.0 cannon-es@0.20.0 esbuild)
   After adding an addon import, re-run it, then update the import maps with the names it prints. */
const fs = require('fs'), path = require('path'), crypto = require('crypto');
const { buildSync } = require('esbuild');
const ROOT = path.join(__dirname, '..'), OUT = path.join(ROOT, 'assets/cache/vendor');
const addons = new Set();
function walk(dir) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p);
    else if (e.name.endsWith('.js')) for (const m of fs.readFileSync(p, 'utf8').matchAll(/from '(three\/addons\/[^']+)'/g)) addons.add(m[1]);
  }
}
walk(path.join(ROOT, 'bust')); walk(path.join(ROOT, 'lab'));
const list = [...addons].sort();
function bundle(name, contents) {
  const { outputFiles } = buildSync({ stdin: { contents, resolveDir: (process.env.NODE_PATH || ROOT).split(':')[0] }, bundle: true, minify: true,
    format: 'esm', target: 'es2020', legalComments: 'none', write: false });
  const code = outputFiles[0].contents, hash = crypto.createHash('sha256').update(code).digest('hex').slice(0, 12);
  const file = `${name}-${hash}.min.js`;
  fs.writeFileSync(path.join(OUT, file), code);
  console.log(file, code.length);
}
bundle('three-r160', ["export * from 'three';", ...list.map(a => `export * from '${a}';`)].join('\n'));
bundle('cannon-es-0.20.0', "export * from 'cannon-es';");
console.log(list.join('\n'));
