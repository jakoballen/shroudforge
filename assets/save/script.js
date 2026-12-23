class SaveError extends Error { }
const need = (ok, why) => { if (!ok) throw new SaveError(why); };
const EMPTY = [0x28, 0xb5, 0x2f, 0xfd, 0x20, 8, 0x41, 0, 0, 10, 0, 0, 0, 0, 0, 0, 0]; // zstd raw block: version 10, 0 entries
const REQUIRED = { world_metadata: [0x0b, 3], miscellaneous: [0x01, 3], world_knowledge: [0x106, 100] }; // [type, version]
const view = d => new DataView(d.buffer, d.byteOffset, d.byteLength);
const hash = async b => {
    need(typeof hashwasm !== 'undefined', 'The checksum library did not load. Check your connection and reload the page.');
    return parseInt((await hashwasm.xxhash3(b)).slice(-8), 16);
};

// Walk the frame and block headers (does not decompress compressed blocks).
function checkKnowledge(b) {
    const bad = 'World Knowledge data is malformed or uses an unsupported encoding.';
    need(b.length >= 23 && view(b).getUint32(14, true) === 0xfd2fb528, bad);
    const fhd = b[18], width = { 0x20: 1, 0x60: 2, 0xa0: 4 }[fhd];
    need(width, bad);
    let p = 19, total = 0;
    for (let i = 0; i < width; i++) total += b[p++] * 256 ** i;
    if (width === 2) total += 256;
    need(total >= 8 && (total - 8) % 8 === 0, bad);
    for (let last = 0; !last;) {
        need(p + 3 <= b.length, bad);
        const h = b[p] | b[p + 1] << 8 | b[p + 2] << 16, type = h >> 1 & 3;
        last = h & 1;
        need(type !== 3, bad);
        p += 3 + (type === 1 ? 1 : h >>> 3);
    }
    need(p === b.length, bad);
}

async function parse(d) {
    const v = view(d), u32 = o => v.getUint32(o, true);
    const text = (o, n) => String.fromCharCode(...d.subarray(o, o + n));
    need(d.length >= 48 && text(0, 4) === 'SV2C', 'This is not an SV2C save file.');
    need(v.getUint16(4, true) === 2 && v.getUint16(6, true) === 48, 'Unsupported save header version or size.');
    need(u32(8) === d.length, 'File length does not match its header. The save may be truncated or padded.');
    need(u32(36) === 0, 'Unsupported value in the save header.');
    const table = 40 + u32(40), count = u32(44);
    need(count >= 1 && count <= 1024 && table >= 48 && table % 16 === 0 && table + count * 20 <= d.length,
        'The section directory is out of bounds.');
    const sections = new Map();
    let nameAt = table + count * 20;
    for (let i = 0; i < count; i++) {
        const p = table + i * 20;
        const [rel, len, off, size, sum] = [0, 4, 8, 12, 16].map(k => u32(p + k));
        need(p + rel === nameAt && len >= 1 && len <= 64 && nameAt + len <= d.length, 'A section name is out of bounds.');
        const name = text(nameAt, len);
        nameAt += len;
        need(/^[a-z0-9_]+$/.test(name), 'A section has an invalid name.');
        need(!sections.has(name), `Duplicate section: ${name}.`);
        need(off >= 48 && size >= 14 && off + size <= table, `Section ${name} is out of bounds.`);
        need(text(off, 4) === 'S2BH' && u32(off + 4) === 2, `Section ${name} has an unsupported signature.`);
        need(await hash(d.subarray(off, off + size)) === sum, `Checksum mismatch in ${name}. The save may be corrupted.`);
        sections.set(name, { p, off, size });
    }
    need(nameAt === d.length, 'Unexpected data after the section directory.');
    // Sections may not overlap; unused space (e.g. after an earlier reset) must be zero.
    let end = 48;
    const zero = (a, b) => d.subarray(a, b).every(x => x === 0);
    for (const [name, s] of [...sections].sort((a, b) => a[1].off - b[1].off)) {
        need(s.off >= end, `Section ${name} overlaps another section.`);
        need(zero(end, s.off), 'Unexpected data between sections.');
        end = s.off + s.size;
    }
    need(zero(end, table), 'Unexpected data before the section directory.');
    for (const [name, [type, version]] of Object.entries(REQUIRED)) {
        const s = sections.get(name);
        need(s, `Missing required section: ${name}.`);
        need(v.getUint16(s.off + 8, true) === type && u32(s.off + 10) === version, `Unsupported type or version for ${name}.`);
    }
    const meta = sections.get('world_metadata'), misc = sections.get('miscellaneous'), know = sections.get('world_knowledge');
    need(meta.size >= 126 && meta.size === 126 + u32(meta.off + 71), 'Unsupported world_metadata layout.');
    need(misc.size === 51, 'Unsupported miscellaneous layout.');
    checkKnowledge(d.subarray(know.off, know.off + know.size));
    return { sections, meta, misc, know };
}

// Re-reads the output from scratch and compares it with the untouched original.
async function verify(original, output, opts) {
    const a = await parse(original), b = await parse(output);
    need(original.length === output.length && a.sections.size === b.sections.size, 'Verification failed: file shape changed.');
    const allowed = new Uint8Array(original.length);
    const allow = (from, n) => allowed.fill(1, from, from + n);
    for (const [name, s] of a.sections) {
        const t = b.sections.get(name);
        need(t && t.off === s.off && t.p === s.p, `Verification failed: ${name} moved.`);
        need(t.size === s.size || (opts.know && name === 'world_knowledge'), `Verification failed: ${name} changed length.`);
    }
    if (opts.flame) {
        for (const [s, at] of [[b.meta, 67], [b.misc, 34]]) {
            need(output[s.off + at] === 1, 'Verification failed: Flame Altar was not set to 1.');
            allow(s.off + at, 1);
            allow(s.p + 16, 4);
        }
    }
    if (opts.know) {
        const k = b.know;
        need(k.size === 14 + EMPTY.length && EMPTY.every((x, i) => output[k.off + 14 + i] === x),
            'Verification failed: World Knowledge is not empty.');
        need(output.subarray(k.off + k.size, a.know.off + a.know.size).every(x => x === 0),
            'Verification failed: old World Knowledge data was not cleared.');
        allow(k.off + 14, Math.max(a.know.size, k.size) - 14);
        allow(k.p + 12, 8);
    }
    need(original.every((x, i) => allowed[i] || output[i] === x), 'Verification failed: unexpected bytes changed.');
}

async function patch(buf, opts) {
    const original = new Uint8Array(buf.slice(0)), d = original.slice(), v = view(d);
    const { meta, misc, know } = await parse(original);
    const notes = [];
    async function seal(s, size) {
        v.setUint32(s.p + 12, size, true);
        v.setUint32(s.p + 16, await hash(d.subarray(s.off, s.off + size)), true);
    }
    if (opts.flame) {
        // Flame Altar levels are stored as single bytes.
        const level = d[meta.off + 67], other = d[misc.off + 34];
        need(level >= 1 && level <= 11 && other >= 1 && other <= 11, 'Unexpected Flame Altar level; nothing changed.');
        need(level === other, 'Flame Altar records disagree; refusing to modify save.');
        d[meta.off + 67] = d[misc.off + 34] = 1;
        await seal(meta, meta.size);
        await seal(misc, misc.size);
        notes.push(`Flame Altar level ${level} → 1`);
    }
    if (opts.know) {
        need(know.size >= 14 + EMPTY.length, 'World Knowledge section is too small to replace safely.');
        d.fill(0, know.off + 14, know.off + know.size);
        d.set(EMPTY, know.off + 14);
        await seal(know, 14 + EMPTY.length);
        notes.push('world knowledge emptied');
    }
    await verify(original, d, opts);
    return { data: d, notes };
}
if (typeof document !== 'undefined') {
    document.getElementById('world-form').addEventListener('submit', event => event.preventDefault());
    document.getElementById('go').onclick = async () => {
        const $ = id => document.getElementById(id), file = $('file').files[0], msg = $('msg');
        if (!file) return msg.textContent = 'Choose a save file first.';
        try {
            const { data, notes } = await patch(await file.arrayBuffer(), { flame: $('flame').checked, know: $('know').checked });
            const a = document.createElement('a');
            a.href = URL.createObjectURL(new Blob([data])); a.download = file.name + "_NEW"; a.click();
            msg.textContent = 'Done: ' + (notes.join(', ') || 'no changes selected') + '.';
        } catch (e) {
            console.error(e);
            msg.textContent = 'Error: ' + (e instanceof SaveError ? e.message : 'Could not process this file. No download was created.');
        }
    };
}