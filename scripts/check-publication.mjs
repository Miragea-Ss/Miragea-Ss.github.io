// Node 24. Enforcement reads dist and the reviewed policy only. Never log paths,
// payloads, exceptions, regex matches or raw parser errors to CI.
import fs from 'node:fs'
import path from 'node:path'
import { createHash } from 'node:crypto'
import { crc32 } from 'node:zlib'
import { fileURLToPath } from 'node:url'
import { inspectZip } from './publication-zip.mjs'

const digest = bytes => createHash('sha256').update(bytes).digest('hex')
const signature = (rel, bytes) => createHash('sha256').update(rel).update('\0').update(bytes).digest('hex')
// Exact SHA256(path + NUL + bytes), restricted subset of historical exceptions
// (4 PNGs, 4 kit scripts in LF/CRLF), plus the independently inspected ZIP.
// Never infer an exception from an extension or a general download directory.
const previous = new Set([
  '1e97a0c218c7e55421dad0c7dae858b21d26522a026085e51dcce83fb2a40886',
  'ec1b10793b04f1255fdb52824fe5bbe7f7143e698c7234a77b4afe2de9a5f318',
  'ace83948df8ae7a67a2316bb1826879c616faf071ca024f2f6f851f608610be1',
  '68661109fa2d33c9e002c7b959c6cb794324b5d8ed857052209b1b92c710c9ae',
  '66a3b6179aede3db8b520960a791d8ad0a3b9b9c74f144b8df30472bc5ebc236',
  'e04bfb6abfbfd754606776197c38b31e6f9925af218dc4120d66345948f9e31b',
  'ac3781bf61e5bd75ee1209127c2e4be5745557f7301eec157f1e365c795763a6',
  'ec0f8f53e6d6fabfbd5d93b2225806b469508cad59e64a95fa595b5bb22b12ac',
  '92bad550c32ef38542d36c9564e474d0045c7e239e585f969986514b49c84dc9',
  'a79bf67ec9c25bbb10b186f459d3d8d6e02afeddf598ed74175030d91067f07b',
  'ce950bc916b6169a9101f7f2cdf553f317bfe493e9abad3e8ee8cf96b47ac7bc',
  '1b4556e03b32ec0cddf12a0289f5d8406fbc7864f12b2bfebf9a191d39649b0c',
  '692e75b81d4c7f21fa654250a8c15002503cb3db49e060d14db4b3b4e7f48932'
])
// Additional baseline findings: preserve evidence, flag for G2 review. No edits.
const pending = new Map([
  ['354707c658ed38c316d409eaac5be36f28dfcc18f6f198f12630c5d74f4efc61','legacy-json-nul'],
  ['0d09c4ac50d8ee762f1d4d5098fd68ff8560a3209d0132e04d16998131888312','legacy-jpeg-metadata'],
  ['9714bd4845e821f8567ca557c00b0b50ad2b96420783e25d55c50633019ec007','legacy-video-empty']
])

const privateName = /(^|\/)(?:\.[^/]*|(?:skill|agents|handoff|local|link_status|mvp_checklist)\.md|[^/]*\.(?:map|pem|key|bak|ps1|sh|cmd|sql)|[^/]*#|Miragea-IP-Vault|MIRAGEA-SOVEREIGN-VAULT|Design-DNA|Original-Assets|Prompt-History|Design-Evolution|Copyright-Evidence|Publication-(?:History|Records)|License-Registry|SHA256-MANIFEST[^/]*|node_modules)(?:\/|$)/i
const script = /\.(?:bat|py)$/i
const liveStatus = new Set(['atelier/data/agents/status.json','eliora/atelier/data/agents/status.json'])
const credential = /-----BEGIN (?:[A-Z0-9]+ )*PRIVATE KEY-----|(?:sk|rk)_(?:live|test)_[A-Za-z0-9]{16,}|github_pat_[A-Za-z0-9_]{48,}|gh[pousr]_[A-Za-z0-9]{36,}|(?:AKIA|ASIA)[A-Z0-9]{16}\b|(?:sk-proj-|sk-ant-)[A-Za-z0-9_-]{24,}|(?:api[_-]?key|client[_-]?secret|password|access[_-]?token)["']?\s*[:=]\s*["'][^\s"']{16,}["']/i
const localPath = /file:\/\/\/|[A-Z]:[\\/]+(?:users|agent_work|comfyui|astro|agenttools|ai_factory|workspace|projects|codex|grok|windows|program files)[\\/]+|\\\\(?:diskstation|synology)\\|(?:^|["'\s=])\/(?:home|Users|private|mnt|var\/www|opt|tmp)\//i
const zipMagic = Buffer.from('504b0304','hex')
const pngMagic = '89504e470d0a1a0a'
const decoder = new TextDecoder('utf8',{fatal:true})
function check(condition,code) {
  if (!condition) throw new Error('Publication policy failed',{cause:code})
}
function scanText(name,bytes,known) {
  check(!privateName.test(name) && (!script.test(name) || known),'private-file')
  check(!bytes.includes(0) && !bytes.includes(zipMagic),'binary-content')
  const text = decoder.decode(bytes)
  check(!/sourceMappingURL\s*=/i.test(text),'source-map')
  check(!credential.test(text),'credential-review')
  check(!localPath.test(text) || (known && script.test(name)),'internal-path')
  if (/\.json$/i.test(name)) {
    const value = JSON.parse(text, liveStatus.has(name) ? (key,item) => {
      check(!/^(?:prompt|workflow|parameters|class_type|api[_-]?key|token|password|secret)$/i.test(key),'status-content')
      return item
    } : undefined)
    check(!(value?.version === 3 && typeof value.mappings === 'string' && Array.isArray(value.sources)),'source-map')
  }
}
function reviewPng(b) {
  if (b.toString('hex',0,8) !== pngMagic) return true
  let image = false
  for (let p=8; p+12<=b.length;) {
    const n=b.readUInt32BE(p), type=b.toString('latin1',p+4,p+8), end=p+12+n
    if (end>b.length || (p===8 && (n!==13 || type!=='IHDR'))) return true
    if (crc32(b.subarray(p+4,end-4))!==b.readUInt32BE(end-4)) return true
    if (['iTXt','tEXt','zTXt','eXIf'].includes(type)) return true
    if (type==='IDAT') image = true
    if (type==='IEND') return !image || n!==0 || end!==b.length
    p=end
  }
  return true
}
function scanWebp(b) {
  check(b.toString('latin1',0,4)==='RIFF' && b.toString('latin1',8,12)==='WEBP'
    && b.readUInt32LE(4)+8===b.length,'image-review')
  let p=12, image=false
  while (p+8<=b.length) {
    const n=b.readUInt32LE(p+4), type=b.toString('latin1',p,p+4)
    check(!['EXIF','XMP '].includes(type),'image-review')
    if (['VP8 ','VP8L','ANMF'].includes(type)) image=true
    p+=8+n+n%2
  }
  check(image && p===b.length,'image-review')
}
function pin(rel,bytes,reason) {
  const hashes = new Set([digest(bytes)])
  // Windows checkouts use CRLF, Linux uses LF. Never normalize binary payloads.
  if (script.test(rel) || reason==='public-data') {
    const lf = bytes.toString('utf8').replaceAll('\r\n','\n')
    for (const text of [lf,lf.replaceAll('\n','\r\n')]) {
      if (!script.test(rel) || previous.has(signature(rel,text))) hashes.add(digest(text))
    }
  }
  return {path:rel, reason, sha256:[...hashes].sort()}
}

function classify(rel,bytes) {
  check(!privateName.test(rel) && !/[\x00-\x1f\\:%?#]/.test(rel),'private-file')
  const ext=path.extname(rel).toLowerCase()
  const key=signature(rel,bytes)
  const known=previous.has(key)
  if (pending.has(key)) {
    const text=bytes.toString('latin1')
    check(!credential.test(text) && !localPath.test(text) && !/sourceMappingURL\s*=/i.test(text),'pending-content')
    return pin(rel,bytes,pending.get(key))
  }
  check(ext==='.zip' || !bytes.subarray(0,4).equals(zipMagic),'disguised-zip')
  if (ext==='.zip') {
    inspectZip(bytes,(name,data) => scanText(name,data,known))
    check(known,'unreviewed-download')
    return pin(rel,bytes,'legacy-kit-zip')
  }
  if (ext==='.png') {
    if (reviewPng(bytes)) {
      check(known,'image-review')
      return pin(rel,bytes,'legacy-image')
    }
  } else if (ext==='.webp') {
    scanWebp(bytes)
  } else if (ext==='.jpg' || ext==='.jpeg') {
    check(bytes.readUInt16BE(0)===0xffd8 && bytes.readUInt16BE(bytes.length-2)===0xffd9
      && !/Exif\x00\x00|http:\/\/ns\.adobe\.com\/xap\/|workflow\x00|prompt\x00/i.test(bytes.toString('latin1')),'image-review')
  } else if (['.wav','.mp4','.m4a','.ico','.woff','.woff2','.ttf'].includes(ext)) {
    const magic = {'.wav':'52494646','.mp4':'66747970','.m4a':'66747970','.ico':'00000100','.woff':'774f4646','.woff2':'774f4632','.ttf':'00010000'}
    const start=(ext==='.mp4' || ext==='.m4a') ? 4 : 0
    check(bytes.toString('hex',start,start+4)===magic[ext],'binary-type')
  } else {
    check(rel==='CNAME' || /^\.(?:[cm]?js|css|html?|svg|xml|txt|json|md|yml|py|bat)$/.test(ext),'unsupported-type')
    scanText(rel,bytes,known)
    if (script.test(rel)) return pin(rel,bytes,'legacy-kit-script')
    if (ext==='.json' && !liveStatus.has(rel)) return pin(rel,bytes,'public-data')
  }
  return null
}

function inventory(root,observe) {
  const files=[], exceptions=[], seen=new Set()
  let blocked=0
  check(fs.lstatSync(root).isDirectory(),'build-directory')
  function visit(dir) {
    for (const name of fs.readdirSync(dir)) {
      const file=path.join(dir,name)
      const rel=path.relative(root,file).split(path.sep).join('/')
      const stat=fs.lstatSync(file)
      if (stat.isDirectory()) { visit(file); continue }
      const key=rel.normalize('NFC').toLowerCase()
      try {
        check(stat.isFile() && !seen.has(key),'invalid-entry')
        seen.add(key)
        check(stat.size<=128*1024*1024,'oversized-file')
        const entry=classify(rel,fs.readFileSync(file))
        files.push(rel)
        if (entry) exceptions.push(entry)
      } catch (err) {
        blocked++
        observe(rel,err.cause || 'invalid-format')
      }
    }
  }
  visit(root)
  check(files.length+blocked>0,'empty-build')
  exceptions.sort((a,b) => a.path<b.path ? -1 : a.path>b.path ? 1 : 0)
  return {blocked, policy:{version:1, files:files.sort(), exceptions}}
}

// Candidate generation is separate from enforcement and never replaces a policy.
export function candidate(root,observe=()=>{}) {
  const result=inventory(root,observe)
  check(!result.blocked,'unsafe-candidate')
  return result.policy
}

export function inspect(root,policy,observe=()=>{}) {
  const current=inventory(root,observe)
  const {files,exceptions}=current.policy
  check(policy?.version===1 && Array.isArray(policy.files) && Array.isArray(policy.exceptions),'policy')
  let blocked=current.blocked
  if (JSON.stringify(files)!==JSON.stringify(policy.files)) blocked++
  if (JSON.stringify(exceptions)!==JSON.stringify(policy.exceptions)) blocked++
  return {files:files.length, blocked, legacy:exceptions.filter(x=>x.reason.startsWith('legacy-')).length}
}

const scriptPath=fileURLToPath(import.meta.url)
if (process.argv[1] && path.resolve(process.argv[1])===scriptPath) {
  const folder=path.dirname(scriptPath), root=path.resolve('dist')
  try {
    const option=process.argv[2]
    check(process.argv.length<=3 && [undefined,'--candidate','--strict'].includes(option),'usage')
    if (option==='--candidate') {
      const reviewed=candidate(root)
      fs.writeFileSync(path.join(folder,'publication.candidate.json'),JSON.stringify(reviewed,null,2)+'\n',{flag:'wx'})
      console.log('Candidate only. Review required.',{files:reviewed.files.length,pins:reviewed.exceptions.length})
    } else {
      const policy=JSON.parse(fs.readFileSync(path.join(folder,'publication-policy.json'),'utf8'))
      const result=inspect(root,policy)
      if (result.legacy) console.warn('::warning::Previously published items awaiting owner review: '+result.legacy)
      console.log('Release check',result)
      if (result.blocked || (option==='--strict' && result.legacy)) process.exitCode=1
    }
  } catch {
    console.error('::error::Release check failed. Inspect local build and review policy.')
    process.exitCode=1
  }
}
