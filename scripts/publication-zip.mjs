// Only the small, single-disk, non-encrypted download format used on this site.
// Inspect in memory. Never create files or execute entries.
import { crc32, inflateRawSync } from 'node:zlib'

const MiB = 1024 * 1024
function requireZip(condition) {
  if (!condition) throw Error('Invalid or unsupported download')
}

export function inspectZip(b, inspectEntry) {
  const u16 = n => b.readUInt16LE(n)
  const u32 = n => b.readUInt32LE(n)
  const end = b.length - 22
  requireZip(end > 0 && b.length <= 16 * MiB && u32(end) === 0x06054b50)
  requireZip(u32(end+4) === 0 && u16(end+20) === 0)
  const count = u16(end+10)
  let central = u32(end+16), local = 0, total = 0
  const boundary = central
  requireZip(count > 0 && count <= 128 && u16(end+8) === count)
  requireZip(central + u32(end+12) === end)
  const names = new Set()
  for (let i=0; i<count; i++) {
    requireZip(central + 46 <= end && u32(central) === 0x02014b50)
    requireZip(u16(central+34) === 0 && u32(central+42) === local)
    const flags = u16(central+8), method = u16(central+10)
    const size = u32(central+24), packed = u32(central+20)
    const nameSize = u16(central+28), mode = u16(central+40) & 0xf000
    requireZip((flags & ~0x800) === 0 && (method === 0 || method === 8))
    requireZip((mode === 0 || mode === 0x8000) && !(u32(central+38) & 0x10))
    requireZip(size <= 8*MiB && (total += size) <= 32*MiB && size <= packed*100)
    // Reject extra fields (including alternate path records), comments and descriptors.
    requireZip(nameSize > 0 && nameSize <= 240 && u32(central+30) === 0)
    requireZip(local + 30 <= boundary && u32(local) === 0x04034b50)
    requireZip(b.subarray(central+6,central+30).equals(b.subarray(local+4,local+28)))
    requireZip(u16(local+28) === 0)
    const start = local + 30 + nameSize
    requireZip(start + packed <= boundary && central + 46 + nameSize <= end)
    const raw = b.subarray(local+30,start)
    requireZip(raw.equals(b.subarray(central+46,central+46+nameSize)))
    const name = raw.toString('utf8')
    requireZip(/^[\w. -]+(?:\/[\w. -]+){0,3}$/.test(name))
    requireZip(!name.split('/').some(x => x.startsWith('.') || /[. ]$/.test(x)))
    requireZip(!names.has(name.toLowerCase()))
    names.add(name.toLowerCase())
    requireZip(/\.(?:txt|json|html|bat|py)$/i.test(name))
    const payload = b.subarray(start,start+packed)
    let content = payload
    if (method === 8) {
      const {buffer,engine} = inflateRawSync(payload,{maxOutputLength:Math.max(1,size),info:true})
      requireZip(engine.bytesWritten === packed)
      content = buffer
    }
    requireZip(content.length === size && crc32(content) === u32(central+16))
    requireZip(!content.includes(0) && !content.includes(Buffer.from('504b0304','hex')))
    inspectEntry(name,content)
    local = start + packed
    central += 46 + nameSize
  }
  requireZip(central === end && local === boundary)
  return count
}
