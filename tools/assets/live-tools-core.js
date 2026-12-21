(function(w,d){
  'use strict';
  const API_BASE = 'https://tools-api.beleaded.com';

  function esc(val){
    return String(val == null ? '' : val)
      .replace(/&/g,'&amp;')
      .replace(/</g,'&lt;')
      .replace(/>/g,'&gt;')
      .replace(/"/g,'&quot;')
      .replace(/'/g,'&#39;');
  }

  function cleanTarget(raw){
    let s = String(raw || '').trim().toLowerCase();
    if (!s) return '';
    if (s.includes('@')) s = s.split('@').pop() || '';
    s = s.replace(/^https?:\/\//i, '');
    s = s.split(/[\/?#]/)[0];
    s = s.replace(/:\d+$/, '');
    s = s.replace(/\.$/, '');
    return s.trim();
  }

  function isIPv4(s){
    if (!/^\d{1,3}(\.\d{1,3}){3}$/.test(s)) return false;
    return s.split('.').every(p => { const n = Number(p); return n >= 0 && n <= 255; });
  }

  function isDomain(s){
    return /^(?=.{1,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/i.test(s);
  }

  async function fetchJson(url, opts){
    const o = opts || {};
    const timeoutMs = o.timeoutMs || 25000;
    const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const timer = ctrl ? setTimeout(() => ctrl.abort(), timeoutMs) : null;
    try {
      const res = await fetch(url, {
        method: o.method || 'GET',
        headers: Object.assign({ 'Accept': 'application/json' }, o.headers || {}),
        body: o.body,
        mode: 'cors',
        signal: ctrl ? ctrl.signal : undefined
      });
      const text = await res.text();
      let data = null;
      try { data = text ? JSON.parse(text) : null; } catch(_) {}
      if (!res.ok) {
        const msg = (data && (data.error || data.message)) || ('Request failed with HTTP ' + res.status);
        throw new Error(msg);
      }
      if (!data || typeof data !== 'object') {
        throw new Error('The API returned an empty or invalid JSON response.');
      }
      return data;
    } catch (err) {
      if (err && err.name === 'AbortError') {
        throw new Error('The lookup timed out. Please try again in a few seconds.');
      }
      if (err instanceof TypeError) {
        throw new Error('Could not reach the live lookup API. Please check your connection and try again.');
      }
      throw err;
    } finally {
      if (timer) clearTimeout(timer);
    }
  }

  function createRecent(storageKey, container, onPick){
    const MAX = 6;
    function load(){
      try {
        const arr = JSON.parse(w.localStorage.getItem(storageKey) || '[]');
        return Array.isArray(arr) ? arr.filter(x => typeof x === 'string' && x.trim()) : [];
      } catch(_) { return []; }
    }
    function save(val){
      const v = String(val || '').trim();
      if (!v) return;
      const list = [v].concat(load().filter(x => x !== v)).slice(0, MAX);
      try { w.localStorage.setItem(storageKey, JSON.stringify(list)); } catch(_) {}
      render();
    }
    function render(){
      if (!container) return;
      const list = load();
      if (!list.length) { container.hidden = true; container.innerHTML = ''; return; }
      container.hidden = false;
      container.innerHTML = '<span>Recent:</span> ' + list.map(v =>
        '<button type="button" class="t-lnk" data-recent="' + esc(v) + '">' + esc(v) + '</button>'
      ).join(' ');
      container.querySelectorAll('[data-recent]').forEach(btn => {
        btn.addEventListener('click', () => onPick(btn.getAttribute('data-recent')));
      });
    }
    render();
    return { save, render, load };
  }

  async function copyText(text, btn, labelAfter){
    const str = String(text || '');
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(str);
      } else {
        const ta = d.createElement('textarea');
        ta.value = str;
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        d.body.appendChild(ta);
        ta.select();
        d.execCommand('copy');
        ta.remove();
      }
      if (btn) {
        const orig = btn.textContent;
        btn.textContent = labelAfter || 'Copied';
        setTimeout(() => { btn.textContent = orig; }, 1600);
      }
      const live = d.getElementById('copy-status');
      if (live) live.textContent = 'Copied to clipboard.';
    } catch(_) {}
  }

  function updateQuery(paramName, val){
    try {
      const u = new URL(w.location.href);
      if (val) u.searchParams.set(paramName, val);
      else u.searchParams.delete(paramName);
      w.history.replaceState({}, '', u.toString());
    } catch(_) {}
  }

  function readQuery(names){
    try {
      const sp = new URLSearchParams(w.location.search);
      for (let i = 0; i < names.length; i++) {
        const v = sp.get(names[i]);
        if (v && v.trim()) return v.trim();
      }
    } catch(_) {}
    return '';
  }

  function renderLoading(el, msg){
    el.innerHTML = '<div class="lt-loading"><span class="lt-spinner" aria-hidden="true"></span><span>' + esc(msg) + '</span></div>';
  }

  function renderError(el, msg){
    el.innerHTML = '<div class="lt-banner fail"><div><strong>Check could not be completed</strong><p>' + esc(msg) + '</p></div></div>';
  }

  w.BeLeadedLiveTools = {
    API_BASE,
    esc,
    cleanTarget,
    isIPv4,
    isDomain,
    fetchJson,
    createRecent,
    copyText,
    updateQuery,
    readQuery,
    renderLoading,
    renderError
  };
})(window, document);
