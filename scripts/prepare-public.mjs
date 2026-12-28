// Miragea postbuild (PROJECT 93 v2.3 Stage 2). Only the generated dist/ tree is writable here.
// Excludes reviewed private recipes, local scripts, internal notes, and oversized originals from dist/.
// Preserves source files in public/, Media Vault proof PNGs, Devpost demo.mp4, and the free MOSS Stage 1 sample.
import fs from 'node:fs'
import path from 'node:path'
import { createHash } from 'node:crypto'
import { crc32 } from 'node:zlib'
import { fileURLToPath } from 'node:url'

const sha = bytes => createHash('sha256').update(bytes).digest('hex')
const requireValid = condition => {
  if (!condition) throw new Error('Public derivative requires review')
}

// Reviewed text exclusions (hashed after CRLF -> LF normalization for Windows/Linux CI parity).
export const excludedText = new Map([
  [
    "eliora/LINK_STATUS.md",
    "0269cbcb5f6c8bd22bed0b1094c640495fde3d5cf47bd77ec9317e85a41dfb40"
  ],
  [
    "eliora/LOCAL.md",
    "a0083f3f0c2cd41ad58f9e3d0d1f43a8eb63a7205d872ad65adbe2861c60cc92"
  ],
  [
    "eliora/MVP_CHECKLIST.md",
    "181b55200bf72c7ee7cc7712b46dccf0bd18e42be82dd319644f66db8697e698"
  ],
  [
    "eliora/open-local-canvas.bat",
    "d35f4ad0d0c304cc849d26db76acd713a7d8ce54b583ac79cb17db7827e3d0ee"
  ],
  [
    "eliora/__index.html#",
    "8bf18602a20d930ebfca90162fda40d82428f4281b6985ddf8c4087b4c8e5758"
  ],
  [
    "eliora/assets/json/big_hea.json",
    "567ff04ad09196b4da89c6b5596416850b443cd45831307e5c193742142e404f"
  ],
  [
    "eliora/assets/json/seed_VR2.json",
    "e8cd2372edf98067cb3c73dbcaa45cafebfe9a086d9f549ee64c0049863ab191"
  ],
  [
    "eliora/assets/json/Flux2-Klein_ex_bk.json",
    "380868e7f7246e57a6697ee4102d0a43c94d390b6a6eb3f2456db73a948cfb2a"
  ],
  [
    "eliora/assets/json/Z-image_mix.json",
    "dd25b5520b61dbfd45f0459d374c9a37017e9b6d4c70ce8c4cf2f9fd43a3971d"
  ],
  [
    "eliora/eliora-comfy-bridge.py",
    "8df82110975d6e351d70b55f408054807dd41162695c868e794a994504c9b375"
  ],
  [
    "eliora/start-eliora-work.bat",
    "9cbbc746241847e78f497f82615c6d7d78eb3fcf6925555d8fbd281d55c7e158"
  ],
  [
    "eliora/start-eliora-bridge.bat",
    "2d45fe4b0911ee0b07684c9979f8df6a3642d89c97f6e30cd44b278f38d64c16"
  ],
  [
    "eliora/workflows/boogu-edit-0709.json",
    "31dad2ff1a6b8e9b7462f3b2d40215d737685c7d8a0024fad73790a5021aa945"
  ],
  [
    "eliora/workflows/high-vram/seedvr2-upscale-hivram.json",
    "98937171661c17232e0e7c4f4eea9c6e8d7012d9302365b4529b65692c75f8e6"
  ],
  [
    "eliora/workflows/high-vram/flux2-klein-edit-hivram.json",
    "96fee9eb3b711d3e886dee1a0e63b11310226bdd041a0efef9c581233a628e49"
  ],
  [
    "eliora/workflows/high-vram/wan22-i2v-14b-hivram.json",
    "ae8d55c030223470462f28a29785bd159550c6650f3786716dfe7c3ec82a21ae"
  ],
  [
    "eliora/workflows/high-vram/dual-sampler-upscale-hivram.json",
    "9573adb1a110612d6876326d9960a6eefa541155cf21de4d857a2affaac86031"
  ],
  [
    "eliora/workflows/high-vram/flux2-klein-t2i-portrait-hivram.json",
    "76c5a897479f63a1a0905ba442e187740ae5d47fe3f90e7fbc879c54fea2a697"
  ],
  [
    "eliora/workflows/high-vram/manifest.json",
    "366fd2bd9f2735690253c71d18f73ee4090c10318572731f8bf1a64929c5b858"
  ],
  [
    "eliora/operator-canvas.html",
    "03299d823daf51d85c3af4d0f3162bab24a6c2e9a30e33cdde276c737d0dfd1f"
  ],
  [
    "eliora/START-ELIORA-CANVAS.bat",
    "51653c13b70968ce23ed255689c014fecf9136938008ad26567d31084db967bb"
  ]
])

// Reviewed binary exclusions (exact raw SHA-256).
export const excludedBinary = new Map([
  [
    "eliora/assets/json/S2V.png",
    "e78db8a57e3a9aed2e4d26eef205d9179dc26c159287f628e6ac2bbeb6bebfa5"
  ],
  [
    "eliora/assets/images/gl-s6.png",
    "1b3e4415ae3644382a14bf1f9b5569358e187982b2a3bd58955577e39ef83bce"
  ],
  [
    "eliora/assets/images/gl_bk_cin-car.png",
    "6aff3f5dfcb9e92ad34ffb3ce0464d36f527191a9a96e4f739c46e67fc981569"
  ],
  [
    "eliora/assets/images/klein_00003_.png",
    "6601633023e28a67bdc70037190dc3010adbc2b589f8d224db9bc82d07cb01be"
  ],
  [
    "eliora/assets/images/klein_00004_.png",
    "258d96fc1a5e094f4bf4969992c038567341bd30b67d226b7238bfa08aeef2b4"
  ],
  [
    "eliora/assets/images/klein_a2r_ (2).png",
    "d0bce7b1d96960c38dd90243c6e4140de95851007916b3e09e8e15f8d4edecce"
  ],
  [
    "eliora/assets/images/klein_a2r_ (3).png",
    "7d5c166751f713a1b281dfdd256d0c891c706e26a9254913a6e211d67424f3f9"
  ],
  [
    "eliora/assets/images/klein_a2r_ (4).png",
    "d53bdd9ca4362ac5fcdfd26ce9b4c1a16da9d39011cb59d521c3a22b5d1b59c5"
  ],
  [
    "eliora/assets/images/klein_a2r_ (5).png",
    "5b14581943ea16f2b80f05506a12c4fcea96782aa53970401aea5ba0ba86a764"
  ],
  [
    "assets/brand/miragea-logo-transparent.png",
    "3e4d531d536eb2dd5725c99f72ef8f037bdac6f384a404ae0b9a3630d7c061a6"
  ],
  [
    "assets/brand/eliora-logo-transparent.png",
    "999a775acc2e91c4c993f6ee6d387f9794c2d0144956016ba0abd9f41ddc9c0e"
  ],
  [
    "assets/brand/miragea-logo.png",
    "82ad5c09339736c61736d0b1412d0ad43c50cc53cfe5530b6ed7f2c155e2ed7a"
  ],
  [
    "eliora/downloads/Eliora-Infinite-Canvas-Local-Kit-2026-08-06.zip",
    "3e0eb0b66facf072f57b7440a9026aeab24421f3d6d0ad804a1155aa907df658"
  ],
  [
    "images/S01.png",
    "e52c7202a658bf11656ccefc3ef0cbad5698d7756666d1c0d589795f38917be2"
  ],
  [
    "images/ERK_.png",
    "043097c3cfba3f126e2272f4fc3645dac23c290dd0070b55ce36c8d974a6aefe"
  ],
  [
    "images/sunset.png",
    "992a1e705e073fd38db511b6a5c27449db8e0561fb0302b10ae2e540121e3067"
  ],
  [
    "eliora/assets/images/miragea.png",
    "b826ceb05f5dcf854bbcecae2cbafe21b91b7d181d82f6cc8f12f93219eec170"
  ],
  [
    "music/The Fusion　Vol.01.wav",
    "791e41a6e5cf388796666c913767447bb1a36b3e11888fdc75baa3556ac3a786"
  ],
  [
    "music/If_this_lullaby.WAV",
    "a29bd0b19750c10a161e47882c693d0234c14225a960df6a43bceab6073541d3"
  ]
])

// Stage 1 strict prose-free internal filenames (must not appear anywhere in published text).
const strictInternalNames = ['link_status.md', 'local.md', 'mvp_checklist.md', 'open-local-canvas.bat', '__index.html#']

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
  const allExcluded = new Set([...excludedText.keys(), ...excludedBinary.keys()].map(p => p.toLowerCase()))
  const excludedRelPaths = [...allExcluded]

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
      const rel = path.relative(dir, item).split(path.sep).join('/').toLowerCase()
      if (allExcluded.has(rel)) continue
      if (/\.(?:html?#?|[cm]?js|json|css|svg|xml|txt|md|bat|py|webmanifest)$/i.test(name)) {
        const content = fs.readFileSync(item, 'utf8')
          .replace(/%([0-9a-f]{2})/ig, (_, h) => String.fromCharCode(parseInt(h, 16)))
          .toLowerCase()
        requireValid(!strictInternalNames.some(key => content.includes(key)))
        // Verify no live URL/asset attribute points to any Stage 2 excluded path
        for (const match of content.matchAll(/(?:href|src|poster|data-src)\s*=\s*["']([^"']+)["']|fetch\(\s*["'`]([^"'`]+)["'`]/gi)) {
          const rawUrl = (match[1] || match[2] || '').split(/[?#]/)[0].replace(/^\//, '')
          if (!rawUrl || /^(?:https?:|mailto:|tel:|data:|javascript:)/i.test(rawUrl)) continue
          const resolved = rawUrl.startsWith('./')
            ? path.posix.normalize(path.posix.join(path.posix.dirname(rel), rawUrl))
            : rawUrl
          requireValid(!excludedRelPaths.includes(resolved))
        }
      }
    }
  }
  visit(dir)
}

function readTarget(file) {
  const stat = fs.lstatSync(file)
  requireValid(stat.isFile() && stat.nlink === 1 && stat.size <= 128 * 1024 * 1024)
  return fs.readFileSync(file)
}

function pruneEmptyDirs(folder, root) {
  if (folder === root) return
  try {
    if (fs.existsSync(folder) && fs.readdirSync(folder).length === 0) {
      fs.rmdirSync(folder)
      pruneEmptyDirs(path.dirname(folder), root)
    }
  } catch {}
}

// Require a fresh build. Validate all inputs before changing any output.
export function preparePublic(dist = path.resolve(import.meta.dirname, '../dist')) {
  preflight(dist)
  const exclude = []
  let savedBytes = 0
  for (const [rel, digest] of excludedText) {
    const file = path.join(dist, rel)
    const raw = readTarget(file)
    const text = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(raw)
    requireValid(sha(text.replaceAll('\r\n', '\n')) === digest)
    exclude.push(file)
    savedBytes += raw.length
  }
  for (const [rel, digest] of excludedBinary) {
    const file = path.join(dist, rel)
    const raw = readTarget(file)
    requireValid(sha(raw) === digest)
    exclude.push(file)
    savedBytes += raw.length
  }
  for (const file of exclude) {
    fs.unlinkSync(file)
    pruneEmptyDirs(path.dirname(file), dist)
  }
  return { excludedText: excludedText.size, excludedBinary: excludedBinary.size, excludedTotal: exclude.length, savedBytes }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    console.log('Public derivatives', preparePublic())
  } catch {
    console.error('::error::Public derivative verification failed. Review inputs and rebuild from clean sources.')
    process.exitCode = 1
  }
}
