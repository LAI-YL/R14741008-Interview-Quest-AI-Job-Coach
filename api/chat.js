// 面試冒險：AI 求職教練（正式版後端，Vercel Serverless Function）
// 網頁把 Prompt 送到 /api/chat，這裡再轉給 Groq。
// API Key 只存在 Vercel 的環境變數 GROQ_API_KEY，不會出現在網頁裡。

const MAIN_MODEL = process.env.MAIN_MODEL || 'openai/gpt-oss-120b'; // 履歷、鑑定、結算等重要任務
const FAST_MODEL = process.env.FAST_MODEL || 'openai/gpt-oss-20b';  // 面試追問、出題、錦囊（額度與主模型分開計算）
const TPM_LIMIT = parseInt(process.env.TPM_LIMIT || '8000', 10);   // 免費方案每分鐘 token 上限
const FAST_TASKS = ['你正在扮演', '你是一位面試官', '你是一位職涯導師'];

// 依 Prompt 開頭判斷任務類型，分流到不同模型
function pickModel(prompt) {
  return FAST_TASKS.some(t => prompt.startsWith(t)) ? [FAST_MODEL, 'low'] : [MAIN_MODEL, 'medium'];
}

// 粗估 token 數：中文字約 1.1 token，其他字元約 3.5 個一 token
function estimateTokens(text) {
  const cjk = (text.match(/[\u3000-\u9fff\uff00-\uffef]/g) || []).length;
  return Math.floor(cjk * 1.1 + (text.length - cjk) / 3.5) + 50;
}

const sleep = ms => new Promise(r => setTimeout(r, ms));

module.exports = async function handler(req, res) {
  if (req.method === 'GET') {
    return res.status(200).json({ ok: true, key_set: !!process.env.GROQ_API_KEY, main: MAIN_MODEL, fast: FAST_MODEL });
  }
  if (req.method !== 'POST') return res.status(405).json({ error: 'method not allowed' });

  let body = req.body || {};
  if (typeof body === 'string') { try { body = JSON.parse(body); } catch { body = {}; } }
  const prompt = String(body.prompt || '').slice(0, 40000);
  const key = (process.env.GROQ_API_KEY || '').trim();
  if (!prompt) return res.status(400).json({ error: 'empty prompt' });
  if (!key) return res.status(500).json({ error: '伺服器尚未設定 GROQ_API_KEY' });

  const [model, effort] = pickModel(prompt);
  // 單次請求的 token = 輸入 + 最大輸出，必須小於每分鐘上限
  const maxOut = Math.max(1200, Math.min(6000, TPM_LIMIT - estimateTokens(prompt) - 200));
  let useJson = true;

  for (let attempt = 0; attempt < 3; attempt++) {
    const payload = {
      model,
      messages: [{ role: 'user', content: prompt }],
      temperature: 0.5,
      max_completion_tokens: maxOut,
      reasoning_effort: effort,
    };
    if (useJson) payload.response_format = { type: 'json_object' }; // 所有 Prompt 都要求只輸出 JSON
    let r;
    try {
      r = await fetch('https://api.groq.com/openai/v1/chat/completions', {
        method: 'POST',
        headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
    } catch (e) {
      return res.status(502).json({ error: String(e).slice(0, 300) });
    }
    if (r.ok) {
      const data = await r.json();
      return res.status(200).json({ text: data.choices?.[0]?.message?.content || '', model });
    }
    const msg = await r.text();
    if (r.status === 429) { // 每分鐘或每日額度用完
      const wait = parseFloat(r.headers.get('retry-after') || '10');
      if (attempt < 2 && wait <= 25) { await sleep((wait + 0.5) * 1000); continue; }
      return res.status(429).json({ error: 'rate_limited' });
    }
    if (r.status === 413 || /too large/i.test(msg)) return res.status(413).json({ error: 'too_large' });
    if (r.status === 400 && /json/i.test(msg) && useJson) { useJson = false; continue; } // JSON 格式不合法：改一般模式再試
    return res.status(502).json({ error: msg.slice(0, 300) });
  }
  return res.status(429).json({ error: 'rate_limited' });
};
