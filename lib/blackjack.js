// Blackjack pakai koin virtual. Satu dek 52 kartu per permainan, dikocok acak.
// Aturan: blackjack alami bayar 3:2, menang biasa 1:1, seri kembali, dealer ambil kartu sampai 17.
import { randomInt } from 'node:crypto';
import { data, save, player, addSaldo, fmt, getPrices } from './economy.js';

const SUIT = ['♠', '♥', '♦', '♣'];
const RANK = ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'];

function newDeck() {
  const deck = [];
  for (const s of SUIT) for (const r of RANK) deck.push({ r, s });
  for (let i = deck.length - 1; i > 0; i--) {
    const j = randomInt(i + 1);
    [deck[i], deck[j]] = [deck[j], deck[i]];
  }
  return deck;
}

const cardVal = (c) => (c.r === 'A' ? 11 : ['J', 'Q', 'K'].includes(c.r) ? 10 : Number(c.r));
export function total(hand) {
  let t = hand.reduce((a, c) => a + cardVal(c), 0);
  let aces = hand.filter((c) => c.r === 'A').length;
  while (t > 21 && aces-- > 0) t -= 10;
  return t;
}
const showHand = (hand) => hand.map((c) => c.r + c.s).join(' ');

// Permainan aktif milik pengguna, atau 'expired' jika sudah lewat batas waktu (taruhan hangus)
function active(who) {
  const g = data.games[who];
  if (!g) return null;
  if (Date.now() > g.exp) {
    delete data.games[who];
    save();
    return 'expired';
  }
  return g;
}

function render(g, live) {
  const pt = total(g.player);
  const dealer = live
    ? `${g.dealer[0].r}${g.dealer[0].s} 🂠`
    : `${showHand(g.dealer)} = ${total(g.dealer)}`;
  const head = `🃏 *BLACKJACK*\nTaruhan: ${fmt(g.bet)} koin${g.doubled ? ' (double)' : ''}`;
  const body = `Kamu: ${showHand(g.player)} = ${pt}\nDealer: ${dealer}`;
  const foot = live ? '\n\nKetik !hit, !stand, atau !double (hanya di 2 kartu pertama).' : '';
  return `${head}\n${body}${foot}`;
}

const PAY = {
  natural: (g) => g.bet + Math.floor(g.bet * 1.5),
  win: (g) => g.bet * 2,
  push: (g) => g.bet,
  lose: () => 0,
  bust: () => 0,
  dealerNatural: () => 0,
};
const TXT = {
  natural: '🎉 BLACKJACK! Menang 3:2',
  win: '🏆 Kamu menang!',
  push: '🤝 Seri, taruhan kembali',
  lose: '😢 Kamu kalah',
  bust: '💥 Kena bust, kamu kalah',
  dealerNatural: '😵 Dealer blackjack, kamu kalah',
};

// Tutup permainan, bayar hasil, dan kembalikan teks ringkasan
function finish(who, g, res) {
  const pay = PAY[res](g);
  delete data.games[who];
  const saldo = addSaldo(who, pay);
  const net = pay - g.bet;
  const netTxt = `${net >= 0 ? '+' : ''}${fmt(net)}`;
  return `${render(g, false)}\n\n${TXT[res]} (${netTxt} koin)\n💰 Saldo: ${fmt(saldo)} koin`;
}

// Setelah kedua pihak selesai, bandingkan total
function settle(who, g) {
  const pt = total(g.player);
  const dt = total(g.dealer);
  if (dt > 21 || pt > dt) return finish(who, g, 'win');
  if (pt === dt) return finish(who, g, 'push');
  return finish(who, g, 'lose');
}

// Dealer ambil kartu sampai total 17 atau lebih
function playDealer(g) {
  while (total(g.dealer) < 17) g.dealer.push(g.deck.pop());
}

const EXPIRED = 'Permainan kamu sudah kedaluwarsa, taruhannya hangus. Ketik !bj untuk main lagi.';
const NONE = 'Kamu tidak sedang main blackjack. Ketik !bj <jumlah> untuk mulai.';

export function bjStart(who, arg) {
  const pr = getPrices().blackjack;
  const cur = active(who);
  if (cur === 'expired') return EXPIRED;
  if (cur) return `Kamu masih punya permainan yang berjalan.\n\n${render(cur, true)}`;

  const bet = arg ? Number(arg) : pr.taruhanDefault;
  if (!Number.isInteger(bet)) return `Taruhan harus angka bulat. Contoh: !bj 100`;
  if (bet < pr.taruhanMin || bet > pr.taruhanMax) {
    return `Taruhan harus antara ${fmt(pr.taruhanMin)} sampai ${fmt(pr.taruhanMax)} koin.`;
  }
  const p = player(who);
  if (p.saldo < bet) return `Saldo kurang. Saldo kamu ${fmt(p.saldo)} koin. Ketik !klaim untuk dapat koin.`;

  p.saldo -= bet;
  const deck = newDeck();
  const g = {
    bet,
    deck,
    player: [deck.pop(), deck.pop()],
    dealer: [deck.pop(), deck.pop()],
    doubled: false,
    exp: Date.now() + pr.timeoutMenit * 60000,
  };
  data.games[who] = g;
  const pNat = total(g.player) === 21;
  const dNat = total(g.dealer) === 21;
  if (pNat || dNat) {
    if (pNat && dNat) return finish(who, g, 'push');
    return finish(who, g, pNat ? 'natural' : 'dealerNatural');
  }
  save();
  return render(g, true);
}

export function bjHit(who) {
  const g = active(who);
  if (!g) return g === 'expired' ? EXPIRED : NONE;
  g.player.push(g.deck.pop());
  const pt = total(g.player);
  if (pt > 21) return finish(who, g, 'bust');
  if (pt === 21) {
    playDealer(g);
    return settle(who, g);
  }
  save();
  return render(g, true);
}

export function bjStand(who) {
  const g = active(who);
  if (!g) return g === 'expired' ? EXPIRED : NONE;
  playDealer(g);
  return settle(who, g);
}

export function bjDouble(who) {
  const g = active(who);
  if (!g) return g === 'expired' ? EXPIRED : NONE;
  if (g.player.length !== 2) return 'Double hanya bisa di 2 kartu pertama.';
  const p = player(who);
  if (p.saldo < g.bet) return `Saldo kurang untuk double. Perlu ${fmt(g.bet)} koin, saldo kamu ${fmt(p.saldo)} koin.`;
  p.saldo -= g.bet;
  g.bet *= 2;
  g.doubled = true;
  g.player.push(g.deck.pop());
  if (total(g.player) > 21) return finish(who, g, 'bust');
  playDealer(g);
  return settle(who, g);
}
