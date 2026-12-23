// Reads a JSON backup made by buildJsonExport. The file is untrusted: malformed entries are skipped.
import { sanitizeEvents } from './events.js';

// -> { events, skipped } or { error } (Thai).
export function parseBackup(text) {
  let parsed;
  try {
    parsed = JSON.parse(String(text).replace(/^\uFEFF/, ''));
  } catch {
    return { error: 'อ่านไฟล์นี้ไม่ได้ กรุณาเลือกไฟล์ JSON ที่ส่งออกจากแอปนี้' };
  }
  if (!parsed || !Array.isArray(parsed.events)) return { error: 'ไฟล์นี้ไม่ใช่ไฟล์สำรองของแอปนี้' };
  const events = sanitizeEvents(parsed.events);
  if (events.length === 0) return { error: 'ไม่พบรายการที่อ่านได้ในไฟล์นี้' };
  return { events, skipped: parsed.events.length - events.length };
}

export function countNew(current, incoming) {
  const have = new Set(current.map((e) => e.id));
  return new Set(incoming.map((e) => e.id).filter((id) => !have.has(id))).size;
}
