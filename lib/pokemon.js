// Kartu Pokémon: buka kartu acak, koleksi, latih (naik level), dan evolve sampai E3.
// Data pokémon dari PokéAPI (publik, tanpa kunci). Semua pengaturan ada di POKE. Data user ada di pokemon.json.
import fs from 'node:fs';
import sharp from 'sharp';
import { getFont } from './brat.js';
import { config } from '../config.js';

export const POKE = {
  enabled: false,         // false = fitur disembunyikan (perintah diabaikan, tidak muncul di menu)
  file: 'pokemon.json',
  api: 'https://pokeapi.co/api/v2',
  maxId: 1025,            // nomor pokémon yang bisa keluar dari buka kartu
  dailyDraw: 5,           // buka kartu per hari (reset tengah malam WIB)
  maxStage: 3,            // evolve tertinggi E3
  evolveLevel: [16, 36],  // level minimal evolve dari E1 ke E2 dan dari E2 ke E3
  maxLevel: 50,           // level tertinggi
  xpPerTrain: 25,         // xp tiap latihan
  xpPerLevel: (lv) => lv * 100,
  cardW: 400,
  cardH: 560,
};

const TYPE_COLOR = {
  normal: '#a8a77a', fire: '#ee8130', water: '#6390f0', electric: '#f7d02c', grass: '#7ac74c',
  ice: '#96d9d6', fighting: '#c22e28', poison: '#a33ea1', ground: '#e2bf65', flying: '#a98ff3',
  psychic: '#f95587', bug: '#a6b91a', rock: '#b6a136', ghost: '#735797', dragon: '#6f35fc',
  dark: '#705746', steel: '#b7b7ce', fairy: '#d685ad',
};

const WIB = 25200;
const dayKey = () => Math.floor((Date.now() / 1000 + WIB) / 86400);
const rnd = (n) => Math.floor(Math.random() * n);
const cap = (s) => String(s).charAt(0).toUpperCase() + String(s).slice(1);
const cardHp = (c) => c.baseHp + c.level * 2 + (c.stage - 1) * 10;

function load() {
  try { return JSON.parse(fs.readFileSync(POKE.file, 'utf8')); } catch { return { users: {} }; }
}

function save(db) {
  const tmp = POKE.file + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(db, null, 2));
  fs.renameSync(tmp, POKE.file);
}

async function getJson(url) {
  const res = await fetch(url, { headers: { 'User-Agent': 'Mozilla/5.0' }, signal: AbortSignal.timeout(15000) });
  if (!res.ok) throw new Error('PokeAPI ' + res.status);
  return res.json();
}

async function fetchPokemon(ref) {
  const p = await getJson(`${POKE.api}/pokemon/${ref}`);
  return {
    id: p.id,
    name: p.name,
    types: p.types.map((t) => t.type.name),
    baseHp: p.stats.find((s) => s.stat.name === 'hp').base_stat,
    sprite: p.sprites.other?.['official-artwork']?.front_default || p.sprites.front_default,
  };
}

// Nama tahap evolusi berikutnya dari rantai evolusi spesies
async function nextNamesOf(name) {
  const sp = await getJson(`${POKE.api}/pokemon-species/${name}`);
  const chain = await getJson(sp.evolution_chain.url);
  const find = (node) => {
    if (node.species.name === name) return node;
    for (const c of node.evolves_to) { const r = find(c); if (r) return r; }
    return null;
  };
  const node = find(chain.chain);
  return (node?.evolves_to || []).map((c) => c.species.name);
}

async function drawCard() {
  let p;
  try { p = await fetchPokemon(1 + rnd(POKE.maxId)); } catch { p = await fetchPokemon(1 + rnd(POKE.maxId)); }
  return { uid: Date.now().toString(36) + rnd(1000).toString(36), id: p.id, name: p.name, types: p.types, baseHp: p.baseHp, sprite: p.sprite, stage: 1, level: 1, xp: 0 };
}

async function spriteBuf(url) {
  if (!url) return null;
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(15000) });
    return Buffer.from(await res.arrayBuffer());
  } catch { return null; }
}

// Teks dibuat jadi path (sama seperti !brat), jadi tidak butuh font sistem
function textPath(str, cx, y, size, fill) {
  const f = getFont();
  const w = f.getAdvanceWidth(str, size);
  return `<path d="${f.getPath(str, cx - w / 2, y, size).toPathData(2)}" fill="${fill}"/>`;
}

async function renderCard(card) {
  const W = POKE.cardW, H = POKE.cardH;
  const color = TYPE_COLOR[card.types[0]] || '#888888';
  const body = [
    textPath(cap(card.name), W / 2, 72, 40, '#111111'),
    textPath(`HP ${cardHp(card)}`, W / 2, 112, 26, '#c0392b'),
    textPath(`Lv ${card.level}  ·  E${card.stage}`, W / 2, 440, 28, '#111111'),
    textPath(card.types.map(cap).join(' / '), W / 2, 486, 24, color),
    textPath(`No. ${card.id}`, W / 2, 524, 20, '#666666'),
  ].join('');
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}">
<rect width="${W}" height="${H}" rx="26" fill="${color}"/>
<rect x="16" y="16" width="${W - 32}" height="${H - 32}" rx="18" fill="#fffdf5"/>
<rect x="40" y="130" width="${W - 80}" height="290" rx="14" fill="#efeadb"/>
${body}</svg>`;
  const layers = [];
  const sp = await spriteBuf(card.sprite);
  if (sp) {
    layers.push({
      input: await sharp(sp).resize(260, 260, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } }).png().toBuffer(),
      left: Math.round((W - 260) / 2),
      top: 145,
    });
  }
  return sharp(Buffer.from(svg)).composite(layers).png().toBuffer();
}

async function evolveCard(card) {
  if (card.stage >= POKE.maxStage) return { err: `Kartu ini sudah E${POKE.maxStage}, batas evolve.` };
  const next = await nextNamesOf(card.name);
  if (!next.length) return { err: 'Pokémon ini sudah tahap akhir, tidak bisa evolve.' };
  const need = POKE.evolveLevel[card.stage - 1];
  if (card.level < need) return { err: `Butuh level ${need} untuk evolve. Sekarang Lv ${card.level}.` };
  const p = await fetchPokemon(next[rnd(next.length)]);
  Object.assign(card, { id: p.id, name: p.name, types: p.types, baseHp: p.baseHp, sprite: p.sprite, stage: card.stage + 1 });
  return { card };
}

const pickCard = (user, no) => (Number.isInteger(no) ? user.cards[no - 1] : undefined);

const HELP = () => {
  const p = config.prefix;
  return [
    `🎴 *KARTU POKÉMON*`,
    `${p}pokemon buka  _kartu acak (${POKE.dailyDraw}x sehari)_`,
    `${p}pokemon koleksi  _daftar kartumu_`,
    `${p}pokemon lihat <no>  _lihat kartu_`,
    `${p}pokemon latih <no>  _tambah xp, naik level_`,
    `${p}pokemon evolve <no>  _evolve sampai E${POKE.maxStage}_`,
  ].join('\n');
};

export async function pokemonCmd(sock, jid, who, args, msg) {
  if (!POKE.enabled) return;
  const reply = (text) => sock.sendMessage(jid, { text }, { quoted: msg });
  const [sub = '', ...rest] = String(args || '').trim().split(/\s+/);
  const no = Number(rest[0]);
  const db = load();
  const user = (db.users[who] ||= { cards: [], day: 0, drawn: 0 });
  try {
    switch (sub.toLowerCase()) {
      case 'buka': {
        const today = dayKey();
        if (user.day !== today) { user.day = today; user.drawn = 0; }
        if (user.drawn >= POKE.dailyDraw) return reply(`Jatah buka kartu hari ini sudah habis (${POKE.dailyDraw}x). Coba lagi besok.`);
        const card = await drawCard();
        user.cards.push(card);
        user.drawn++;
        save(db);
        return sock.sendMessage(jid, {
          image: await renderCard(card),
          caption: `🎴 Kamu dapat *${cap(card.name)}*!\nNomor kartu: ${user.cards.length}\nSisa buka hari ini: ${POKE.dailyDraw - user.drawn}`,
        }, { quoted: msg });
      }

      case 'koleksi': {
        if (!user.cards.length) return reply(`Belum punya kartu. Ketik ${config.prefix}pokemon buka`);
        const lines = user.cards.map((c, i) => `${i + 1}. ${cap(c.name)} · Lv ${c.level} · E${c.stage}`);
        return reply(`🎴 *Koleksi kamu (${user.cards.length})*\n${lines.join('\n')}`);
      }

      case 'lihat': {
        const card = pickCard(user, no);
        if (!card) return reply(`Nomor kartu tidak ada. Cek dengan ${config.prefix}pokemon koleksi`);
        return sock.sendMessage(jid, {
          image: await renderCard(card),
          caption: `${cap(card.name)} · Lv ${card.level} · E${card.stage} · HP ${cardHp(card)}\nTipe: ${card.types.map(cap).join(', ')}`,
        }, { quoted: msg });
      }

      case 'latih': {
        const card = pickCard(user, no);
        if (!card) return reply(`Nomor kartu tidak ada. Cek dengan ${config.prefix}pokemon koleksi`);
        card.xp += POKE.xpPerTrain;
        let up = 0;
        while (card.level < POKE.maxLevel && card.xp >= POKE.xpPerLevel(card.level)) {
          card.xp -= POKE.xpPerLevel(card.level);
          card.level++;
          up++;
        }
        if (card.level >= POKE.maxLevel) card.xp = 0;
        save(db);
        const need = POKE.evolveLevel[card.stage - 1];
        const tip = need && card.level >= need && card.stage < POKE.maxStage ? `\nBisa evolve! Ketik ${config.prefix}pokemon evolve ${no}` : '';
        return reply(`💪 ${cap(card.name)} berlatih.${up ? ` Naik ${up} level!` : ''}\nLv ${card.level} · xp ${card.xp}/${card.level >= POKE.maxLevel ? '-' : POKE.xpPerLevel(card.level)}${tip}`);
      }

      case 'evolve': {
        const card = pickCard(user, no);
        if (!card) return reply(`Nomor kartu tidak ada. Cek dengan ${config.prefix}pokemon koleksi`);
        const r = await evolveCard(card);
        if (r.err) return reply(r.err);
        save(db);
        return sock.sendMessage(jid, {
          image: await renderCard(card),
          caption: `✨ Evolve! Sekarang *${cap(card.name)}* (E${card.stage}), HP ${cardHp(card)}`,
        }, { quoted: msg });
      }

      default:
        return reply(HELP());
    }
  } catch (e) {
    console.error('pokemon error:', e);
    return reply('Gagal mengambil data Pokémon, coba lagi nanti.');
  }
}
