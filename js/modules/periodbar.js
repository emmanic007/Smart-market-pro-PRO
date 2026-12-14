'use strict';
/* ═══════════════ PERIODBAR — filtre de période (jour, semaine, mois, année, mois/année précis, dates libres) ═══════════════ */
const PeriodBar = {
  _s: {}, _cb: {},
  state(p) { return this._s[p] || (this._s[p] = { mode: 'all', month: new Date().toISOString().slice(0, 7), year: new Date().getFullYear(), from: '', to: '' }); },
  // Plage active : {a, b} en millisecondes (b exclu), ou null = tout
  range(p) {
    const s = this.state(p), now = new Date(), sod = d => new Date(d.getFullYear(), d.getMonth(), d.getDate()), t = sod(now);
    const day = n => new Date(t.getFullYear(), t.getMonth(), t.getDate() + n).getTime();
    switch (s.mode) {
      case 'today': return { a: t.getTime(), b: day(1) };
      case 'week': return { a: day(-6), b: day(1) };
      case 'month': return { a: new Date(now.getFullYear(), now.getMonth(), 1).getTime(), b: day(1) };
      case 'pmonth': { if (!s.month) return null; const [y, m] = s.month.split('-').map(Number); return { a: new Date(y, m - 1, 1).getTime(), b: new Date(y, m, 1).getTime() }; }
      case 'year': return { a: new Date(now.getFullYear(), 0, 1).getTime(), b: day(1) };
      case 'pyear': { const y = Number(s.year) || now.getFullYear(); return { a: new Date(y, 0, 1).getTime(), b: new Date(y + 1, 0, 1).getTime() }; }
      case 'custom': {
        if (!s.from && !s.to) return null;
        const a = s.from ? new Date(s.from + 'T00:00:00').getTime() : 0, b = s.to ? new Date(s.to + 'T23:59:59').getTime() + 1 : day(1);
        return { a, b };
      }
      default: return null;
    }
  },
  inRange(p, dateStr) { const r = this.range(p); if (!r) return true; const x = new Date(dateStr).getTime(); return x >= r.a && x < r.b; },
  label(p) {
    const s = this.state(p), L = { all: 'Toutes les périodes', today: "Aujourd'hui", week: '7 derniers jours', month: 'Ce mois', year: 'Cette année' };
    if (s.mode === 'pmonth' && s.month) { const [y, m] = s.month.split('-').map(Number); return new Date(y, m - 1, 1).toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' }); }
    if (s.mode === 'pyear') return 'Année ' + s.year;
    if (s.mode === 'custom') return 'Du ' + (s.from || '…') + ' au ' + (s.to || "aujourd'hui");
    return L[s.mode] || '';
  },
  // Insère la barre juste avant le tableau
  mount(p, tableSel, onChange) {
    this._cb[p] = onChange;
    if (document.getElementById('pb-' + p)) return;
    const tb = document.querySelector(tableSel); if (!tb) return;
    const host = tb.closest('.table-wrap') || tb;
    const s = this.state(p), opt = (v, l) => `<option value="${v}"${s.mode === v ? ' selected' : ''}>${l}</option>`;
    const d = document.createElement('div');
    d.id = 'pb-' + p; d.style.cssText = 'margin-bottom:12px';
    d.innerHTML = `<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(140px,1fr));gap:10px">
      <div class="form-group" style="margin:0"><label class="form-label">Période</label><select data-pb="mode" onchange="PeriodBar.change('${p}')">
        ${opt('all', 'Tout')}${opt('today', "Aujourd'hui")}${opt('week', '7 derniers jours')}${opt('month', 'Ce mois')}${opt('pmonth', 'Un mois précis')}${opt('year', 'Cette année')}${opt('pyear', 'Une année précise')}${opt('custom', 'Dates personnalisées')}</select></div>
      <div class="form-group" data-w="pmonth" style="margin:0;display:none"><label class="form-label">Mois</label><input type="month" data-pb="month" value="${s.month}" onchange="PeriodBar.change('${p}')"></div>
      <div class="form-group" data-w="pyear" style="margin:0;display:none"><label class="form-label">Année</label><input type="number" data-pb="year" min="2000" max="2100" value="${s.year}" onchange="PeriodBar.change('${p}')"></div>
      <div class="form-group" data-w="custom" style="margin:0;display:none"><label class="form-label">Du</label><input type="date" data-pb="from" onchange="PeriodBar.change('${p}')"></div>
      <div class="form-group" data-w="custom" style="margin:0;display:none"><label class="form-label">Au</label><input type="date" data-pb="to" onchange="PeriodBar.change('${p}')"></div>
    </div><div id="pb-${p}-sum" style="margin-top:10px;font-size:.8rem;color:var(--text2,var(--text3))"></div>`;
    host.parentNode.insertBefore(d, host);
  },
  change(p) {
    const bar = document.getElementById('pb-' + p); if (!bar) return;
    const s = this.state(p), g = k => bar.querySelector(`[data-pb="${k}"]`).value;
    s.mode = g('mode'); s.month = g('month'); s.year = g('year'); s.from = g('from'); s.to = g('to');
    bar.querySelectorAll('[data-w]').forEach(w => { w.style.display = (w.dataset.w === s.mode) ? '' : 'none'; });
    if (this._cb[p]) this._cb[p]();
  },
  summary(p, html) { const el = document.getElementById('pb-' + p + '-sum'); if (el) el.innerHTML = html; }
};
