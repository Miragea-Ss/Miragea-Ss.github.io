// Deployment boundary. Read only. No file names or contents in CI logs.
import fs from 'node:fs'
import path from 'node:path'
import { createHash } from 'node:crypto'
import { fileURLToPath } from 'node:url'

const previous = new Set([
  // SHA-256(path + NUL + bytes), fixed at review. Windows text checkouts use CRLF.
  '6365b6250fb9b67565bb2ac3097b1d197cf5551e4477758a0623db3755c05ff9',
  'ef67c01d579229e40ef190b9a70e09148b59a4f5ca68b511119712b0955e6750',
  'da418c4e0fd4d2ec9cb5ea47600e1903172088e5249aa5aeeedc1ee340b43d6a',
  '77d9b7f05dd3d9a70d4ef3381bf920fea7530a454645cd41e0bdbacd937c7308',
  '7aa8d3d992d5fc84e391e10a050b22e4bf0d0cfe7e251bf1cb6a6f61922963ae',
  '7145ebc2e6086a040c8352c492620835fee31e4e391c1a4a3a661def1001f2c7',
  '8008089aeef5f3c28d74b40278b202427bf76fb4d320b6510f083d7bf9edc5ab',
  '0b69d21d9c1e75242e122d611f7efd0b8b1c4128676b4b1efad25e670b71f5a8',
  '692e75b81d4c7f21fa654250a8c15002503cb3db49e060d14db4b3b4e7f48932',
  process.platform === 'win32' ? '1e97a0c218c7e55421dad0c7dae858b21d26522a026085e51dcce83fb2a40886' : 'ec1b10793b04f1255fdb52824fe5bbe7f7143e698c7234a77b4afe2de9a5f318',
  process.platform === 'win32' ? '477a646fadb1238dad17accf16f41f62f1f80061c31cd0a0e0c8f7b535f6b534' : '003e54f6067e56dd0b35a486d37a2fe4104ffe1b250f7c1115d35bdf1db1ea97',
  process.platform === 'win32' ? '020213c0d5f29b884781ee19b2dce3ef176d4a6f6c46621e9f2fc8d7e6d0cfb4' : '1f242ae2d29e66fd4073344e5ab6aef88bd1fd52eb44ff2726dcec37255185df',
  'a79bf67ec9c25bbb10b186f459d3d8d6e02afeddf598ed74175030d91067f07b',
  'ce950bc916b6169a9101f7f2cdf553f317bfe493e9abad3e8ee8cf96b47ac7bc',
  '1b4556e03b32ec0cddf12a0289f5d8406fbc7864f12b2bfebf9a191d39649b0c',
  process.platform === 'win32' ? '5514e1f0b0d775be004b2851e25d2ca65900eb011b04c10a0b541089d47dbf75' : '67d0a9606961c71a5f69f3edbeabd97e71c044fc6c981eeee2c6dbd9a9c18d2a',
  process.platform === 'win32' ? 'ffdf362d9c78b7ae6b77347d2e8eb11a7e4ff2db893020ffe38ce0a5f65bde4b' : '62833ff055468baf1095bcfdc9f512c82e46e356f6bbf16121e4d6a581f6d791',
  process.platform === 'win32' ? 'ace83948df8ae7a67a2316bb1826879c616faf071ca024f2f6f851f608610be1' : '68661109fa2d33c9e002c7b959c6cb794324b5d8ed857052209b1b92c710c9ae',
  process.platform === 'win32' ? '66a3b6179aede3db8b520960a791d8ad0a3b9b9c74f144b8df30472bc5ebc236' : 'e04bfb6abfbfd754606776197c38b31e6f9925af218dc4120d66345948f9e31b',
  process.platform === 'win32' ? 'ac3781bf61e5bd75ee1209127c2e4be5745557f7301eec157f1e365c795763a6' : 'ec0f8f53e6d6fabfbd5d93b2225806b469508cad59e64a95fa595b5bb22b12ac',
  process.platform === 'win32' ? '8788a20a865233ddba50d7d437a10e73571c01da2abb4b339dfbb6bafb15db84' : 'd7c31000c2d85587a085d72f3072ddf7bc8a61957d67edad38d6581648bfd462',
])
function signature(rel, data) {
  return createHash('sha256').update(rel).update('\0').update(data).digest('hex')
}
function privatePng(data) {
  if (data.length < 8 || data.toString('hex',0,8) !== '89504e470d0a1a0a') return true
  for (let i=8; i+12<=data.length;) {
    const len=data.readUInt32BE(i), type=data.toString('ascii',i+4,i+8), end=i+12+len
    if (end>data.length) return true
    if (['iTXt','tEXt','zTXt'].includes(type)) {
      const text=data.subarray(i+8,end-4), sep=text.indexOf(0)
      if (sep<0 || /^(prompt|workflow|parameters)$/i.test(text.toString('latin1',0,sep).trim())) return true
    }
    if (type==='IEND') return len!==0 || end!==data.length
    i=end
  }
  return true
}
export function inspect(root, observe = () => {}) {
  const result={ files:0, blocked:0, legacy:0 }
  if (!fs.lstatSync(root).isDirectory()) throw Error('Expected a build directory')
  function visit(dir) {
    for (const name of fs.readdirSync(dir)) {
      const file=path.join(dir,name)
      const rel=path.relative(root,file).split(path.sep).join('/')
      const stat=fs.lstatSync(file)
      if (stat.isSymbolicLink()) {result.blocked++;continue}
      if (stat.isDirectory()) {visit(file);continue}
      if (!stat.isFile()) {result.blocked++;continue}
      result.files++
      let issue
      if (/(^|\/)(?:\.git|\.env[^/]*|(?:skill|agents|handoff|local|link_status|mvp_checklist)\.md|[^/]*\.(?:map|py|bat|pem|key|bak)|[^/]*#|Miragea-IP-Vault|Design-DNA|Original-Assets|Prompt-History|Design-Evolution|Copyright-Evidence|Publication-(?:History|Records)|License-Registry|SHA256-MANIFEST[^/]*)(?:\/|$)/i.test(rel)) issue='private-file'
      else if (/\.png$/i.test(name) && privatePng(fs.readFileSync(file))) issue='image-review'
      else if (/\.(?:[cm]?js|css|html?|svg|xml|txt|json|md|ts|jsx|tsx)$/i.test(name)) {
        const text=fs.readFileSync(file,'utf8')
        if (/sourceMappingURL\s*=/i.test(text)) issue='source-map'
        else if (/-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----|(?:sk|rk)_(?:live|test)_[A-Za-z0-9]{16,}|github_pat_[A-Za-z0-9_]{48,}/.test(text)) issue='credential-review'
      }
      if (issue) {
        const key=signature(rel,fs.readFileSync(file))
        observe(key,issue)
        if (previous.has(key)) result.legacy++
        else result.blocked++
      }
    }
  }
  visit(root)
  if (!result.files) throw Error('Empty build')
  return result
}
if (process.argv[1] && path.resolve(process.argv[1])===fileURLToPath(import.meta.url)) {
  const result=inspect(path.resolve('dist'))
  if(result.legacy) console.warn('::warning::Previously published items awaiting owner review: '+result.legacy)
  console.log('Release check', result)
  if(result.blocked) process.exitCode=1
}
