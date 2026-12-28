import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { crc32, deflateRawSync, deflateSync } from 'node:zlib'
import { candidate, inspect } from './check-publication.mjs'
import { inspectZip } from './publication-zip.mjs'

// All fixtures are synthetic. Use a fresh, private test root for every group.
function fixture(t) {
  const dir=fs.mkdtempSync(path.join(process.cwd(),'.publication-test-'))
  t.after(() => fs.rmSync(dir,{recursive:true}))
  function write(name, data) {
    const file=path.join(dir,name)
    fs.mkdirSync(path.dirname(file),{recursive:true})
    fs.writeFileSync(file,data)
  }
  write('dist/index.html','<!doctype html>')
  return {dir,root:path.join(dir,'dist'),write}
}
function pack(name,text,deflate=false) {
  const key=Buffer.from(name), body=Buffer.from(text)
  const payload=deflate ? deflateRawSync(body) : body
  const local=Buffer.alloc(30), central=Buffer.alloc(46), end=Buffer.alloc(22)
  local.writeUInt32LE(0x04034b50)
  local.writeUInt16LE(20,4)
  local.writeUInt16LE(deflate?8:0,8)
  local.writeUInt32LE(crc32(body),14)
  local.writeUInt32LE(payload.length,18)
  local.writeUInt32LE(body.length,22)
  local.writeUInt16LE(key.length,26)
  central.writeUInt32LE(0x02014b50)
  local.copy(central,6,4,28)
  end.writeUInt32LE(0x06054b50)
  end.writeUInt16LE(1,8)
  end.writeUInt16LE(1,10)
  end.writeUInt32LE(central.length+key.length,12)
  end.writeUInt32LE(30+key.length+payload.length,16)
  return Buffer.concat([local,key,payload,central,key,end])
}

test('enforces reviewed paths including missing files, no prefix or glob approval',t=>{
  const {root,write}=fixture(t)
  const approved=candidate(root)
  assert.deepEqual(inspect(root,approved),{files:1,blocked:0,legacy:0})
  write('dist/extra/index.html','new')
  assert.ok(inspect(root,approved).blocked)
  fs.unlinkSync(path.join(root,'index.html'))
  assert.ok(inspect(root,approved).blocked)
  assert.throws(()=>inspect(root,{}))
})

test('public JSON change and stale pins require review even on the same path',t=>{
  const {root,write}=fixture(t)
  write('dist/free/sample.json','{"sample":1}\r\n')
  const approved=candidate(root)
  assert.equal(approved.exceptions.length,1)
  write('dist/free/sample.json','{"sample":1}\n')
  assert.equal(inspect(root,approved).blocked,0)
  write('dist/free/sample.json','{"sample":2}\n')
  assert.ok(inspect(root,approved).blocked)
  assert.ok(inspect(root,{...approved,exceptions:[]}).blocked)
})

test('live status may update but cannot carry private workflow fields',t=>{
  const {root,write}=fixture(t)
  const name='dist/eliora/atelier/data/agents/status.json'
  write(name,'{"count":0}')
  const policy=candidate(root)
  write(name,'{"count":1}')
  assert.equal(inspect(root,policy).blocked,0)
  write(name,'{"nested":{"work\\u0066low":{}}}')
  assert.ok(inspect(root,policy).blocked)
})

test('new and relocated scripts, internal assets and maps cannot be nominated',t=>{
  const {root,write}=fixture(t)
  for (const name of ['secret.py','a/run.BAT','start.bat','p/app.js.map','.env.local',
    'a/SKILL.md','x/AGENTS.md','local.md','a/handoff.md','Miragea-IP-Vault/a.txt',
    'MIRAGEA-SOVEREIGN-VAULT/index.html','Prompt-History/w.json','Original-Assets/test.txt',
    'a/.git/config','Publication-Records/p.txt','SHA256-MANIFEST.txt','private.pem','old.html#']) {
    write('dist/'+name,'{}')
    assert.throws(()=>candidate(root))
    fs.unlinkSync(path.join(root,name))
  }
})

test('scans approved paths for private content and malformed or renamed payloads',t=>{
  const {root,write}=fixture(t)
  const approved=candidate(root)
  for (const data of ['//# sourceMappingURL=data:application/json;base64,AAAA',
    '/*# sourceMappingURL=file.map */','X:\\Users\\Example\\source',
    '\\\\Diskstation\\Projects\\internal','file:///home/demo/internal',
    'sk_'+'live_'+'X'.repeat(24),'ghp'+'_'+'Z'.repeat(36),
    '-----BEGIN '+'EC PRIVATE KEY-----','client_secret='+'"'+ 'a'.repeat(18)+'"',
    Buffer.from([255,0xfe]),pack('note.txt','sample')]) {
    write('dist/index.html',data)
    assert.throws(()=>candidate(root))
    assert.ok(inspect(root,approved).blocked)
  }
})

test('truncated media, disguised JSON source map and unsupported archive fail closed',t=>{
  const {root,write}=fixture(t)
  for(const [name,data] of [['image.png','bad'],['sky.jpg','bad'],['x.webp','bad'],
    ['x.mp4',''],['data.json','{"version":3,"sources":[],"mappings":"XYZ"}'],
    ['data.json','{"x":\u0000}'],['test.zip',pack('hello.txt','hi')]]) {
    write('dist/'+name,data)
    assert.throws(()=>candidate(root))
    fs.unlinkSync(path.join(root,name))
  }
})

test('PNG with valid CRC loses eligibility when a workflow chunk is added',t=>{
  const {root,write}=fixture(t)
  function chunk(type,data){
    const b=Buffer.alloc(data.length+12)
    b.writeUInt32BE(data.length)
    b.write(type,4)
    data.copy(b,8)
    b.writeUInt32BE(crc32(b.subarray(4,-4)),b.length-4)
    return b
  }
  const header=Buffer.from('89504e470d0a1a0a','hex')
  const ihdr=chunk('IHDR',Buffer.from('00000001000000010800000000','hex'))
  const idat=chunk('IDAT',deflateSync(Buffer.from([0,0])))
  const end=chunk('IEND',Buffer.alloc(0))
  write('dist/a.png',Buffer.concat([header,ihdr,idat,end]))
  const policy=candidate(root)
  assert.equal(inspect(root,policy).blocked,0)
  const metadata=chunk('tEXt',Buffer.from('workflow\0{}'))
  write('dist/a.png',Buffer.concat([header,ihdr,metadata,idat,end]))
  assert.ok(inspect(root,policy).blocked)
  assert.throws(()=>candidate(root))
})

test('historical exception is bound to exact path and bytes and retires on removal',t=>{
  const {root,write}=fixture(t)
  const name='dist/videos/vision.mp4'
  write(name,Buffer.alloc(0))
  const policy=candidate(root)
  assert.deepEqual(inspect(root,policy),{files:2,blocked:0,legacy:1})
  write(name,'changed')
  assert.throws(()=>candidate(root))
  fs.unlinkSync(path.join(root,'videos/vision.mp4'))
  assert.ok(inspect(root,policy).blocked)
  assert.equal(candidate(root).exceptions.length,0)
  write('dist/videos/other.mp4',Buffer.alloc(0))
  assert.throws(()=>candidate(root))
})

test('ZIP reads stored and deflated content without extraction',()=>{
  for(const deflate of [true,false]){
    let hits=0
    assert.equal(inspectZip(pack('docs/license.txt','abc',deflate),(name,data)=>{
      assert.equal(name,'docs/license.txt')
      assert.equal(data.toString(),'abc')
      hits++
    }),1)
    assert.equal(hits,1)
  }
})

test('ZIP rejects traversal, deep paths, nested archives, binary payloads and excessive ratio',()=>{
  for(const name of ['../file.txt','a/../x.txt','/etc/a.txt','C:/demo.txt','a\\file.txt',
    'a/b/c/d/e.txt','kit.zip','payload.exe','script.ps1','.env.txt']){
    assert.throws(()=>inspectZip(pack(name,'abc'),()=>{}))
  }
  assert.throws(()=>inspectZip(pack('a.txt',pack('b.txt','data')),()=>{}))
  assert.throws(()=>inspectZip(pack('a.txt','0'.repeat(200000),true),()=>{}))
  assert.throws(()=>inspectZip(pack('a.txt',Buffer.alloc(8*1024*1024+1)),()=>{}))
})

test('ZIP rejects inconsistent directory, CRC, link, encryption and altered names',()=>{
  const original=pack('a.txt','hey')
  const central=38
  for(const index of [0,6,14,18,22,30,35,central+42,central+46,original.length-4]) {
    const modified=Buffer.from(original)
    modified[index]^=1
    assert.throws(()=>inspectZip(modified,()=>{}))
  }
  const link=Buffer.from(original)
  link.writeUInt16LE(0xa000,central+40)
  assert.throws(()=>inspectZip(link,()=>{}))
  const encrypted=Buffer.from(original)
  encrypted[6]=encrypted[central+8]=1
  assert.throws(()=>inspectZip(encrypted,()=>{}))
})

test('empty builds and non-file entries (simulated symlink stat) are rejected',t=>{
  const {root,dir}=fixture(t)
  const empty=path.join(dir,'empty')
  fs.mkdirSync(empty)
  assert.throws(()=>candidate(empty))
  const lstat=fs.lstatSync
  t.mock.method(fs,'lstatSync',file=>file===root ? lstat(file) : {
    isDirectory:()=>false, isFile:()=>false, isSymbolicLink:()=>true
  })
  assert.throws(()=>candidate(root))
})

test('CLI cannot silently enroll, overwrite or log a private path or payload',t=>{
  const {dir,write}=fixture(t)
  for(const name of ['check-publication.mjs','publication-zip.mjs']){
    write('scripts/'+name,fs.readFileSync(new URL(name,import.meta.url)))
  }
  const run=(...args)=>spawnSync(process.execPath,['scripts/check-publication.mjs',...args],{cwd:dir,encoding:'utf8'})
  assert.equal(run().status,1)
  assert.equal(run('--candidate').status,0)
  assert.equal(run('--candidate').status,1)
  assert.equal(run().status,1)
  fs.renameSync(path.join(dir,'scripts/publication.candidate.json'),path.join(dir,'scripts/publication-policy.json'))
  assert.equal(run().status,0)
  assert.equal(run('--strict').status,0)
  write('dist/private-marker.txt','payload-marker'+'\n//# sourceMappingURL=x')
  const rejected=run()
  assert.equal(rejected.status,1)
  assert.doesNotMatch(rejected.stdout+rejected.stderr,/private-marker|payload-marker/)
})

test('M4A audio passes with ftyp container header and fails closed when truncated', t => {
  const { root, write } = fixture(t)
  write('dist/music/sample.m4a', Buffer.concat([Buffer.from('00000018667479704d344120', 'hex'), Buffer.alloc(16)]))
  const policy = candidate(root)
  assert.equal(inspect(root, policy).blocked, 0)
  write('dist/music/bad.m4a', Buffer.from('not-m4a'))
  assert.throws(() => candidate(root))
})
