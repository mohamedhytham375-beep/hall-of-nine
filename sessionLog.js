const KEY = 'hall_of_nine_log_v1';
export const SCHEMA_VERSION = 1;
/* forward-compatible: every read passes through migrate, so a later schema
   never wipes the history the first visitors build. */
function migrate(old) {
  const s = (old && typeof old === 'object') ? old : {};
  if (!s.touches || typeof s.touches !== 'object') s.touches = {};
  s.sessions = Number(s.sessions) || 0;
  s.firstOpen = Number(s.firstOpen) || 0;
  s.firstTouch = Number(s.firstTouch) || 0;
  s.lastVisit = Number(s.lastVisit) || 0;
  s.v = Number(s.v) || SCHEMA_VERSION;
  return s;
}
export function recordOpen(now = Date.now()) {
  const s = read();
  if (!s.firstOpen) s.firstOpen = now;
  if (!s.lastVisit || now - s.lastVisit > 30 * 60 * 1000) s.sessions += 1;
  s.lastVisit = now; write(s); return s;
}
export function recordTouch(agentId, now = Date.now()) {
  const s = read();
  if (!s.firstTouch) s.firstTouch = now;
  s.touches[agentId] = (s.touches[agentId] || 0) + 1;
  s.lastVisit = now; write(s); return s;
}
export function receiptLine(now = Date.now()) {
  const s = read();
  const top = Object.entries(s.touches).sort((a, b) => b[1] - a[1])[0]?.[0] || 'none';
  const days = s.firstOpen ? Math.max(1, Math.ceil((now - s.firstOpen) / 86400000)) : 1;
  const firstSec = s.firstOpen && s.firstTouch ? Math.round((s.firstTouch - s.firstOpen) / 1000) : null;
  return `sessions ${s.sessions} · day ${days} · top ${top}` + (firstSec !== null ? ` · first ${firstSec}s` : '');
}
function read() {
  let raw = null;
  try { raw = JSON.parse(localStorage.getItem(KEY)); } catch { raw = null; }
  return migrate(raw);
}
function write(s) { try { s.v = SCHEMA_VERSION; localStorage.setItem(KEY, JSON.stringify(s)); } catch {} }
