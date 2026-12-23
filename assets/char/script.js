const $ = id => document.getElementById(id);
const view = bytes => new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
const text = (bytes, start, length) => String.fromCharCode(...bytes.subarray(start, start + length));
const need = (condition, message) => {
    if (!condition) throw new Error(message);
};
const align = (value, boundary) => Math.ceil(value / boundary) * boundary;
const MAX_FILE_SIZE = 128 * 1024 * 1024;
const MAX_XP = 0xffffffff;
const LEVEL_OFFSET = 58;
const XP_OFFSET = 62;
const FOG_HEADER_SIZE = 13;
const FOG_GRID_SIZE = 1280 * 1280;
const EXPECTED = {
    character_data: [266, 4],
    player_character: [265, 6],
    player_knowledge: [271, 100],
    fogofwar: [272, 1]
};
const FOG_ACTIONS = {
    keep: 'keep fog unchanged',
    reveal: 'reveal the map',
    reset: 'reset fog to the original default values'
};
const utf8 = new TextDecoder('utf-8', { fatal: true });
const encoder = new TextEncoder();

let loaded = null;

function checksumEngine() {
    need(globalThis.hashwasm && typeof hashwasm.xxhash3 === 'function',
        'The checksum library did not load. Check your connection and reload this page.');
    return async bytes => parseInt((await hashwasm.xxhash3(bytes)).slice(-8), 16) >>> 0;
}

async function unpackZstd(frame) {
    if (typeof DecompressionStream === 'function') {
        try {
            const stream = new Blob([frame]).stream().pipeThrough(new DecompressionStream('zstd'));
            return new Uint8Array(await new Response(stream).arrayBuffer());
        } catch {
            // Fall through to the local decoder module for browsers without Zstandard support.
        }
    }
    try {
        const { decompress } = await import('https://cdn.jsdelivr.net/npm/fzstd@0.1.1/+esm');
        need(typeof decompress === 'function', 'The Zstandard decoder did not load correctly.');
        return decompress(frame);
    } catch (error) {
        throw new Error(`Could not decode this save's Zstandard data. ${error.message}`);
    }
}

async function parseContainer(bytes, checksum) {
    const v = view(bytes);
    const u32 = offset => v.getUint32(offset, true);
    need(bytes.length >= 48 && text(bytes, 0, 4) === 'SV2C', 'This is not an SV2C character save.');
    need(v.getUint16(4, true) === 2 && v.getUint16(6, true) === 48,
        'This save header version is not supported.');
    need(u32(8) === bytes.length, 'The file length does not match its header.');

    const table = 40 + u32(40);
    const count = u32(44);
    need(count >= 1 && count <= 1024 && table >= 48 &&
        table + count * 20 <= bytes.length, 'The section directory is invalid.');

    const names = new Set();
    const sections = [];
    let nameAt = table + count * 20;
    for (let i = 0; i < count; i++) {
        const p = table + i * 20;
        const [relativeName, nameLength, offset, length, storedChecksum] =
            [0, 4, 8, 12, 16].map(delta => u32(p + delta));
        need(p + relativeName === nameAt && nameLength >= 1 && nameLength <= 64 &&
            nameAt + nameLength <= bytes.length, 'A section name is out of bounds.');
        const name = text(bytes, nameAt, nameLength);
        nameAt += nameLength;
        need(/^[a-z0-9_]+$/.test(name) && !names.has(name), 'A section name is invalid or duplicated.');
        names.add(name);
        need(offset >= 48 && length >= 14 && offset + length <= table,
            `Section ${name} is out of bounds.`);
        const data = bytes.subarray(offset, offset + length);
        need(text(data, 0, 4) === 'S2BH' && view(data).getUint32(4, true) === 2,
            `Section ${name} has an unsupported signature.`);
        need(await checksum(data) === storedChecksum, `Section ${name} failed its checksum.`);
        sections.push({
            name,
            kind: view(data).getUint16(8, true),
            version: view(data).getUint32(10, true),
            offset,
            length,
            storedChecksum,
            data
        });
    }
    need(nameAt === bytes.length, 'Unexpected data follows the section directory.');

    let end = 48;
    for (const section of [...sections].sort((a, b) => a.offset - b.offset)) {
        need(section.offset >= end && bytes.subarray(end, section.offset).every(byte => byte === 0),
            'Save sections overlap or contain unexpected padding.');
        end = section.offset + section.length;
    }
    // Preserve opaque trailing bytes found in edited saves.
    const trailer = bytes.slice(end, table);

    for (const [name, [kind, version]] of Object.entries(EXPECTED)) {
        const section = sections.find(item => item.name === name);
        need(section && section.kind === kind && section.version === version,
            `This save does not use the supported ${name} layout.`);
    }
    return { bytes, table, sections, trailer };
}

async function readCharacterName(save) {
    const section = save.sections.find(item => item.name === 'character_data');
    const payload = await unpackZstd(section.data.subarray(14));
    need(payload.length >= 9 && payload[4] === 0x28,
        'The character name field is not in the expected location.');
    const length = view(payload).getUint32(5, true);
    const end = 9 + length;
    need(length > 0 && end <= payload.length, 'The character name field is out of bounds.');
    const name = utf8.decode(payload.subarray(9, end));
    return { payload, name, valueStart: 9, valueEnd: end };
}

async function readPlayerStats(save) {
    const section = save.sections.find(item => item.name === 'player_character');
    const payload = await unpackZstd(section.data.subarray(14));
    need(payload.length >= XP_OFFSET + 4, 'The player data is too short to contain level and XP.');
    const stats = view(payload);
    const level = stats.getUint32(LEVEL_OFFSET, true);
    const xp = stats.getUint32(XP_OFFSET, true);
    need(level >= 1 && level <= 50, 'The character level field is outside the supported 1–50 range.');
    return { payload, level, xp };
}

async function readFog(save) {
    const section = save.sections.find(item => item.name === 'fogofwar');
    const payload = await unpackZstd(section.data.subarray(14));
    need(payload.length === FOG_HEADER_SIZE + FOG_GRID_SIZE &&
        text(payload, 8, 4) === 'FGOW' && payload[12] === 2,
    'This fog data has an unsupported format.');
    return { payload, section };
}

async function loadDefaultFog(header) {
    const response = await fetch(new URL('./fog-default.zst', import.meta.url));
    need(response.ok, `Could not load the default fog template (${response.status}).`);
    const payload = await unpackZstd(new Uint8Array(await response.arrayBuffer()));
    need(payload.length === FOG_HEADER_SIZE + FOG_GRID_SIZE &&
        text(payload, 8, 4) === 'FGOW' && payload[12] === 2,
    'The default fog template has an unsupported format.');
    need(equalBytes(payload.subarray(0, FOG_HEADER_SIZE), header),
        'The default fog template does not match this save version.');
    return payload;
}

function packRawZstd(bytes) {
    const header = new Uint8Array(13);
    header.set([0x28, 0xb5, 0x2f, 0xfd, 0xe0]);
    view(header).setBigUint64(5, BigInt(bytes.length), true);
    const parts = [header];
    const blockSize = 128 * 1024;
    for (let offset = 0; offset < bytes.length; offset += blockSize) {
        const block = bytes.subarray(offset, Math.min(offset + blockSize, bytes.length));
        const isLast = offset + block.length === bytes.length;
        const blockHeader = block.length * 8 + (isLast ? 1 : 0);
        parts.push(Uint8Array.of(blockHeader & 255, blockHeader >>> 8 & 255, blockHeader >>> 16 & 255), block);
    }
    const output = new Uint8Array(parts.reduce((length, part) => length + part.length, 0));
    let offset = 0;
    for (const part of parts) {
        output.set(part, offset);
        offset += part.length;
    }
    return output;
}

function replaceCompressedSection(section, payload) {
    const frame = packRawZstd(payload);
    const sectionData = new Uint8Array(14 + frame.length);
    sectionData.set(section.data.subarray(0, 14));
    sectionData.set(frame, 14);
    return sectionData;
}

async function editCharacter(save, changes, checksum) {
    const oldName = await readCharacterName(save);
    const oldStats = await readPlayerStats(save);
    const oldFog = await readFog(save);
    const updates = new Map();
    const encodedName = encoder.encode(changes.name);
    need(utf8.decode(encodedName) === changes.name && [...changes.name].length >= 1 &&
        [...changes.name].length <= 15, 'Enter a valid character name containing 1–15 characters.');
    need(Number.isInteger(changes.level) && changes.level >= 1 && changes.level <= 50,
        'Character level must be an integer from 1 to 50.');
    need(Number.isInteger(changes.xp) && changes.xp >= 0 && changes.xp <= MAX_XP,
        'XP must be a whole number from 0 to 4,294,967,295.');

    if (changes.name !== oldName.name) {
        const payload = new Uint8Array(9 + encodedName.length + oldName.payload.length - oldName.valueEnd);
        payload.set(oldName.payload.subarray(0, 5));
        view(payload).setUint32(5, encodedName.length, true);
        payload.set(encodedName, 9);
        payload.set(oldName.payload.subarray(oldName.valueEnd), 9 + encodedName.length);
        const section = save.sections.find(item => item.name === 'character_data');
        updates.set(section.name, replaceCompressedSection(section, payload));
    }

    if (changes.level !== oldStats.level || changes.xp !== oldStats.xp) {
        const payload = oldStats.payload.slice();
        const stats = view(payload);
        stats.setUint32(LEVEL_OFFSET, changes.level, true);
        stats.setUint32(XP_OFFSET, changes.xp, true);
        const section = save.sections.find(item => item.name === 'player_character');
        updates.set(section.name, replaceCompressedSection(section, payload));
    }

    need(['keep', 'reveal', 'reset'].includes(changes.fog), 'Choose a valid map fog option.');
    let expectedFog = oldFog.payload;
    if (changes.fog === 'reveal') {
        expectedFog = oldFog.payload.slice();
        expectedFog.fill(255, FOG_HEADER_SIZE);
    } else if (changes.fog === 'reset') {
        expectedFog = await loadDefaultFog(oldFog.payload.subarray(0, FOG_HEADER_SIZE));
    }
    if (changes.fog !== 'keep') {
        updates.set(oldFog.section.name, replaceCompressedSection(oldFog.section, expectedFog));
    }
    need(updates.size > 0, 'Make a change before downloading.');

    const output = await rebuildContainer(save, updates, checksum);
    const checked = await parseContainer(output, checksum);
    const checkedName = await readCharacterName(checked);
    const checkedStats = await readPlayerStats(checked);
    const checkedFog = await readFog(checked);
    need(checkedName.name === changes.name, 'The exported character name did not pass verification.');
    need(checkedStats.level === changes.level && checkedStats.xp === changes.xp,
        'The exported level or XP did not pass verification.');
    need(equalBytes(checkedFog.payload, expectedFog), 'The exported map fog did not pass verification.');
    for (const section of save.sections) {
        if (updates.has(section.name)) continue;
        const unchanged = checked.sections.find(item => item.name === section.name);
        need(unchanged && equalBytes(section.data, unchanged.data),
            `Verification failed: ${section.name} changed unexpectedly.`);
    }
    return output;
}

async function rebuildContainer(save, updates, checksum) {
    const sections = save.sections.map(section => ({
        ...section,
        data: updates.get(section.name) ?? section.data
    }));
    let cursor = 48;
    for (const section of [...sections].sort((a, b) => a.offset - b.offset)) {
        section.newOffset = cursor;
        cursor += section.data.length;
        section.newChecksum = updates.has(section.name) ? await checksum(section.data) : section.storedChecksum;
    }

    const trailer = save.trailer ?? new Uint8Array();
    const table = align(cursor + trailer.length, 16);
    const namesAt = table + sections.length * 20;
    const names = sections.map(section => encoder.encode(section.name));
    const outputLength = namesAt + names.reduce((sum, name) => sum + name.length, 0);
    need(outputLength <= MAX_FILE_SIZE, 'The edited save would exceed 128 MB.');
    const output = new Uint8Array(outputLength);
    output.set(save.bytes.subarray(0, 48));
    const v = view(output);
    v.setUint32(8, output.length, true);
    v.setUint32(40, table - 40, true);
    v.setUint32(44, sections.length, true);

    let dataAt = 48;
    for (const section of [...sections].sort((a, b) => a.offset - b.offset)) {
        output.set(section.data, dataAt);
        dataAt += section.data.length;
    }
    output.set(trailer, dataAt);
    let nameAt = namesAt;
    for (let i = 0; i < sections.length; i++) {
        const section = sections[i];
        const p = table + i * 20;
        const name = names[i];
        v.setUint32(p, nameAt - p, true);
        v.setUint32(p + 4, name.length, true);
        v.setUint32(p + 8, section.newOffset, true);
        v.setUint32(p + 12, section.data.length, true);
        v.setUint32(p + 16, section.newChecksum, true);
        output.set(name, nameAt);
        nameAt += name.length;
    }
    return output;
}

function equalBytes(a, b) {
    return a.length === b.length && a.every((byte, index) => byte === b[index]);
}

function renderSections(sections) {
    $('sections').replaceChildren(...sections.map(section => {
        const item = document.createElement('li');
        item.textContent = `${section.name} — type ${section.kind}, version ${section.version}, ${section.length} bytes`;
        return item;
    }));
}

function setMessage(message, error = false) {
    $('msg').textContent = message;
    $('msg').classList.toggle('error', error);
}

function updateButton() {
    if (!loaded) {
        $('download').disabled = true;
        return;
    }
    const level = Number($('level').value);
    const levelValid = Number.isInteger(level) && level >= 1 && level <= 50;
    const levelChanged = levelValid && level !== loaded.level;
    const resetXp = levelChanged && $('reset-xp').checked;
    const xp = resetXp ? 0 : Number($('xp').value);
    const xpValid = resetXp || (Number.isInteger(xp) && xp >= 0 && xp <= MAX_XP);
    const name = $('name').value.trim();
    const nameValid = [...name].length >= 1 && [...name].length <= 15;
    for (const [field, valid] of [['name', nameValid], ['level', levelValid], ['xp', xpValid]]) {
        if (valid) $(field).removeAttribute('aria-invalid');
        else $(field).setAttribute('aria-invalid', 'true');
    }
    $('reset-xp').disabled = !levelChanged;
    $('xp').disabled = resetXp;
    $('xp-hint').textContent = resetXp
        ? 'Changing level will export with 0 XP. Uncheck the option to set XP manually.'
        : 'XP is stored as a 32-bit whole number. Other player data is preserved unchanged.';
    $('download').disabled = !nameValid || !levelValid || !xpValid ||
        (name === loaded.name && level === loaded.level && xp === loaded.xp && $('fog').value === 'keep');
}

$('character-form').addEventListener('submit', event => event.preventDefault());

$('file').addEventListener('change', async event => {
    loaded = null;
    $('name').value = '';
    $('level').value = '';
    $('xp').value = '';
    $('name').disabled = true;
    $('level').disabled = true;
    $('xp').disabled = true;
    $('reset-xp').checked = true;
    $('reset-xp').disabled = true;
    $('download').disabled = true;
    $('save-info').hidden = true;
    for (const field of ['name', 'level', 'xp']) $(field).removeAttribute('aria-invalid');
    setMessage('');
    const file = event.target.files[0];
    if (!file) return;
    try {
        need(file.size <= MAX_FILE_SIZE, 'The file is over 128 MB.');
        const checksum = checksumEngine();
        const bytes = new Uint8Array(await file.arrayBuffer());
        const save = await parseContainer(bytes, checksum);
        const character = await readCharacterName(save);
        const stats = await readPlayerStats(save);
        loaded = { file, save, name: character.name, level: stats.level, xp: stats.xp, checksum };
        $('filename').textContent = `${file.name} (${file.size.toLocaleString()} bytes)`;
        $('current-name').textContent = character.name;
        $('current-level').textContent = stats.level;
        $('current-xp').textContent = stats.xp.toLocaleString();
        $('name').value = character.name;
        $('level').value = stats.level;
        $('xp').value = stats.xp;
        $('name').disabled = false;
        $('level').disabled = false;
        $('xp').disabled = false;
        $('save-info').hidden = false;
        renderSections(save.sections);
        setMessage(`Character save verified. Selected map fog action: ${FOG_ACTIONS[$('fog').value]}. Change the name, level, XP, or map fog to enable download.`);
        updateButton();
    } catch (error) {
        console.error(error);
        setMessage(error.message || 'Could not read this character save.', true);
    }
});

$('name').addEventListener('input', updateButton);
$('level').addEventListener('input', updateButton);
$('xp').addEventListener('input', updateButton);
$('reset-xp').addEventListener('change', updateButton);
$('fog').addEventListener('change', () => {
    updateButton();
    setMessage(`Selected map fog action: ${FOG_ACTIONS[$('fog').value]}.`);
});
$('download').addEventListener('click', async () => {
    if (!loaded) return;
    try {
        const level = Number($('level').value);
        const levelChanged = level !== loaded.level;
        const xp = levelChanged && $('reset-xp').checked ? 0 : Number($('xp').value);
        const changes = { name: $('name').value.trim(), level, xp, fog: $('fog').value };
        const data = await editCharacter(loaded.save, changes, loaded.checksum);
        const stem = loaded.file.name.replace(/\.ksd$/i, '');
        const link = Object.assign(document.createElement('a'), {
            href: URL.createObjectURL(new Blob([data])),
            download: `${stem}_EDITED.ksd`
        });
        link.click();
        setTimeout(() => URL.revokeObjectURL(link.href), 1000);
        setMessage(`Downloaded and verified: ${FOG_ACTIONS[changes.fog]}. Back up the original, then replace it with this file renamed to the original characterN.ksd filename before starting the game.`);
    } catch (error) {
        console.error(error);
        setMessage(error.message || 'Could not create the edited save. No download was created.', true);
    }
});
