import { config } from '../config.js';

// Jawaban AI lewat Groq (API kompatibel OpenAI). Tanpa riwayat: tiap pertanyaan berdiri sendiri.
const SYSTEM = 'Kamu adalah asisten WhatsApp yang ramah. Jawab dalam bahasa yang sama dengan pertanyaan, singkat dan jelas (maks 5 kalimat kecuali diminta lebih), tanpa markdown berat.';

export async function askAi(question, { system = SYSTEM, maxTokens = 1200 } = {}) {
  if (!config.groqApiKey) throw new Error('AI_NOT_CONFIGURED');
  const res = await fetch('https://api.groq.com/openai/v1/chat/completions', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${config.groqApiKey}` },
    body: JSON.stringify({
      model: config.aiModel,
      messages: [
        { role: 'system', content: system },
        { role: 'user', content: question.slice(0, 4000) },
      ],
      max_tokens: maxTokens,
      reasoning_effort: 'low',
      temperature: 0.7,
    }),
    signal: AbortSignal.timeout(30000),
  });
  if (res.status === 429) throw new Error('AI_BUSY');
  if (!res.ok) throw new Error('AI_FAILED');
  const data = await res.json();
  return (data.choices?.[0]?.message?.content || '').trim();
}
