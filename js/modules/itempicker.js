'use strict';
/* ═══════════════ ITEMPICKER — choix d'un produit en UN seul appui (sans bouton « Effectué ») ═══════════════ */
const ItemPicker = {
  open(selId, opt) {
    document.getElementById('ip-overlay')?.remove();
    const sel = document.getElementById(selId); if (!sel) return;
    const locale = I18n._lang === 'en' ? 'en' : 'fr', e = Utils.esc;
    this._sel = selId; this._cur = sel.value;
    this._avail = (opt && opt.line !== undefined) ? (i => DeferredSales._left(i.id, opt.line)) : (i => i.qty);
    this._items = [...DB.data.items.filter(i => this._avail(i) > 0 || i.id === sel.value)].sort((a, b) => a.name.localeCompare(b.name, locale, { sensitivity: 'base' }));
    const d = document.createElement('div');
    d.id = 'ip-overlay';
    d.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,.75);z-index:99999;display:flex;align-items:flex-end;justify-content:center';
    d.onclick = ev => { if (ev.target === d) this.close(); };
    d.innerHTML = '<div style="background:var(--bg2,#0b1117);border:1px solid var(--border,#2a3441);border-radius:18px 18px 0 0;width:100%;max-width:560px;max-height:82vh;display:flex;flex-direction:column;padding:12px 12px calc(12px + env(safe-area-inset-bottom,0px))">' +
      '<div style="display:flex;gap:8px;margin-bottom:8px"><input type="search" id="ip-q" placeholder="Rechercher un article..." autocomplete="off" style="flex:1;font-size:.9rem" oninput="ItemPicker.render()"><button type="button" class="btn btn-ghost" onclick="ItemPicker.close()">Fermer</button></div>' +
      '<div id="ip-list" style="overflow-y:auto;-webkit-overflow-scrolling:touch;flex:1"></div></div>';
    document.body.appendChild(d);
    this.render();
  },
  render() {
    const box = document.getElementById('ip-list'); if (!box) return;
    const q = (document.getElementById('ip-q')?.value || '').trim().toLowerCase(), e = Utils.esc;
    const nz = s => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, ''), qs = nz(q).split(/\s+/).filter(Boolean);
    const l = qs.length ? this._items.filter(i => qs.every(w => nz(i.name).includes(w))) : this._items;
    box.innerHTML = l.length ? l.map(i => `<div onclick="ItemPicker.pick('${e(i.id)}')" style="display:flex;justify-content:space-between;gap:10px;padding:13px 10px;border-bottom:1px solid var(--border,#1f2933);cursor:pointer;${i.id === this._cur ? 'background:rgba(0,230,118,.12);' : ''}"><span style="font-weight:600">${e(i.name)}</span><span style="opacity:.65;white-space:nowrap;font-size:.8rem">dispo : ${e(Formats.qtyText(this._avail(i)) + (i.unit ? ' ' + i.unit : ''))}</span></div>`).join('')
      : '<div style="text-align:center;opacity:.6;padding:24px;font-size:.85rem">Aucun article trouvé.</div>';
  },
  pick(id) {
    const sel = document.getElementById(this._sel);
    if (sel) { sel.value = id; sel.dispatchEvent(new Event('change', { bubbles: true })); }
    this.close();
  },
  close() { document.getElementById('ip-overlay')?.remove(); },
  // Met le texte du bouton à jour (nom du produit choisi)
  sync(selId) {
    const sel = document.getElementById(selId), btn = document.getElementById(selId + '-btn'); if (!sel || !btn) return;
    const it = DB.data.items.find(i => i.id === sel.value);
    const m = /^def-item-(\d+)$/.exec(selId), left = (it && m) ? DeferredSales._left(it.id, +m[1]) : (it ? it.qty : 0);
    btn.textContent = it ? `${it.name} (dispo : ${Formats.qtyText(left)}${it.unit ? ' ' + it.unit : ''})` : '— Choisir un article —';
  }
};
