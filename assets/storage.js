(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.ZuuStorage = factory();
  }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const SUPABASE_URL = 'https://zlotgghqdfrbxeuinjjy.supabase.co';
  const SUPABASE_ANON_KEY = 'sb_publishable_EQXlW6lnynZXo4_sgpxAsA_CHaxm2tU';
  const STORAGE_KEY = 'zuuwish_reports_v1';
  const OWNER_KEY_STORAGE = 'zuuwish_owner_key_v1';
  const STATUS_ORDER = { created: 1, opened: 2, accepted: 3, confirmed: 4 };
  const MAX_REPORTS = 100;
  const MAX_ENTRIES = 200;

  let memoryFallback = [];
  let memoryOwnerKey = '';
  let supabaseState = 'checking'; // 'checking' | 'connected' | 'needs_sql' | 'offline'

  function escapeHtml(str) {
    return String(str == null ? '' : str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function getOrCreateOwnerKey(storage) {
    const s = storage || (typeof localStorage !== 'undefined' ? localStorage : null);
    if (s) {
      try {
        const existing = s.getItem(OWNER_KEY_STORAGE);
        if (existing && existing.length >= 24) return existing;
      } catch (e) {}
    }
    if (memoryOwnerKey && memoryOwnerKey.length >= 24) return memoryOwnerKey;

    let key = '';
    if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
      const bytes = new Uint8Array(24);
      crypto.getRandomValues(bytes);
      key = 'zw_' + Array.from(bytes, b => b.toString(16).padStart(2, '0')).join('');
    } else {
      key = 'zw_' + Math.random().toString(36).slice(2) + Date.now().toString(36) + Math.random().toString(36).slice(2);
    }
    memoryOwnerKey = key;
    if (s) {
      try { s.setItem(OWNER_KEY_STORAGE, key); } catch (e) {}
    }
    return key;
  }

  function encodeBase64Url(str) {
    const bytes = new TextEncoder().encode(str);
    let bin = '';
    for (let i = 0; i < bytes.length; i++) {
      bin += String.fromCharCode(bytes[i]);
    }
    return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
  }

  function decodeBase64Url(b64) {
    if (!b64 || typeof b64 !== 'string') return '';
    let padded = b64.replace(/-/g, '+').replace(/_/g, '/');
    while (padded.length % 4) padded += '=';
    const bin = atob(padded);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) {
      bytes[i] = bin.charCodeAt(i);
    }
    return new TextDecoder().decode(bytes);
  }

  function encodePayload(obj) {
    return encodeBase64Url(JSON.stringify(obj));
  }

  function decodePayload(token) {
    try {
      if (!token) return null;
      const parsed = JSON.parse(decodeBase64Url(token));
      return parsed && typeof parsed === 'object' ? parsed : null;
    } catch (e) {
      return null;
    }
  }

  function compactRecordForUrl(rec) {
    const out = {
      id: rec.id,
      m: rec.mode || 'proposal',
      t: (rec.to_name || '').slice(0, 40),
      f: (rec.from_name || '').slice(0, 40)
    };
    if (rec.whatsapp) out.w = String(rec.whatsapp).slice(0, 20);
    if (rec.question) out.q = String(rec.question).slice(0, 140);
    if (rec.love_note) out.n = String(rec.love_note).slice(0, 500);
    if (rec.theme && rec.theme !== 'pink') out.th = rec.theme;
    if (rec.match_score) out.ms = Number(rec.match_score);
    if (rec.mode === 'quiz' && rec.payload) {
      if (Array.isArray(rec.payload.questions)) out.qs = rec.payload.questions;
      if (Array.isArray(rec.payload.answers)) out.ans = rec.payload.answers;
    }
    if (rec.mode === 'birthday' && rec.payload && rec.payload.ascii_portrait_id) {
      out.ap = String(rec.payload.ascii_portrait_id).slice(0, 64);
      out.aa = rec.payload.ascii_auto === false ? 0 : 1;
    }
    return out;
  }

  function expandCompactPayload(p) {
    if (!p || typeof p !== 'object' || !p.id) return null;
    const mode = p.m || p.mode || 'proposal';
    const payload = {};
    if (Array.isArray(p.qs)) payload.questions = p.qs;
    if (Array.isArray(p.ans)) payload.answers = p.ans;
    if (p.ap) {
      payload.ascii_portrait_id = String(p.ap).slice(0, 64);
      payload.ascii_auto = p.aa === 0 ? false : true;
    }
    if (mode === 'quiz' || mode === 'ngl') payload.entries = [];

    return {
      id: String(p.id).slice(0, 64),
      mode,
      to_name: String(p.t || p.to_name || '').slice(0, 40),
      from_name: String(p.f || p.from_name || '').slice(0, 40),
      whatsapp: String(p.w || p.whatsapp || '').replace(/\D/g, ''),
      question: String(p.q || p.question || '').slice(0, 140),
      love_note: String(p.n || p.love_note || '').slice(0, 500),
      theme: String(p.th || p.theme || 'pink'),
      match_score: Number(p.ms || p.match_score || 0) || null,
      status: 'created',
      open_count: 0,
      no_dodges: 0,
      riddle_attempts: 0,
      foods: [],
      gifts: [],
      dress_code: '',
      reply_note: '',
      payload,
      created_at: new Date().toISOString()
    };
  }

  function buildShareUrl(baseHref, record, includeInlineFallback = true) {
    const u = new URL(baseHref);
    u.search = '';
    u.hash = '';
    u.searchParams.set('p', record.id);
    if (includeInlineFallback) {
      u.searchParams.set('d', encodePayload(compactRecordForUrl(record)));
    }
    return u.toString();
  }

  function buildReplySyncUrl(baseHref, recordId, replyObj) {
    const u = new URL(baseHref);
    u.search = '';
    u.hash = '';
    u.searchParams.set('r', encodePayload({ id: recordId, ...replyObj }));
    return u.toString();
  }

  function normalizeWhatsApp(raw) {
    const digits = String(raw || '').replace(/\D/g, '');
    if (!digits) return { valid: true, formatted: '' };
    let normalized = digits;
    if (normalized.startsWith('0088')) {
      normalized = normalized.slice(2);
    } else if (normalized.startsWith('01') && normalized.length === 11) {
      normalized = '88' + normalized;
    } else if (/^1[3-9]\d{8}$/.test(normalized)) {
      normalized = '880' + normalized;
    }
    const valid = normalized.length >= 10 && normalized.length <= 15;
    return { valid, formatted: normalized };
  }

  function getLocalDateString(dateObj) {
    const d = dateObj || new Date();
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return y + '-' + m + '-' + day;
  }

  function readStore(storage) {
    const s = storage || (typeof localStorage !== 'undefined' ? localStorage : null);
    if (!s) return [...memoryFallback];
    try {
      const raw = s.getItem(STORAGE_KEY);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed : [];
    } catch (e) {
      return [...memoryFallback];
    }
  }

  function writeStore(list, storage) {
    const trimmed = list.slice(0, MAX_REPORTS);
    memoryFallback = trimmed;
    const s = storage || (typeof localStorage !== 'undefined' ? localStorage : null);
    if (!s) return;
    try {
      s.setItem(STORAGE_KEY, JSON.stringify(trimmed));
    } catch (e) {}
  }

  function getAllReports(storage) {
    return readStore(storage).sort((a, b) =>
      String(b.updated_at || b.created_at || '').localeCompare(String(a.updated_at || a.created_at || ''))
    );
  }

  function getReport(id, storage) {
    if (!id) return null;
    const list = readStore(storage);
    return list.find(item => item && item.id === id) || null;
  }

  function saveNewReport(record, storage) {
    const now = new Date().toISOString();
    const list = readStore(storage).filter(x => x && x.id !== record.id);
    const clean = {
      ...record,
      status: record.status || 'created',
      open_count: Number(record.open_count || 0),
      no_dodges: Number(record.no_dodges || 0),
      riddle_attempts: Number(record.riddle_attempts || 0),
      foods: Array.isArray(record.foods) ? record.foods : [],
      gifts: Array.isArray(record.gifts) ? record.gifts : [],
      payload: record.payload && typeof record.payload === 'object' ? record.payload : {},
      created_at: record.created_at || now,
      updated_at: now
    };
    list.unshift(clean);
    writeStore(list, storage);
    return clean;
  }

  function updateReport(id, patch, seedRecord, storage) {
    if (!id) return null;
    const list = readStore(storage);
    const idx = list.findIndex(x => x && x.id === id);
    const now = new Date().toISOString();
    const existing = idx >= 0
      ? list[idx]
      : (seedRecord ? { ...seedRecord, id } : {
          id,
          mode: patch.mode || 'proposal',
          to_name: patch.to_name || '',
          from_name: patch.from_name || '',
          status: 'created',
          open_count: 0,
          no_dodges: 0,
          riddle_attempts: 0,
          foods: [],
          gifts: [],
          payload: {},
          created_at: now
        });

    const curRank = STATUS_ORDER[existing.status] || 1;
    const nextRank = STATUS_ORDER[patch.status] || 0;
    const nextStatus = nextRank >= curRank ? patch.status : existing.status;

    const nextPayload = {
      ...(existing.payload || {}),
      ...(patch.payload || {})
    };
    if (patch.append_entry) {
      const entries = Array.isArray(nextPayload.entries) ? [...nextPayload.entries] : [];
      entries.unshift({ ...patch.append_entry, at: patch.append_entry.at || now });
      nextPayload.entries = entries.slice(0, MAX_ENTRIES);
    }

    const updated = {
      ...existing,
      ...patch,
      id,
      status: nextStatus,
      open_count: patch.increment_open ? Number(existing.open_count || 0) + 1 : Number(existing.open_count || 0),
      no_dodges: Math.max(Number(existing.no_dodges || 0), Number(patch.no_dodges || 0)),
      riddle_attempts: Math.max(Number(existing.riddle_attempts || 0), Number(patch.riddle_attempts || 0)),
      payload: nextPayload,
      opened_at: existing.opened_at || (patch.status === 'opened' || patch.increment_open ? now : null),
      last_opened_at: patch.increment_open ? now : (existing.last_opened_at || null),
      accepted_at: existing.accepted_at || (patch.status === 'accepted' ? now : null),
      confirmed_at: patch.status === 'confirmed' ? (existing.confirmed_at || now) : existing.confirmed_at,
      updated_at: now
    };
    delete updated.append_entry;
    delete updated.increment_open;

    if (idx >= 0) {
      list[idx] = updated;
    } else {
      list.unshift(updated);
    }
    writeStore(list, storage);
    return updated;
  }

  function deleteReport(id, storage) {
    const list = readStore(storage).filter(x => x && x.id !== id);
    writeStore(list, storage);
    return list;
  }

  function clearReports(storage) {
    writeStore([], storage);
  }

  // ---------- Supabase RPC Layer (Strict Per-Owner Isolation) ----------
  async function callSupabaseRpc(fnName, params) {
    if (typeof fetch !== 'function') return { ok: false, status: 0, error: 'no_fetch' };
    try {
      const res = await fetch(`${SUPABASE_URL}/rest/v1/rpc/${fnName}`, {
        method: 'POST',
        headers: {
          apikey: SUPABASE_ANON_KEY,
          Authorization: `Bearer ${SUPABASE_ANON_KEY}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify(params || {})
      });
      const text = await res.text();
      let data = null;
      try { data = text ? JSON.parse(text) : null; } catch (e) {}
      if (res.ok) {
        supabaseState = 'connected';
        return { ok: true, status: res.status, data };
      }
      if (res.status === 404 || (data && data.code === 'PGRST202')) {
        supabaseState = 'needs_sql';
      }
      return { ok: false, status: res.status, data, error: (data && data.message) || text };
    } catch (e) {
      supabaseState = 'offline';
      return { ok: false, status: 0, error: e.message };
    }
  }

  function getSupabaseState() {
    return supabaseState;
  }

  async function cloudSaveWish(record) {
    const local = saveNewReport(record);
    const ownerKey = getOrCreateOwnerKey();
    const res = await callSupabaseRpc('upsert_wish_by_owner', {
      p_id: record.id,
      p_owner_key: ownerKey,
      p_mode: record.mode || 'proposal',
      p_to_name: record.to_name || '',
      p_from_name: record.from_name || '',
      p_whatsapp: record.whatsapp || '',
      p_question: record.question || '',
      p_love_note: record.love_note || '',
      p_theme: record.theme || 'pink',
      p_match_score: Number(record.match_score || 98),
      p_payload: record.payload || {}
    });
    if (res.ok && res.data && res.data.ok && res.data.wish) {
      return saveNewReport(res.data.wish);
    }
    return local;
  }

  async function cloudGetWish(id) {
    if (!id) return null;
    const res = await callSupabaseRpc('get_wish_by_link', { p_id: id });
    if (res.ok && res.data && res.data.ok && res.data.wish) {
      return res.data.wish;
    }
    return getReport(id);
  }

  async function cloudUpdateWish(id, patch, seedRecord) {
    const local = updateReport(id, patch, seedRecord);
    const res = await callSupabaseRpc('submit_wish_response', {
      p_id: id,
      p_status: patch.status || null,
      p_increment_open: Boolean(patch.increment_open),
      p_no_dodges: patch.no_dodges !== undefined ? Number(patch.no_dodges) : null,
      p_riddle_attempts: patch.riddle_attempts !== undefined ? Number(patch.riddle_attempts) : null,
      p_math_question: patch.math_question || null,
      p_math_answer: patch.math_answer || null,
      p_date_day: patch.date_day || null,
      p_date_time: patch.date_time || null,
      p_time_slot: patch.time_slot || null,
      p_when_formatted: patch.when_formatted || null,
      p_location: patch.location || null,
      p_foods: Array.isArray(patch.foods) ? patch.foods : null,
      p_gifts: Array.isArray(patch.gifts) ? patch.gifts : null,
      p_dress_code: patch.dress_code || null,
      p_reply_note: patch.reply_note || null,
      p_summary_text: patch.summary_text || null,
      p_append_entry: patch.append_entry || null
    });
    if (res.ok && res.data && res.data.ok && res.data.wish) {
      return saveNewReport(res.data.wish);
    }
    return local;
  }

  async function cloudListMyWishes() {
    const ownerKey = getOrCreateOwnerKey();
    const res = await callSupabaseRpc('list_my_wishes', { p_owner_key: ownerKey });
    if (res.ok && res.data && res.data.ok && Array.isArray(res.data.wishes)) {
      const localList = readStore();
      const map = new Map();
      localList.forEach(item => { if (item && item.id) map.set(item.id, item); });
      res.data.wishes.forEach(item => { if (item && item.id) map.set(item.id, item); });
      const merged = Array.from(map.values()).sort((a, b) =>
        String(b.updated_at || b.created_at || '').localeCompare(String(a.updated_at || a.created_at || ''))
      );
      writeStore(merged);
      return merged;
    }
    return getAllReports();
  }

  async function cloudDeleteWish(id) {
    deleteReport(id);
    const ownerKey = getOrCreateOwnerKey();
    await callSupabaseRpc('delete_my_wish', { p_id: id, p_owner_key: ownerKey });
    return getAllReports();
  }

  async function cloudListMyAsciiPortraits(storage) {
    const localList = [];
    const s = storage || (typeof localStorage !== 'undefined' ? localStorage : null);
    if (s) {
      try {
        const raw = s.getItem('zuu_ascii_portraits_v1');
        const parsed = raw ? JSON.parse(raw) : [];
        if (Array.isArray(parsed)) localList.push(...parsed);
      } catch (e) {}
    }
    let cloudList = [];
    const res = await callSupabaseRpc('list_my_portraits', { p_owner_key: getOrCreateOwnerKey(s) });
    if (res.ok && res.data && res.data.ok && Array.isArray(res.data.portraits)) {
      cloudList = res.data.portraits;
    }
    const idRe = /^[a-zA-Z0-9_-]{3,64}$/;
    const map = new Map();
    [...localList, ...cloudList].forEach(p => {
      if (p && typeof p.id === 'string' && idRe.test(p.id.trim())) {
        const cleanId = p.id.trim();
        map.set(cleanId, {
          id: cleanId,
          title: String(p.title || 'Untitled Portrait').slice(0, 80),
          created_at: p.created_at || p.updated_at || ''
        });
      }
    });
    return Array.from(map.values()).sort((a, b) =>
      String(b.created_at || '').localeCompare(String(a.created_at || ''))
    );
  }

  return {
    SUPABASE_URL,
    SUPABASE_ANON_KEY,
    STORAGE_KEY,
    OWNER_KEY_STORAGE,
    STATUS_ORDER,
    escapeHtml,
    getOrCreateOwnerKey,
    encodePayload,
    decodePayload,
    compactRecordForUrl,
    expandCompactPayload,
    buildShareUrl,
    buildReplySyncUrl,
    normalizeWhatsApp,
    getLocalDateString,
    getAllReports,
    getReport,
    saveNewReport,
    updateReport,
    deleteReport,
    clearReports,
    callSupabaseRpc,
    getSupabaseState,
    cloudSaveWish,
    cloudGetWish,
    cloudUpdateWish,
    cloudListMyWishes,
    cloudDeleteWish,
    cloudListMyAsciiPortraits
  };
});
