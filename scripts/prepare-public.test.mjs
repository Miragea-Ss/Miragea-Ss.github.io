import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { crc32, deflateSync } from 'node:zlib'
import { derivePng, excludedText, excludedBinary } from './prepare-public.mjs'

const script = path.join(import.meta.dirname, 'prepare-public.mjs')
const source = path.resolve(import.meta.dirname, '../public')

function chunk(type, data) {
  const body = Buffer.concat([Buffer.from(type), Buffer.from(data)])
  const buf = Buffer.alloc(body.length + 8)
  buf.writeUInt32BE(body.length - 4)
  body.copy(buf, 4)
  buf.writeUInt32BE(crc32(body), body.length + 4)
  return buf
}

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
  const stage = path.join(tmp, 'dist')
  fs.mkdirSync(path.join(tmp, 'scripts'))
  fs.copyFileSync(script, path.join(tmp, 'scripts/prepare-public.mjs'))

  const allExcluded = [...excludedText.keys(), ...excludedBinary.keys()]
  for (const rel of allExcluded) {
    const dst = path.join(stage, rel)
    fs.mkdirSync(path.dirname(dst), { recursive: true })
    fs.copyFileSync(path.join(source, rel), dst)
  }

  const run = () => spawnSync(process.execPath, ['scripts/prepare-public.mjs'], { cwd: tmp, encoding: 'utf8' })
  const ref = path.join(stage, 'eliora/test.html')
  fs.writeFileSync(ref, '<a href="/eliora/%4cocal.md">new link</a>')
  assert.equal(run().status, 1)
  fs.writeFileSync(ref, '<a href="/eliora/workflows/boogu-edit-0709.json">leaked link</a>')
  assert.equal(run().status, 1)
  fs.writeFileSync(ref, 'untouched')

  const tampered = path.join(stage, 'eliora/assets/json/S2V.png')
  fs.appendFileSync(tampered, 'new bytes')
  assert.equal(run().status, 1)
  for (const rel of allExcluded) assert.ok(fs.existsSync(path.join(stage, rel)))

  fs.copyFileSync(path.join(source, 'eliora/assets/json/S2V.png'), tampered)
  assert.equal(run().status, 0)
  assert.equal(fs.readFileSync(ref, 'utf8'), 'untouched')
  for (const rel of allExcluded) assert.ok(!fs.existsSync(path.join(stage, rel)))
})
