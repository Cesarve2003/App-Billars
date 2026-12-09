import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

for (const [file, width, height] of [['logo.png', 320, 320], ['logo-full.png', 486, 608]] as const) {
  test(`${file} conserva su formato PNG, proporciones y la misma identidad en móvil y POS`, async () => {
    const mobile = await readFile(new URL(`../../assets/${file}`, import.meta.url));
    const pos = await readFile(new URL(`../../../pos-web/public/${file}`, import.meta.url));
    assert.equal(mobile.subarray(0, 8).toString('hex'), '89504e470d0a1a0a');
    assert.equal(mobile.readUInt32BE(16), width);
    assert.equal(mobile.readUInt32BE(20), height);
    assert.deepEqual(mobile, pos);
  });
}
