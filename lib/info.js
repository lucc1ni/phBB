// Info dan utilitas lewat API publik gratis (tanpa API key).
const UA = { 'User-Agent': 'p1sta-bot/1.0 (WhatsApp bot)', Accept: 'application/json' };

// Ringkasan artikel Wikipedia Indonesia
export async function getWiki(topic) {
  const url = 'https://id.wikipedia.org/api/rest_v1/page/summary/' + encodeURIComponent(topic.trim());
  let res;
  try {
    res = await fetch(url, { headers: UA, signal: AbortSignal.timeout(15000) });
  } catch {
    throw new Error('WIKI_FAILED');
  }
  if (res.status === 404) throw new Error('WIKI_NOT_FOUND');
  if (!res.ok) throw new Error('WIKI_FAILED');
  const d = await res.json();
  const text = (d.extract || '').slice(0, 1200);
  const link = d.content_urls?.desktop?.page || '';
  return [
    `📚 *${d.title}*`,
    d.description ? `_${d.description}_` : null,
    '',
    text || '(tidak ada ringkasan)',
    link ? `\n🔗 ${link}` : null,
  ].filter((x) => x !== null).join('\n');
}

// Pemendek link lewat TinyURL (is.gd memblokir IP server ini dengan Cloudflare)
export async function shortenUrl(longUrl) {
  const url = 'https://tinyurl.com/api-create.php?url=' + encodeURIComponent(longUrl);
  let res;
  try {
    res = await fetch(url, { headers: UA, signal: AbortSignal.timeout(15000) });
  } catch {
    throw new Error('SHORT_FAILED');
  }
  if (!res.ok) throw new Error('SHORT_FAILED');
  const text = (await res.text()).trim();
  if (!/^https?:\/\//.test(text)) throw new Error('SHORT_INVALID');
  return text;
}
