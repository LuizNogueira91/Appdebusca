// SCMT — utilitários gerais (formatação, DOM, datas, ids)
'use strict';
const U = (() => {
  const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const uuid = () => (crypto.randomUUID ? crypto.randomUUID() : 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0; return (c === 'x' ? r : (r & 3) | 8).toString(16);
  }));
  const nf = (d) => new Intl.NumberFormat('pt-BR', { minimumFractionDigits: 0, maximumFractionDigits: d });
  const num = (v, d = 2) => (v == null || v === '' || isNaN(v) ? '—' : nf(d).format(Number(v)));
  const kg = (v) => (v == null || isNaN(v) ? '—' : num(v, 2) + ' kg');
  const brl = (v) => (v == null || v === '' || isNaN(v) ? '—' : new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(v));
  const parseNum = (s) => {
    if (s == null || s === '') return null;
    if (typeof s === 'number') return s;
    let t = String(s).trim().replace(/\s/g, '');
    if (/,/.test(t)) t = t.replace(/\./g, '').replace(',', '.');
    const n = Number(t);
    return isNaN(n) ? null : n;
  };
  const round = (v, d = 3) => { const f = 10 ** d; return Math.round((Number(v) + Number.EPSILON) * f) / f; };
  const nowISO = () => new Date().toISOString();
  const pad = (n) => String(n).padStart(2, '0');
  const dt = (iso) => { if (!iso) return '—'; const d = new Date(iso); return `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()} ${pad(d.getHours())}:${pad(d.getMinutes())}`; };
  const d = (iso) => { if (!iso) return '—'; const x = new Date(iso.length === 10 ? iso + 'T12:00:00' : iso); return `${pad(x.getDate())}/${pad(x.getMonth() + 1)}/${x.getFullYear()}`; };
  const localInput = (date = new Date()) => `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
  const today = () => localInput().slice(0, 10);
  const hash36 = (s) => { // FNV-1a 64 bits aproximado (2 x 32) em base 36
    let h1 = 0x811c9dc5, h2 = 0x01000193 ^ 0x9e3779b9;
    for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); h1 = Math.imul(h1 ^ c, 16777619) >>> 0; h2 = Math.imul(h2 ^ c, 2246822519) >>> 0; }
    return (h1.toString(36) + h2.toString(36)).toUpperCase().replace(/[^0-9A-Z]/g, '').padStart(8, '0').slice(0, 8);
  };
  const groupBy = (arr, fn) => arr.reduce((m, x) => { const k = fn(x); (m[k] = m[k] || []).push(x); return m; }, {});
  const sum = (arr, fn) => arr.reduce((s, x) => s + (Number(fn(x)) || 0), 0);
  const byId = (arr) => Object.fromEntries(arr.map((x) => [x.id, x]));
  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
  const debounce = (fn, ms = 250) => { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; };
  const norm = (s) => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const clone = (o) => (typeof structuredClone === 'function' ? structuredClone(o) : JSON.parse(JSON.stringify(o)));
  const startOfWeek = (x) => { const d0 = new Date(x); const wd = (d0.getDay() + 6) % 7; d0.setDate(d0.getDate() - wd); d0.setHours(0, 0, 0, 0); return d0; };
  const sha256 = async (txt) => { const b = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(txt)); return [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, '0')).join(''); };
  const fileToDataURL = (f) => new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = rej; r.readAsDataURL(f); });
  // Agrupa quantidades por unidade, sem somar unidades diferentes: { PC: 10, M: 36 }
  const qtdPorUnidade = (rows, qtdFn, unFn) => { const m = {}; rows.forEach((r) => { const u = unFn(r) || '?'; m[u] = (m[u] || 0) + (Number(qtdFn(r)) || 0); }); return m; };
  const fmtUnidades = (m) => { const e = Object.entries(m).filter(([, v]) => Math.abs(v) > 1e-9); return e.length ? e.map(([u, v]) => `${num(v, 3)} ${u}`).join(' · ') : '0'; };
  return { esc, uuid, num, kg, brl, parseNum, round, nowISO, dt, d, localInput, today, hash36, groupBy, sum, byId, $, $$, debounce, norm, clone, startOfWeek, sha256, fileToDataURL, qtdPorUnidade, fmtUnidades };
})();
