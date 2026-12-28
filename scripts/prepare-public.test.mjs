import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { crc32, deflateSync } from 'node:zlib'
import { derivePng } from './prepare-public.mjs'

const script = path.join(import.meta.dirname, 'prepare-public.mjs')
const source = path.resolve(import.meta.dirname, '../public/eliora')

function chunk(type, data) {
  const body = Buffer.concat([Buffer.from(type), Buffer.from(data)])
  const buf = Buffer.alloc(body.length + 8)
  buf.writeUInt32BE(body.length - 4)
  body.copy(buf, 4)
  buf.writeUInt32BE(crc32(body), body.length + 4)
  return buf
}

// One RGBA pixel. Split compressed data to verify chunk boundaries survive.
function png(...metadata) {
  const compressed = deflateSync(Buffer.from([0, 42, 47, 53, 23]))
  return Buffer.concat([
    Buffer.from('89504e470d0a1a0a', 'hex'),
    chunk('IHDR', Buffer.from('00000001000000010806000000', 'hex')),
    chunk('sRGB', [0]), chunk('tEXt', 'Copyright\0Artist'), ...metadata,
    chunk('IDAT', compressed.subarray(0, 5)), chunk('IDAT', compressed.subarray(5)),
    chunk('IEND', []),
  ])
}

test('keeps color, alpha, copyright and every compressed image byte', () => {
  const fixture = png(
    chunk('tEXt', 'Prompt\0dummy'),
    chunk('iTXt', 'workflow\0\0\0\0\0dummy'),
    chunk('zTXt', Buffer.concat([Buffer.from('parameters\0\0'), deflateSync('dummy')])),
  )
  const result = derivePng(fixture)
  assert.deepEqual(result.removed, ['prompt', 'workflow', 'parameters'])
  assert.deepEqual(result.output, png())
  assert.deepEqual(derivePng(png()).output, png())
})

test('rejects damaged, incomplete and ambiguous input', () => {
  const damaged = png()
  damaged[24] ^= 1
  for (const bad of [Buffer.alloc(0), damaged, png().subarray(0, -1),
    Buffer.concat([png(), Buffer.alloc(1)]), png(chunk('tEXt', 'no separator'))]) {
    assert.throws(() => derivePng(bad))
  }
})

test('runs only on staged copies and blocks new references or changed inputs before writing', t => {
  const tmp = fs.mkdtempSync(path.join(import.meta.dirname, 'test-derivatives-'))
  t.after(() => fs.rmSync(tmp, { recursive: true, force: true }))
  const stage = path.join(tmp, 'dist/eliora')
  fs.mkdirSync(path.join(tmp, 'scripts'))
  fs.copyFileSync(script, path.join(tmp, 'scripts/prepare-public.mjs'))
  fs.mkdirSync(path.join(stage, 'assets/images'), { recursive: true })
  const excluded = ['LINK_STATUS.md', 'LOCAL.md', 'MVP_CHECKLIST.md', 'open-local-canvas.bat', '__index.html#']
  const names = fs.readdirSync(path.join(source, 'assets/images'))
    .filter(name => /^(?:klein_|gl[-_]).*\.png$/.test(name))
  assert.equal(names.length, 8)
  for (const file of [...excluded, ...names.map(name => 'assets/images/' + name)]) {
    fs.copyFileSync(path.join(source, file), path.join(stage, file))
  }
  const run = () => spawnSync(process.execPath, ['scripts/prepare-public.mjs'], { cwd: tmp, encoding: 'utf8' })
  const ref = path.join(stage, 'test.html')
  fs.writeFileSync(ref, '<a href="/eliora/%4cocal.md">new link</a>')
  assert.equal(run().status, 1)
  fs.writeFileSync(ref, 'untouched')
  const file = path.join(stage, 'assets/images', names.at(-1))
  fs.appendFileSync(file, 'new bytes')
  assert.equal(run().status, 1)
  for (const name of excluded) assert.ok(fs.existsSync(path.join(stage, name)))
  fs.copyFileSync(path.join(source, 'assets/images', names.at(-1)), file)
  assert.equal(run().status, 0)
  assert.equal(fs.readFileSync(ref, 'utf8'), 'untouched')
  for (const name of excluded) assert.ok(!fs.existsSync(path.join(stage, name)))
  let saved = 0
  for (const name of names) {
    const original = fs.readFileSync(path.join(source, 'assets/images', name))
    const after = fs.readFileSync(path.join(stage, 'assets/images', name))
    // A second, independent byte comparison for this reviewed corpus: all
    // eight files consist only of IHDR, two tEXt fields, IDAT and IEND.
    let i = 33
    while (original.toString('latin1', i + 4, i + 8) === 'tEXt') i += original.readUInt32BE(i) + 12
    assert.ok(after.equals(Buffer.concat([original.subarray(0, 33), original.subarray(i)])))
    saved += original.length - after.length
  }
  assert.equal(saved, 143708)
})
