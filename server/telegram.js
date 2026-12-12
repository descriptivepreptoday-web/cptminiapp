// Telegram WebApp initData validation (per Telegram docs).
// secret = HMAC_SHA256(key="WebAppData", msg=BOT_TOKEN)
// hash   = HMAC_SHA256(secret, data_check_string)
const crypto = require('crypto');

function parseInitData(initData) {
  if (!initData || typeof initData !== 'string') return null;
  const params = new URLSearchParams(initData);
  const out = {};
  for (const [k, v] of params.entries()) out[k] = v;
  return out;
}

function validateInitData(initData, botToken) {
  if (!botToken) return { ok: false, reason: 'BOT_TOKEN not configured' };
  const data = parseInitData(initData);
  if (!data || !data.hash) return { ok: false, reason: 'missing initData/hash' };
  const { hash, ...rest } = data;
  const checkString = Object.keys(rest).sort().map((k) => `${k}=${rest[k]}`).join('\n');
  const secret = crypto.createHmac('sha256', 'WebAppData').update(botToken).digest();
  const calc = crypto.createHmac('sha256', secret).update(checkString).digest('hex');
  let ok = false;
  try { ok = crypto.timingSafeEqual(Buffer.from(calc, 'hex'), Buffer.from(hash, 'hex')); } catch (_) { ok = false; }
  if (!ok) return { ok: false, reason: 'bad signature' };
  const authDate = parseInt(rest.auth_date || '0', 10);
  if (!authDate || Date.now() / 1000 - authDate > 86400) return { ok: false, reason: 'initData expired' };
  let user = null;
  try { user = JSON.parse(rest.user || 'null'); } catch (_) { user = null; }
  if (!user || !user.id) return { ok: false, reason: 'no user in initData' };
  return { ok: true, user };
}

const ADMIN_IDS = new Set([5095439879, 8622918244]);
module.exports = { parseInitData, validateInitData, ADMIN_IDS };
