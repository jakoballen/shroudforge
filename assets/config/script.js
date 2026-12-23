'use strict';
const $ = id => document.getElementById(id);
const el = (tag, props = {}, ...kids) => { const n = Object.assign(document.createElement(tag), props); n.append(...kids); return n; };
const MIN_NS = 60000000000;

// [key, label, type, default, a, b] — num: a=min b=max; select: a=options
const num = (k, l, d, min, max, step = 0.05) => ({ k, l, t: 'num', d, min, max, step });
const int = (k, l, d, min, max) => num(k, l, d, min, max, 1);
const mins = (k, l, d, min, max) => ({ ...int(k, l, d * MIN_NS, min, max), scale: MIN_NS, unit: ' min' });
const sel = (k, l, d, o) => ({ k, l, t: 'select', d, o: o.split(' ') });
const bool = (k, l, d) => ({ k, l, t: 'bool', d });
const text = (k, l, d) => ({ k, l, t: 'text', d });
const amounts = 'Few Normal Many Extreme';

const SECTIONS = [
  ['Server', false, [text('name', 'Server name', 'Enshrouded Server'), text('saveDirectory', 'Save folder', './savegame'),
    text('logDirectory', 'Log folder', './logs'), text('ip', 'IP address', '0.0.0.0'),
    { k: 'queryPort', l: 'Query port', t: 'port', d: 15637 }, int('slotCount', 'Player slots', 16, 1, 16),
    { k: 'tags', t: 'tags', d: [] }, sel('voiceChatMode', 'Voice range', 'Proximity', 'Proximity Global'),
    bool('enableVoiceChat', 'Voice chat', false), bool('enableTextChat', 'Text chat', false),
    sel('gameSettingsPreset', 'Difficulty preset', 'Default', 'Default Relaxed Hard Survival Custom')]],
  ['Player', true, [num('playerHealthFactor', 'Health', 1, .25, 4), num('playerManaFactor', 'Mana', 1, .25, 4),
    num('playerStaminaFactor', 'Stamina', 1, .25, 4), num('playerBodyHeatFactor', 'Body heat', 1, .5, 2),
    num('playerDivingTimeFactor', 'Diving time', 1, .5, 2), num('shroudTimeFactor', 'Time in the Shroud', 1, .5, 2)]],
  ['Survival and death', true, [bool('enableDurability', 'Weapon durability', true), bool('enableStarvingDebuff', 'Starving', false),
    num('foodBuffDurationFactor', 'Food buff duration', 1, .5, 2), mins('fromHungerToStarving', 'Hunger before starving', 10, 5, 20),
    sel('tombstoneMode', 'Dropped on death', 'AddBackpackMaterials', 'AddBackpackMaterials Everything NoTombstone'),
    sel('curseModifier', 'Shroud curse (Easy turns it off)', 'Normal', 'Easy Normal Hard')]],
  ['World and time', true, [mins('dayTimeDuration', 'Day length', 30, 2, 60), mins('nightTimeDuration', 'Night length', 12, 2, 60),
    sel('weatherFrequency', 'Weather frequency', 'Normal', 'Disabled Rare Normal Often'),
    sel('fishingDifficulty', 'Fishing difficulty', 'Normal', 'VeryEasy Easy Normal Hard VeryHard'),
    bool('enableGliderTurbulences', 'Glider turbulence', true),
    int('flameLevelFogRemoval', 'Flame level needed to place altars in the Shroud', 11, 0, 20),
    sel('tamingStartleRepercussion', 'Startling an animal while taming', 'LoseSomeProgress', 'KeepProgress LoseSomeProgress LoseAllProgress')]],
  ['Resources and experience', true, [num('miningDamageFactor', 'Mining damage', 1, .5, 2), num('plantGrowthSpeedFactor', 'Plant growth speed', 1, .25, 2),
    num('resourceDropStackAmountFactor', 'Loot stack size', 1, .25, 2), num('factoryProductionSpeedFactor', 'Workstation effectiveness', 1, .25, 2),
    num('perkUpgradeRecyclingFactor', 'Runes returned on salvage', .5, 0, 1), num('perkCostFactor', 'Rune upgrade cost', 1, .25, 2),
    num('experienceCombatFactor', 'Combat XP', 1, .25, 2), num('experienceMiningFactor', 'Mining XP', 1, 0, 2),
    num('experienceExplorationQuestsFactor', 'Exploration and quest XP', 1, .25, 2)]],
  ['Enemies and bosses', true, [sel('randomSpawnerAmount', 'Enemy amount', 'Automatic', amounts + ' Automatic'),
    sel('aggroPoolAmount', 'Enemies attacking at once', 'Normal', amounts), bool('pacifyAllEnemies', 'Enemies wait to be attacked', false),
    num('enemyDamageFactor', 'Enemy damage', 1, .25, 5), num('enemyHealthFactor', 'Enemy health', 1, .25, 4),
    num('enemyStaminaFactor', 'Enemy stamina', 1, .5, 2), num('enemyPerceptionRangeFactor', 'Enemy perception', 1, .5, 2),
    num('threatBonus', 'Enemy attack frequency', 1, .25, 4), num('bossDamageFactor', 'Boss damage', 1, .2, 5), num('bossHealthFactor', 'Boss health', 1, .2, 5)]]
];
const TAGS = 'LookingForPlayers BaseBuilding Exploration Roleplay English German French Italian Japanese Korean Polish Portuguese Russian Spanish Thai Turkish Ukrainian Chinese Taiwanese'.split(' ');
const PERMS = { canKickBan: 'Kick and ban', canAccessInventories: 'Open containers', canEditWorld: 'Edit the world', canEditBase: 'Edit bases', canExtendBase: 'Place and upgrade altars' };

// Order the server writes its keys in
const TOP = 'name saveDirectory logDirectory ip queryPort slotCount tags voiceChatMode enableVoiceChat enableTextChat gameSettingsPreset gameSettings userGroups bannedAccounts'.split(' ');
const GAME = 'playerHealthFactor playerManaFactor playerStaminaFactor playerBodyHeatFactor playerDivingTimeFactor enableDurability enableStarvingDebuff foodBuffDurationFactor fromHungerToStarving shroudTimeFactor tombstoneMode enableGliderTurbulences weatherFrequency fishingDifficulty miningDamageFactor plantGrowthSpeedFactor resourceDropStackAmountFactor factoryProductionSpeedFactor perkUpgradeRecyclingFactor perkCostFactor experienceCombatFactor experienceMiningFactor experienceExplorationQuestsFactor randomSpawnerAmount aggroPoolAmount enemyDamageFactor enemyHealthFactor enemyStaminaFactor enemyPerceptionRangeFactor bossDamageFactor bossHealthFactor threatBonus pacifyAllEnemies tamingStartleRepercussion dayTimeDuration nightTimeDuration curseModifier flameLevelFogRemoval'.split(' ');
// Known keys first, in order; anything unrecognised is kept at the end
const inOrder = (obj, keys) => Object.fromEntries([...keys.filter(k => k in obj), ...Object.keys(obj).filter(k => !keys.includes(k))].map(k => [k, obj[k]]));

// Each preset lists only what differs from Default (fishing is not published, so presets leave it alone)
const PRESETS = {
  Default: {},
  Relaxed: { playerHealthFactor: 2, playerManaFactor: 2, playerStaminaFactor: 2, playerBodyHeatFactor: 2, playerDivingTimeFactor: 1.5, enableDurability: false,
    foodBuffDurationFactor: 1.5, shroudTimeFactor: 1.5, tombstoneMode: 'NoTombstone', enableGliderTurbulences: false, weatherFrequency: 'Rare',
    miningDamageFactor: 1.5, plantGrowthSpeedFactor: 2, resourceDropStackAmountFactor: 1.5, factoryProductionSpeedFactor: 2, perkUpgradeRecyclingFactor: 1,
    perkCostFactor: .5, experienceCombatFactor: 1.5, experienceMiningFactor: 1.25, randomSpawnerAmount: 'Few', aggroPoolAmount: 'Few', enemyDamageFactor: .5,
    enemyHealthFactor: .5, enemyStaminaFactor: .5, enemyPerceptionRangeFactor: .75, bossDamageFactor: .5, bossHealthFactor: .5, threatBonus: .5,
    tamingStartleRepercussion: 'KeepProgress', curseModifier: 'Easy' },
  Hard: { playerDivingTimeFactor: .9, foodBuffDurationFactor: .9, experienceCombatFactor: .5, experienceMiningFactor: .5, randomSpawnerAmount: 'Many',
    enemyDamageFactor: 1.25, bossHealthFactor: 1.5, threatBonus: 1.5 },
  Survival: { playerHealthFactor: .75, playerBodyHeatFactor: .75, playerDivingTimeFactor: .75, enableStarvingDebuff: true, foodBuffDurationFactor: .7,
    tombstoneMode: 'Everything', weatherFrequency: 'Often', miningDamageFactor: .75, resourceDropStackAmountFactor: .75, perkUpgradeRecyclingFactor: .3,
    perkCostFactor: 1.25, experienceCombatFactor: .5, experienceMiningFactor: .5, randomSpawnerAmount: 'Many', enemyDamageFactor: 1.5, bossHealthFactor: 1.5,
    threatBonus: 1.5, tamingStartleRepercussion: 'LoseAllProgress', nightTimeDuration: 20 * MIN_NS, curseModifier: 'Hard' }
};
const DEFAULTS = Object.fromEntries(SECTIONS.filter(s => s[1]).flatMap(s => s[2]).map(f => [f.k, f.d]));

function applyPreset(name) {
  if (!PRESETS[name]) return; // Custom keeps the current values
  const fishing = name === 'Default' ? 'Normal' : config.gameSettings.fishingDifficulty;
  Object.assign(config.gameSettings, DEFAULTS, PRESETS[name], { fishingDifficulty: fishing });
}

function password() {
  const chars = 'abcdefghijkmnpqrstuvwxyz23456789'; // 32 characters, no lookalikes
  return Array.from(crypto.getRandomValues(new Uint8Array(14)), b => chars[b % 32]).join('');
}
const newGroup = (name, perms = []) => ({ name, password: password(),
  ...Object.fromEntries(Object.keys(PERMS).map(k => [k, perms.includes(k)])), reservedSlots: 0 });

const defaults = {};
for (const [, game, fields] of SECTIONS) if (!game) for (const f of fields) defaults[f.k] = f.d;
let config = inOrder({ ...defaults, gameSettings: inOrder({ ...DEFAULTS }, GAME), bannedAccounts: [], userGroups: [
  newGroup('Admin', Object.keys(PERMS)),
  newGroup('Player', Object.keys(PERMS).filter(k => k !== 'canKickBan')),
  newGroup('Guest', ['canEditWorld'])] }, TOP);

let uid = 0;
// One labelled control bound to obj[f.k]. Values are only written when the user changes them.
function control(f, obj) {
  const id = 'c' + uid++, value = obj[f.k] ?? f.d;
  const input = f.t === 'select' ? el('select', { id }, ...f.o.map(o => new Option(o.replace(/(?<=[a-z])(?=[A-Z])/g, ' '), o))) : el('input', { id });
  const row = el('div', { className: 'field' }, el('label', { htmlFor: id, textContent: f.l }), input);
  if (f.t === 'bool') {
    Object.assign(input, { type: 'checkbox', checked: value });
    input.onchange = () => obj[f.k] = input.checked;
    row.classList.add('toggle');
  } else if (f.t === 'num') {
    row.classList.add('range');
    const scale = f.scale || 1;
    const out = el('output', { htmlFor: id });
    const show = v => out.value = +(v / scale).toFixed(2) + (f.unit || '');
    Object.assign(input, { type: 'range', min: f.min, max: f.max, step: f.step, value: value / scale });
    input.oninput = () => { obj[f.k] = Math.round(+input.value * scale * 100) / 100; show(obj[f.k]); };
    show(value);
    row.append(out);
  } else {
    if (f.t === 'port') Object.assign(input, { type: 'number', min: 1, max: 65535 });
    input.value = value;
    input.oninput = () => obj[f.k] = f.t === 'port' ? Number(input.value) : input.value;
    if (f.t === 'password') {
      row.classList.add('password');
      Object.assign(input, { type: 'text', autocomplete: 'off', spellcheck: false });
      const make = el('button', { type: 'button', className: 'minor', textContent: 'Generate' });
      make.setAttribute('aria-label', `Generate password for ${obj.name || 'this group'}`);
      make.onclick = () => { input.value = obj[f.k] = password(); };
      row.append(make);
    }
    if (f.k === 'gameSettingsPreset') input.onchange = () => { applyPreset(input.value); render(); $('fields').querySelector('[data-preset]').focus(); };
    if (f.k === 'gameSettingsPreset') input.dataset.preset = '';
  }
  return row;
}

const box = (title, ...kids) => el('fieldset', {}, el('legend', { textContent: title }), ...kids);

function tagPicker() {
  const tags = TAGS.map(tag => {
    const c = el('input', { type: 'checkbox', checked: config.tags.includes(tag) });
    c.onchange = () => config.tags = c.checked ? [...config.tags, tag] : config.tags.filter(t => t !== tag);
    return el('label', {}, c, tag.replace(/(?<=[a-z])(?=[A-Z])/g, ' '));
  });
  const group = el('div', { className: 'tags' }, ...tags);
  group.setAttribute('role', 'group');
  group.setAttribute('aria-labelledby', 'server-tags-label');
  return el('div', { className: 'field' },
    el('span', { id: 'server-tags-label', textContent: 'Server browser tags' }), group);
}

function render() {
  const groups = config.userGroups.map((g, i) => {
    const remove = el('button', { type: 'button', className: 'minor', textContent: 'Remove group' });
    remove.setAttribute('aria-label', `Remove user group ${i + 1}`);
    remove.onclick = () => {
      config.userGroups.splice(i, 1);
      render();
      const next = Math.min(i, config.userGroups.length - 1);
      const target = next >= 0
        ? $('fields').querySelector(`[data-user-group="${next}"] input`)
        : $('add-group');
      target.focus();
    };
    const group = box('User group ' + (i + 1), control(text('name', 'Group name', ''), g), control({ k: 'password', l: 'Password', t: 'password', d: '' }, g),
      ...Object.entries(PERMS).map(([k, l]) => control(bool(k, l, false), g)), control(int('reservedSlots', 'Reserved slots', 0, 0, 16), g), remove);
    group.dataset.userGroup = i;
    return group;
  });
  const add = el('button', { id: 'add-group', type: 'button', className: 'minor', textContent: 'Add user group' });
  add.onclick = () => {
    const index = config.userGroups.length;
    config.userGroups.push(newGroup('Group ' + (index + 1)));
    render();
    $('fields').querySelector(`[data-user-group="${index}"] input`).focus();
  };
  $('fields').replaceChildren(
    ...SECTIONS.map(([title, game, fields]) => {
      const section = box(title, ...fields.map(f => f.t === 'tags' ? tagPicker() : control(f, game ? config.gameSettings : config)));
      // Editing a game setting only has an effect with the Custom preset
      if (game) section.addEventListener('input', () => {
        config.gameSettingsPreset = $('fields').querySelector('[data-preset]').value = 'Custom';
      });
      return section;
    }), ...groups, add);
}

function load(source) {
  if (/:\s*-?\d{16,}/.test(source)) throw new Error('This file has a number too large to edit safely in a browser.');
  const data = JSON.parse(source);
  const isObject = o => o && typeof o === 'object' && !Array.isArray(o);
  if (!isObject(data) || !isObject(data.gameSettings) || !Array.isArray(data.userGroups) || !data.userGroups.every(isObject))
    throw new Error('This does not look like enshrouded_server.json.');
  data.tags ??= [];
  // Missing keys get the server default; unknown keys are kept as they are.
  for (const [, game, fields] of SECTIONS) for (const f of fields) (game ? data.gameSettings : data)[f.k] ??= f.d;
  data.gameSettings = inOrder(data.gameSettings, GAME);
  config = inOrder(data, TOP);
  render();
}

function problems() {
  const names = config.userGroups.map(g => g.name.trim());
  const passwords = config.userGroups.map(g => g.password).filter(Boolean);
  const errors = [], warnings = [];
  if (!config.name.trim()) errors.push('Enter a server name.');
  if (!Number.isInteger(config.queryPort) || config.queryPort < 1 || config.queryPort > 65535) errors.push('Query port must be 1 to 65535.');
  if (names.includes('') || new Set(names).size !== names.length) errors.push('Each user group needs its own name.');
  if (new Set(passwords).size !== passwords.length) warnings.push('Two groups share a password, so it cannot tell their players apart.');
  if (config.userGroups.some(g => !g.password)) warnings.push('A group with no password lets anyone join.');
  if (passwords.includes('password')) warnings.push('“password” is easy to guess.');
  if (config.userGroups.reduce((n, g) => n + (g.reservedSlots || 0), 0) > config.slotCount) warnings.push('More slots are reserved than the server has.');
  if (config.gameSettingsPreset !== 'Custom') warnings.push('Game settings are ignored unless the preset is Custom.');
  return { errors, warnings };
}

$('file').onchange = async e => {
  const file = e.target.files[0];
  if (!file) return;
  try { load(await file.text()); $('msg').textContent = 'Loaded ' + file.name + '.'; }
  catch (err) { $('msg').textContent = 'Could not load: ' + err.message; }
};
$('server-form').addEventListener('submit', e => e.preventDefault());
$('go').onclick = () => {
  const { errors, warnings } = problems();
  if (errors.length) return $('msg').textContent = errors.join(' ');
  const url = URL.createObjectURL(new Blob([JSON.stringify(config, null, '\t') + '\n'], { type: 'application/json' }));
  el('a', { href: url, download: 'enshrouded_server.json' }).click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  $('msg').textContent = ['Downloaded.', ...warnings].join(' ');
};
render();
