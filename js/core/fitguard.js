'use strict';
/* ═══════════════ FITGUARD — détecte et corrige un contenu qui dépasse de l'écran ═══════════════ */
const FitGuard = {
  KEY: 'SMP_OVERFLOW',
  _clipped(e, c) {                      // un élément dans une zone qui défile ou qui coupe n'est pas un problème
    for (let p = e.parentElement; p && p !== c; p = p.parentElement) {
      const o = getComputedStyle(p).overflowX; if (o !== 'visible') return true;
    }
    return false;
  },
  worst() {
    const c = document.querySelector('.container'); if (!c) return null;
    const W = document.documentElement.clientWidth; let w = null;
    c.querySelectorAll('*').forEach(e => {
      if (e.closest('svg')) return;
      const r = e.getBoundingClientRect(); if (r.width <= 0 || r.right <= W + 2) return;
      const cs = getComputedStyle(e); if (cs.position === 'fixed' || cs.display === 'none' || this._clipped(e, c)) return;
      if (!w || r.right > w.right) w = { e, right: Math.round(r.right), W };
    });
    return w;
  },
  check() {
    try {
      const root = document.documentElement;
      root.classList.remove('fit-fix');
      let w = this.worst();
      if (!w) return;
      root.classList.add('fit-fix');                                   // correction automatique
      const after = this.worst();
      const e = w.e;
      localStorage.setItem(this.KEY, JSON.stringify({
        t: new Date().toISOString(), tab: (document.querySelector('.nav-tab.active') || {}).id || '', w: w.W, right: w.right, fixed: !after,
        el: (e.tagName + '.' + String(e.className && e.className.baseVal === undefined ? e.className : '').slice(0, 50) + (e.id ? '#' + e.id : '')).slice(0, 90)
      }));
    } catch (_) {}
  },
  last() { try { return JSON.parse(localStorage.getItem(this.KEY) || 'null'); } catch (_) { return null; } },
  _timer: null,
  later(ms) { clearTimeout(this._timer); this._timer = setTimeout(() => this.check(), ms || 500); },
  init() {
    if (typeof UI !== 'undefined' && UI.switchTab && !UI._fgWrapped) {
      const o = UI.switchTab; UI._fgWrapped = true;
      UI.switchTab = function () { const r = o.apply(this, arguments); FitGuard.later(600); return r; };
    }
    window.addEventListener('resize', () => this.later(400));
    window.addEventListener('orientationchange', () => this.later(600));
    document.addEventListener('visibilitychange', () => { if (!document.hidden) this.later(600); });
    this.later(1500);
  }
};
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => FitGuard.init()); else FitGuard.init();
