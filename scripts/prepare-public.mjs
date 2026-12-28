// Miragea postbuild. Only the generated dist/ tree is writable here.
// No transcoding, no payload logs, no broad stripping of provenance fields.
import fs from 'node:fs'
import path from 'node:path'
import { createHash, randomUUID } from 'node:crypto'
import { crc32 } from 'node:zlib'
import { fileURLToPath } from 'node:url'

const sha = bytes => createHash('sha256').update(bytes).digest('hex')
const requireValid = condition => {
  if (!condition) throw new Error('Public derivative requires review')
}

// SHA-256 of exact reviewed inputs. A replacement must be reviewed separately.
// Media Vault proof files and the incomplete workflow image are out of scope.
const images = new Map([
  ['gl-s6.png', '1b3e4415ae3644382a14bf1f9b5569358e187982b2a3bd58955577e39ef83bce'],
  ['gl_bk_cin-car.png', '6aff3f5dfcb9e92ad34ffb3ce0464d36f527191a9a96e4f739c46e67fc981569'],
  ['klein_00003_.png', '6601633023e28a67bdc70037190dc3010adbc2b589f8d224db9bc82d07cb01be'],
  ['klein_00004_.png', '258d96fc1a5e094f4bf4969992c038567341bd30b67d226b7238bfa08aeef2b4'],
  ['klein_a2r_ (2).png', 'd0bce7b1d96960c38dd90243c6e4140de95851007916b3e09e8e15f8d4edecce'],
  ['klein_a2r_ (3).png', '7d5c166751f713a1b281dfdd256d0c891c706e26a9254913a6e211d67424f3f9'],
  ['klein_a2r_ (4).png', 'd53bdd9ca4362ac5fcdfd26ce9b4c1a16da9d39011cb59d521c3a22b5d1b59c5'],
  ['klein_a2r_ (5).png', '5b14581943ea16f2b80f05506a12c4fcea96782aa53970401aea5ba0ba86a764'],
])

// Unreferenced build copies only. Match text with LF or CRLF checkout.
// Preserve the downloadable ZIP, its launcher chain and licensed materials.
const internal = new Map([
  ['LINK_STATUS.md', '0269cbcb5f6c8bd22bed0b1094c640495fde3d5cf47bd77ec9317e85a41dfb40'],
  ['LOCAL.md', 'a0083f3f0c2cd41ad58f9e3d0d1f43a8eb63a7205d872ad65adbe2861c60cc92'],
  ['MVP_CHECKLIST.md', '181b55200bf72c7ee7cc7712b46dccf0bd18e42be82dd319644f66db8697e698'],
  ['open-local-canvas.bat', 'd35f4ad0d0c304cc849d26db76acd713a7d8ce54b583ac79cb17db7827e3d0ee'],
  ['__index.html#', '8bf18602a20d930ebfca90162fda40d82428f4281b6985ddf8c4087b4c8e5758'],
])

function pngParts(bytes) {
  requireValid(bytes.subarray(0, 8).toString('hex') === '89504e470d0a1a0a')
  const kept = [bytes.subarray(0, 8)]
  const idat = createHash('sha256')
  let hasData = false
  const removed = []
  for (let start = 8; start + 12 <= bytes.length;) {
    const size = bytes.readUInt32BE(start)
    const end = start + size + 12
    requireValid(end <= bytes.length)
    const type = bytes.toString('latin1', start + 4, start + 8)
    const data = bytes.subarray(start + 8, end - 4)
    requireValid(crc32(bytes.subarray(start + 4, end - 4)) === bytes.readUInt32BE(end - 4))
    requireValid(start === 8 ? type === 'IHDR' && size === 13 : type !== 'IHDR')
    if (type === 'IDAT') {
      hasData = true
      idat.update(data)
    }
    let omit = false
    if (['tEXt', 'zTXt', 'iTXt'].includes(type)) {
      const sep = data.indexOf(0)
      requireValid(sep >= 1 && sep <= 79)
      const keyword = data.toString('latin1', 0, sep).trim().toLowerCase()
      omit = ['prompt', 'workflow', 'parameters'].includes(keyword)
      if (omit) removed.push(keyword)
    }
    if (!omit) kept.push(bytes.subarray(start, end))
    if (type === 'IEND') {
      requireValid(hasData && size === 0 && end === bytes.length)
      return { kept, removed, idat: idat.digest('hex') }
    }
    start = end
  }
  throw new Error('Incomplete PNG')
}

export function derivePng(bytes) {
  const original = pngParts(bytes)
  const output = Buffer.concat(original.kept)
  const after = pngParts(output)
  requireValid(after.removed.length === 0 && after.idat === original.idat)
  requireValid(original.kept.length === after.kept.length &&
    original.kept.every((chunk, i) => chunk.equals(after.kept[i])))
  return { output, removed: original.removed }
}

function preflight(dir) {
  const info = fs.lstatSync(dir)
  requireValid(!info.isSymbolicLink() && info.isDirectory())
  const names = [...internal.keys()].map(name => name.toLowerCase())
  function visit(folder) {
    for (const name of fs.readdirSync(folder)) {
      const item = path.join(folder, name)
      const stat = fs.lstatSync(item)
      requireValid(!stat.isSymbolicLink())
      if (stat.isDirectory()) {
        visit(item)
        continue
      }
      requireValid(stat.isFile())
      // References inside retired files (including self-links) are not public.
      if (folder === path.join(dir, 'eliora') && internal.has(name)) continue
      if (/\.(?:html?#?|[cm]?js|json|css|svg|xml|txt|md|bat|py|webmanifest)$/i.test(name)) {
        const content = fs.readFileSync(item, 'utf8')
          .replace(/%([0-9a-f]{2})/ig, (_, h) => String.fromCharCode(parseInt(h, 16)))
          .toLowerCase()
        requireValid(!names.some(key => content.includes(key)))
      }
    }
  }
  visit(dir)
}

function readTarget(file) {
  const stat = fs.lstatSync(file)
  requireValid(stat.isFile() && stat.nlink === 1 && stat.size <= 32 * 1024 * 1024)
  return fs.readFileSync(file)
}

// Require a fresh build. Validate all inputs before changing any output.
function preparePublic() {
  const dist = path.resolve(import.meta.dirname, '../dist')
  preflight(dist)
  const eliora = path.join(dist, 'eliora')
  const exclude = []
  for (const [name, digest] of internal) {
    const file = path.join(eliora, name)
    const text = new TextDecoder('utf-8', {fatal: true, ignoreBOM: true}).decode(readTarget(file))
    requireValid(sha(text.replaceAll('\r\n', '\n')) === digest)
    exclude.push(file)
  }
  const prepared = []
  let saved = 0
  for (const [name, digest] of images) {
    const file = path.join(eliora, 'assets/images', name)
    const bytes = readTarget(file)
    requireValid(sha(bytes) === digest)
    const { output, removed } = derivePng(bytes)
    requireValid(removed.sort().join(',') === 'prompt,workflow')
    saved += bytes.length - output.length
    prepared.push({ file, output })
  }
  for (const { file, output } of prepared) {
    const staged = path.join(path.dirname(file), randomUUID() + '.tmp')
    fs.writeFileSync(staged, output, {flag: 'wx'})
    fs.renameSync(staged, file)
    requireValid(readTarget(file).equals(output))
  }
  for (const file of exclude) fs.unlinkSync(file)
  return { derived: prepared.length, excluded: exclude.length, savedPngBytes: saved }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    console.log('Public derivatives', preparePublic())
  } catch {
    console.error('::error::Public derivative verification failed. Review inputs and rebuild from clean sources.')
    process.exitCode = 1
  }
}
