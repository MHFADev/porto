const DICT = {
  en: {
    titleSub: 'ENDLESS WILDS — a pixel sandbox survival RPG',
    startAdventure: 'START ADVENTURE',
    continueJourney: 'CONTINUE YOUR JOURNEY',
    loading: 'LOADING',
    controlsMove: 'move', controlsAttack: 'attack & gather', controlsDash: 'dash', controlsInteract: 'interact', controlsFish: 'fish at water',
    controlsBag: 'bag', controlsCraft: 'craft', controlsBuild: 'build', controlsBounties: 'bounties', controlsAbilities: 'abilities',
    controlsWhirlwind: 'whirlwind', controlsMeteor: 'meteor', controlsChainNova: 'chain nova', controlsBlessing: 'blessing', controlsSeismic: 'seismic slam',
    saveNote: 'Progress auto-saves in your browser. No account needed.',
    donate: 'SUPPORT THE DEVELOPER', donateShort: 'DONATE', donateAria: 'Support this game on Saweria',
    paused: 'PAUSED', resume: 'RESUME', exportSave: 'EXPORT SAVE CODE', importSave: 'IMPORT SAVE CODE', newGame: 'NEW GAME (WIPE SAVE)',
    fainted: 'YOU FAINTED', faintedSub: 'The wilds are unforgiving... but Aetheria is merciful.', reviveFree: 'REVIVE AT CAMPFIRE (free)', reviveAd: 'WATCH AD: PHOENIX REVIVE (full HP + keep buffs)',
    goals: 'GOALS', bagGear: 'BAG & GEAR', craft: 'CRAFT', shop: 'SHOP', mastery: 'MASTERY', abilities: 'ABILITIES', build: 'BUILD', bounties: 'BOUNTIES', ascension: 'ASCENSION', wildsYours: 'The wilds are yours. Keep grinding!',
    moveHint: 'WASD / Arrows', attackHint: 'J / Click', dashHint: 'K / Shift', interactHint: 'E', fishHint: 'F',
    day: 'Day', night: 'Night', dusk: 'Dusk', worldTier: 'World Tier', masteryLevel: 'Mastery Lv',
    chopTree: 'Chop a tree', mineCopper: 'Mine copper ore', defeatMonsters: 'Defeat 3 monsters', healthPotion: 'Get a Health Potion', unlockAbility: 'Unlock an ability (L)', placeBuilding: 'Place a building', openChest: 'Open a treasure chest', reachMastery: 'Reach Mastery 15', ascendTier: 'Ascend a World Tier',
    newBiome: 'New biome discovered: ', startToast: 'Chop the tree, mine the copper, bonk the slime!',
    guardianDown: 'The village guardian has fallen... he will rise again shortly.',
    greet1: 'Fine day for a wander, traveler.', greet2: 'Mind the slimes past the fence!', greet3: 'The well water is sweet this season.', greet4: 'Heard the King Slime was seen nearby...', greet5: 'My cabbages survived the night!', greet6: 'If you are hungry, the bakery is open.',
    locked: 'Locked: needs ', notEnough: 'Not enough ',
  },
  id: {
    titleSub: 'ENDLESS WILDS — RPG survival sandbox pixel',
    startAdventure: 'MULAI PETUALANGAN',
    continueJourney: 'LANJUTKAN PERJALANAN',
    loading: 'MEMUAT',
    controlsMove: 'bergerak', controlsAttack: 'serang & kumpulkan', controlsDash: 'dash', controlsInteract: 'interaksi', controlsFish: 'memancing',
    controlsBag: 'tas', controlsCraft: 'craft', controlsBuild: 'bangun', controlsBounties: 'misi', controlsAbilities: 'ability',
    controlsWhirlwind: 'pusaran', controlsMeteor: 'meteor', controlsChainNova: 'nova rantai', controlsBlessing: 'berkah', controlsSeismic: 'hantaman seismik',
    saveNote: 'Progress tersimpan otomatis di browser. Tidak perlu akun.',
    donate: 'DUKUNG DEVELOPER', donateShort: 'DONASI', donateAria: 'Dukung game ini di Saweria',
    paused: 'JEDA', resume: 'LANJUTKAN', exportSave: 'EKSPOR KODE SAVE', importSave: 'IMPOR KODE SAVE', newGame: 'GAME BARU (HAPUS SAVE)',
    fainted: 'KAMU TUMBANG', faintedSub: 'Hutan ini kejam... tapi Aetheria masih memberi kesempatan.', reviveFree: 'HIDUP KEMBALI DI API UNGGUN (gratis)', reviveAd: 'TONTON IKLAN: PHOENIX REVIVE (HP penuh + buff tetap aktif)',
    goals: 'TARGET', bagGear: 'TAS & GEAR', craft: 'CRAFT', shop: 'TOKO', mastery: 'MASTERY', abilities: 'ABILITY', build: 'BANGUN', bounties: 'MISI', ascension: 'ASCENSION', wildsYours: 'Hutan ini milikmu. Terus berjuang!',
    moveHint: 'WASD / Panah', attackHint: 'J / Klik', dashHint: 'K / Shift', interactHint: 'E', fishHint: 'F',
    day: 'Hari', night: 'Malam', dusk: 'Senja', worldTier: 'Tier Dunia', masteryLevel: 'Lv Mastery',
    chopTree: 'Tebang pohon', mineCopper: 'Tambang bijih tembaga', defeatMonsters: 'Kalahkan 3 monster', healthPotion: 'Dapatkan Potion HP', unlockAbility: 'Buka ability (L)', placeBuilding: 'Pasang bangunan', openChest: 'Buka peti harta', reachMastery: 'Capai Mastery 15', ascendTier: 'Naikkan Tier Dunia',
    newBiome: 'Biome baru ditemukan: ', startToast: 'Tebang pohon, tambang tembaga, hajar slime!',
    guardianDown: 'Guardian desa tumbang... dia akan bangkit lagi sebentar lagi.',
    greet1: 'Hari yang cerah buat jalan-jalan, pengembara.', greet2: 'Awas slime di luar pagar!', greet3: 'Air sumur lagi manis musim ini.', greet4: 'Katanya King Slime kelihatan di dekat sini...', greet5: 'Kubis saya selamat semalam!', greet6: 'Kalau lapar, toko rotinya buka.',
    locked: 'Terkunci: butuh ', notEnough: 'Tidak cukup ',
  },
};

function detectLocale() {
  const saved = localStorage.getItem('aetheria_locale');
  if (saved && DICT[saved]) return saved;
  const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || '';
  if (/Asia\/(Jakarta|Makassar|Jayapura)/i.test(tz)) return 'id';
  const langs = navigator.languages || [navigator.language || 'en'];
  return langs.some((l) => String(l).toLowerCase().startsWith('id')) ? 'id' : 'en';
}

export const LOCALE = detectLocale();
export const t = (key) => DICT[LOCALE][key] ?? DICT.en[key] ?? key;
export function applyStaticTranslations(root = document) {
  root.querySelectorAll('[data-i18n]').forEach((el) => { el.textContent = t(el.dataset.i18n); });
  root.querySelectorAll('[data-i18n-aria]').forEach((el) => { el.setAttribute('aria-label', t(el.dataset.i18nAria)); });
  root.documentElement.lang = LOCALE;
}
export { DICT };
