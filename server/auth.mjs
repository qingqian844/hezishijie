import { randomBytes, scrypt, timingSafeEqual, createHash } from 'node:crypto';
import { promisify } from 'node:util';

const derive = promisify(scrypt);
export const SESSION_COOKIE = 'box_session';
export const SESSION_AGE_MS = 7 * 24 * 60 * 60 * 1000;
const SCRYPT = Object.freeze({ N: 32768, r: 8, p: 1, maxmem: 64 * 1024 * 1024 });
// Synthetic, unassigned hash. Missing/unusable credentials still do one real
// scrypt operation; a match against this value can never authenticate a user.
const DUMMY_PASSWORD_HASH = 'scrypt$32768$8$1$2eac77ccc258312be627d205c17e4609$57e2b80d0143f80b612d821dcf1e599a1e30be48a79a8b3bf5a77b0afec460b9d36af4a24c5b5a83fd8305a99c8c44800cb12ba39e6d144c1912d40e4cd283a5';
export class ApiError extends Error {
  constructor(status, code, message) { super(message); this.status = status; this.code = code; }
}
export function requireName(name) {
  if (typeof name !== 'string' || !/^[\p{Script=Han}A-Za-z]{2,12}$/u.test(name)) throw new ApiError(400, 'INVALID_NAME', '昵称须为 2–12 个中文字或英文字母');
  return name;
}
export function requirePassword(password) {
  if (typeof password !== 'string' || !password.trim()) throw new ApiError(400, 'MISSING_CREDENTIALS', '请先注册账号并设置密码');
  const length = Array.from(password).length;
  if (length < 8 || length > 72) throw new ApiError(400, 'INVALID_PASSWORD', '密码须为 8–72 个字符');
  return password;
}
export function requireAccount(account) {
  if (typeof account !== 'string' || !/^\d{1,9}$/.test(account)) throw new ApiError(400, 'INVALID_ACCOUNT', '请输入 1–9 位数字账号');
  return account;
}
export async function hashPassword(password) {
  const salt = randomBytes(16), hash = await derive(password, salt, 64, SCRYPT);
  return ['scrypt', SCRYPT.N, SCRYPT.r, SCRYPT.p, salt.toString('hex'), hash.toString('hex')].join('$');
}
function passwordHashParts(encoded) {
  const [kind, n, r, p, salt, digest, extra] = String(encoded).split('$');
  if (extra || kind !== 'scrypt' || Number(n) !== SCRYPT.N || Number(r) !== SCRYPT.r || Number(p) !== SCRYPT.p || !/^[a-f0-9]{32}$/.test(salt || '') || !/^[a-f0-9]{128}$/.test(digest || '')) return null;
  return {salt,digest};
}
export async function verifyPassword(password, encoded) {
  const parts=passwordHashParts(encoded);if(!parts)return false;
  const actual = await derive(password, Buffer.from(parts.salt, 'hex'), 64, SCRYPT);
  return timingSafeEqual(actual, Buffer.from(parts.digest, 'hex'));
}
export async function verifyLoginPassword(password, encoded) {
  const usable=!!passwordHashParts(encoded);
  const matched=await verifyPassword(password,usable?encoded:DUMMY_PASSWORD_HASH);
  return usable&&matched;
}
export const newToken = () => randomBytes(32).toString('base64url');
export const hashToken = token => createHash('sha256').update(token).digest('hex');
export function readSessionToken(header = '') {
  if (typeof header !== 'string') return null;
  const values = header.split(';').map(value => value.trim()).filter(value => value.startsWith(SESSION_COOKIE + '='));
  if (values.length !== 1) return null;
  const token = values[0].slice(SESSION_COOKIE.length + 1);
  return /^[A-Za-z0-9_-]{43}$/.test(token) ? token : null;
}
export function sessionCookie(token, { secure = false, clear = false } = {}) {
  return `${SESSION_COOKIE}=${clear ? '' : token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${clear ? 0 : SESSION_AGE_MS / 1000}${secure ? '; Secure' : ''}`;
}

// Fixed windows expire and the bounded map rejects new keys when saturated.
// The caller uses socket IP unless a trusted reverse proxy is explicitly configured.
export function createRateLimiter({ now = Date.now, maxKeys = 10000 } = {}) {
  const buckets = new Map(); let sweepAt = 0;
  return function consume(key, { limit, windowMs }) {
    const time = now();
    if (time >= sweepAt || buckets.size >= maxKeys) {
      for (const [id, item] of buckets) if (item.until <= time) buckets.delete(id);
      sweepAt = time + 30000;
    }
    let item = buckets.get(key);
    if (!item || item.until <= time) {
      if (buckets.size >= maxKeys && !item) throw new ApiError(429, 'RATE_LIMITED', '请求较多，请稍后再试');
      item = { count: 0, until: time + windowMs }; buckets.set(key, item);
    }
    if (++item.count > limit) {
      const error = new ApiError(429, 'RATE_LIMITED', '操作太频繁，请稍后再试');
      error.retryAfter = Math.max(1, Math.ceil((item.until - time) / 1000)); throw error;
    }
  };
}
