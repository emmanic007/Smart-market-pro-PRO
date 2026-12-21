'use strict';
/* ═══════════════ ARRIVAGE — bon de réception : ajoute du stock à des produits EXISTANTS, sans retaper les noms ═══════════════
   Coût d'achat : moyenne pondérée par défaut (ancien stock + nouvel arrivage), ou « remplacer », ou « garder ».
   Détecte aussi les noms proches d'un produit existant (« coca » / « Coca-Cola ») pour éviter les doublons. */
const Arrival = {
  _lines: [], _id: 0, _clear: false,
  FM() { return typeof Formats !== 'undefined'; },
  r(x) { return this.FM() ? Formats.r(x) : Math.round(x * 1e6) / 1e6; },
  $(n) { return Utils.currency(Math.round((Number(n) || 0) * 100) / 100); },
  qt(n) { return this.FM() ? Formats.qtyText(n) : String(Math.round(n * 1000) / 1000); },
  r2(x) { return Math.round(x * 100) / 100; },
  ceil25(x) { return Math.ceil(x / 25 - 1e-9) * 25; },

  /* ── Noms proches ── */
  norm(s) { return String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, ' ').trim(); },
  key(s) { return this.norm(s).split(' ').filter(Boolean).map(w => (w.length > 3 && w.endsWith('s')) ? w.slice(0, -1) : w).sort().join(' '); },
  lev(a, b) {
    const m = a.length, n = b.length; if (!m) return n; if (!n) return m;
    let p = Array.from({ length: n + 1 }, (_, j) => j);
    for (let i = 1; i <= m; i++) { const c = [i]; for (let j = 1; j <= n; j++) c[j] = Math.min(p[j] + 1, c[j - 1] + 1, p[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); p = c; }
    return p[n];
  },
  findSimilar(name) {
    const low = String(name).trim().toLowerCase(), n = this.norm(name), k = this.key(name);
    if (n.length < 3) return [];
    return DB.data.items.filter(i => {
      if (i.name.trim().toLowerCase() === low) return false;
      const nn = this.norm(i.name), m = Math.min(n.length, nn.length);
      if (this.key(i.name) === k) return true;
      if (m >= 4 && (nn.includes(n) || n.includes(nn))) return true;
      return m >= 5 && this.lev(n, nn) <= 2;
    });
  },
  async askDuplicate(name, item) {
    return SmpModal.confirm(`« ${name} » ressemble à « ${item.name} » (stock : ${this.qt(item.qty)}${item.unit ? ' ' + item.unit : ''}).\n\nEst-ce le même produit ? Si oui, la quantité s'ajoutera à son stock dans un arrivage.`,
      { title: 'Produit déjà existant ?', icon: '🔎', okLabel: `Oui, c'est « ${item.name} »`, cancelLabel: 'Non, nouveau produit' });
  },

  /* ── Calculs d'une ligne ── */
  units(it) { return this.FM() ? Formats.list(it) : [{ id: '', name: 'unité', n: 1, price: it.sell }]; },
  calc(l) {
    const it = DB.data.items.find(i => i.id === l.itemId); if (!it) return null;
    const us = this.units(it), u = us.find(x => x.id === (l.unit || '')) || us[0];
    const qty = Number(l.qty) || 0, price = Number(l.price), qb = this.r(qty * u.n);
    const uc = (u.n > 0 && !isNaN(price) && l.price !== '') ? price / u.n : NaN;
    const oq = Math.max(0, it.qty); let nb = it.buy;
    if (!isNaN(uc) && l.policy !== 'keep') nb = (l.policy === 'replace' || oq <= 0 || qb <= 0) ? uc : (oq * it.buy + qb * uc) / (oq + qb);
    nb = this.r2(nb);
    const sell = (l.upd && l.sugg) ? l.sugg : it.sell;
    return { it, u, qty, qb, uc, nb, sell, newQty: this.r(it.qty + qb) };
  },
  suggest(c) {   // prix de vente qui garde l'ancienne marge
    const it = c.it; if (!(it.sell > 0) || !(c.nb > it.buy)) return null;
    const m = (it.sell - it.buy) / it.sell; if (m >= 0.95 || m < 0) return null;
    return this.ceil25(c.nb / (1 - m));
  },
  preview(l) {
    const c = this.calc(l), el = document.getElementById('arr-prev-' + l.id); if (!el) return;
    if (!c) { el.innerHTML = ''; return; }
    l.sugg = this.suggest(c);
    const it = c.it, m0 = it.sell > 0 ? (it.sell - it.buy) / it.sell * 100 : null, m1 = c.sell > 0 ? (c.sell - c.nb) / c.sell * 100 : null;
    const pc = x => x === null ? '—' : (Math.round(x * 10) / 10).toString().replace('.', ',') + ' %';
    let h = `<div>Stock : ${this.qt(it.qty)} → <strong>${this.qt(c.newQty)}</strong>${it.unit ? ' ' + Utils.esc(it.unit) : ''}${c.u.n !== 1 ? ` (+${this.qt(c.qb)})` : ''}</div>`;
    if (!isNaN(c.uc)) h += `<div>Coût unitaire : ${this.$(it.buy)} → <strong>${this.$(c.nb)}</strong>${l.policy === 'avg' && it.qty > 0 && c.nb !== this.r2(c.uc) ? ' <span style="opacity:.7">(moyenne avec le nouveau prix ' + this.$(c.uc) + ')</span>' : ''}</div>`;
    if (m1 !== null) h += `<div>Marge : ${pc(m0)} → <strong style="color:${m1 < 0 ? 'var(--danger)' : (m1 < 10 ? 'var(--warning)' : 'var(--accent)')}">${pc(m1)}</strong></div>`;
    if (c.nb >= it.sell && it.sell > 0 && !l.upd) h += `<div style="color:var(--danger);font-weight:700">Attention : le coût (${this.$(c.nb)}) dépasse le prix de vente (${this.$(it.sell)}).</div>`;
    if (l.sugg && l.sugg > it.sell && !isNaN(c.uc)) h += `<label style="display:flex;gap:8px;align-items:center;margin-top:6px;cursor:pointer"><input type="checkbox" style="width:auto;margin:0" ${l.upd ? 'checked' : ''} onchange="Arrival.set(${l.id},'upd',this.checked)"> Remonter le prix de vente à ${this.$(l.sugg)} (même marge qu'avant)</label>`;
    el.innerHTML = h;
  },

  /* ── Écran ── */
  open() { this._lines = []; this._clear = false; this.addLine(); this.show(); },
  openWith(item, qtyBase, unitCost) {
    this._lines = [{ id: ++this._id, itemId: item.id, unit: '', qty: qtyBase, price: unitCost, policy: 'avg', upd: false, sugg: null }];
    this._clear = true; this.show();
  },
  // Un produit scanné pendant l'arrivage : ajoute une ligne, ou +1 sur la ligne existante
  scanned(it) {
    let l = this._lines.find(x => x.itemId === it.id);
    if (l) l.qty = (Number(l.qty) || 0) + 1;
    else { l = this._lines.find(x => !x.itemId); if (!l) { this.addLine(); l = this._lines[this._lines.length - 1]; } l.itemId = it.id; l.unit = ''; l.qty = 1; if (l.price === '') l.price = it.buy || ''; }
    this.renderLines(); UI.toast(`${it.name} : ${this.qt(l.qty)}`, 'success');
  },
  addLine() { this._lines.push({ id: ++this._id, itemId: '', unit: '', qty: '', price: '', policy: 'avg', upd: false, sugg: null }); },
  show() {
    document.getElementById('arr-overlay')?.remove();
    const d = document.createElement('div');
    d.id = 'arr-overlay';
    d.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,.82);z-index:99990;overflow-y:auto;padding:12px';
    const sup = (DB.data.suppliers || []).map(s => `<option value="${Utils.esc(s.id)}">${Utils.esc(s.name)}</option>`).join('');
    d.innerHTML = `<div style="background:var(--bg2,#0b1117);border:1px solid var(--border,#2a3441);border-radius:16px;padding:16px;max-width:640px;margin:0 auto 40px">
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:12px"><h3 style="margin:0">Nouvel arrivage</h3>
        <div style="display:flex;gap:6px"><button type="button" class="btn btn-ghost btn-sm" onclick="Arrival.openHistory()">Historique</button><button type="button" class="btn btn-ghost btn-sm" onclick="Arrival.close()">✕</button></div></div>
      <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:10px;margin-bottom:12px">
        <div class="form-group" style="margin:0"><label class="form-label">Date</label><input type="date" id="arr-date" value="${new Date().toISOString().slice(0, 10)}"></div>
        <div class="form-group" style="margin:0"><label class="form-label">Fournisseur</label><select id="arr-sup"><option value="">—</option>${sup}</select></div>
        <div class="form-group" style="margin:0"><label class="form-label">Référence (bon, facture)</label><input type="text" id="arr-ref" maxlength="40" placeholder="facultatif"></div></div>
      <div id="arr-lines"></div>
      <button type="button" class="btn btn-secondary" style="width:100%;margin:6px 0 14px" onclick="Arrival.addLine();Arrival.renderLines()">+ Ajouter un produit</button>
      <div style="display:flex;gap:8px"><button type="button" class="btn btn-secondary" style="flex:1" onclick="Arrival.close()">Annuler</button><button type="button" class="btn btn-primary" style="flex:2" onclick="Arrival.save()">Enregistrer l'arrivage</button></div></div>`;
    document.body.appendChild(d);
    this.renderLines();
  },
  close() { document.getElementById('arr-overlay')?.remove(); document.getElementById('arr-pick')?.remove(); },
  renderLines() {
    const box = document.getElementById('arr-lines'); if (!box) return;
    box.innerHTML = this._lines.map((l, idx) => {
      const it = DB.data.items.find(i => i.id === l.itemId), e = Utils.esc;
      const us = it ? this.units(it) : [];
      return `<div style="border:1px solid var(--border,#2a3441);border-radius:12px;padding:10px;margin-bottom:10px">
        <div style="display:flex;gap:8px;margin-bottom:8px"><button type="button" class="btn btn-secondary" style="flex:1;justify-content:flex-start;text-align:left;font-weight:600" onclick="Arrival.pick(${l.id})">${it ? e(it.name) : '— Choisir le produit —'}</button>${this._lines.length > 1 ? `<button type="button" class="btn btn-danger btn-sm" onclick="Arrival.removeLine(${l.id})">✕</button>` : ''}</div>
        <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px">
          <div class="form-group" style="margin:0"><label class="form-label">Quantité reçue</label><input type="number" min="0" step="any" inputmode="decimal" value="${e(l.qty)}" oninput="Arrival.set(${l.id},'qty',this.value)"></div>
          <div class="form-group" style="margin:0"><label class="form-label">En</label><select onchange="Arrival.setUnit(${l.id},this.value)" ${it ? '' : 'disabled'}>${us.map(u => `<option value="${e(u.id)}"${u.id === (l.unit || '') ? ' selected' : ''}>${e(u.name)}${u.n !== 1 ? ' (' + this.qt(u.n) + ')' : ''}</option>`).join('')}</select></div>
          <div class="form-group" style="margin:0"><label class="form-label">Prix d'achat (par ${it ? e((us.find(u => u.id === (l.unit || '')) || us[0]).name) : 'unité'})</label><input type="number" min="0" step="any" inputmode="decimal" value="${e(l.price)}" oninput="Arrival.set(${l.id},'price',this.value)"></div>
          <div class="form-group" style="margin:0"><label class="form-label">Si le prix change</label><select onchange="Arrival.set(${l.id},'policy',this.value)"><option value="avg"${l.policy === 'avg' ? ' selected' : ''}>Moyenne</option><option value="replace"${l.policy === 'replace' ? ' selected' : ''}>Nouveau prix</option><option value="keep"${l.policy === 'keep' ? ' selected' : ''}>Ancien prix</option></select></div></div>
        <div id="arr-prev-${l.id}" style="font-size:.75rem;margin-top:8px;line-height:1.6"></div></div>`;
    }).join('');
    this._lines.forEach(l => this.preview(l));
  },
  removeLine(id) { this._lines = this._lines.filter(l => l.id !== id); this.renderLines(); },
  set(id, f, v) { const l = this._lines.find(x => x.id === id); if (!l) return; l[f] = v; if (f === 'upd') this.preview(l); else { if (f !== 'policy') l.upd = l.upd && f !== 'price'; this.preview(l); } },
  setUnit(id, v) {
    const l = this._lines.find(x => x.id === id), it = l && DB.data.items.find(i => i.id === l.itemId); if (!l) return;
    const old = this.units(it).find(u => u.id === (l.unit || '')) || { n: 1 }; l.unit = v;
    const nu = this.units(it).find(u => u.id === v) || { n: 1 };
    if (l.price !== '' && !isNaN(Number(l.price))) l.price = this.r2(Number(l.price) / old.n * nu.n);   // le prix suit l'unité choisie
    this.renderLines();
  },
  setItem(id, itemId) {
    const l = this._lines.find(x => x.id === id), it = DB.data.items.find(i => i.id === itemId); if (!l || !it) return;
    l.itemId = itemId; l.unit = ''; l.upd = false; if (l.price === '') l.price = it.buy || ''; this.renderLines();
  },
  // Liste de choix d'un produit (un seul appui)
  pick(lineId) {
    document.getElementById('arr-pick')?.remove();
    const d = document.createElement('div');
    d.id = 'arr-pick';
    d.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,.6);z-index:99995;display:flex;align-items:flex-end;justify-content:center';
    d.onclick = ev => { if (ev.target === d) d.remove(); };
    d.innerHTML = '<div style="background:var(--bg2,#0b1117);border:1px solid var(--border,#2a3441);border-radius:18px 18px 0 0;width:100%;max-width:560px;max-height:82vh;display:flex;flex-direction:column;padding:12px 12px calc(12px + env(safe-area-inset-bottom,0px))"><div style="display:flex;gap:8px;margin-bottom:8px"><input type="search" id="arr-q" placeholder="Rechercher un produit..." autocomplete="off" style="flex:1" oninput="Arrival.pickList(' + lineId + ')"><button type="button" class="btn btn-ghost" onclick="document.getElementById(\'arr-pick\').remove()">Fermer</button></div><div id="arr-pl" style="overflow-y:auto;flex:1"></div></div>';
    document.body.appendChild(d);
    this.pickList(lineId);
  },
  pickList(lineId) {
    const q = this.norm(document.getElementById('arr-q')?.value || ''), box = document.getElementById('arr-pl'); if (!box) return;
    const l = [...DB.data.items].sort((a, b) => a.name.localeCompare(b.name, 'fr', { sensitivity: 'base' })).filter(i => !q || q.split(' ').every(w => this.norm(i.name).includes(w)));
    box.innerHTML = l.length ? l.map(i => `<div onclick="Arrival.picked(${lineId},'${Utils.esc(i.id)}')" style="display:flex;justify-content:space-between;gap:10px;padding:13px 10px;border-bottom:1px solid var(--border,#1f2933);cursor:pointer"><span style="font-weight:600">${Utils.esc(i.name)}</span><span style="opacity:.65;white-space:nowrap;font-size:.8rem">stock : ${this.qt(i.qty)}${i.unit ? ' ' + Utils.esc(i.unit) : ''}</span></div>`).join('') : '<div style="text-align:center;opacity:.6;padding:24px;font-size:.85rem">Aucun produit trouvé. Crée-le d\'abord avec « Ajouter ».</div>';
  },
  picked(lineId, itemId) { document.getElementById('arr-pick')?.remove(); this.setItem(lineId, itemId); },

  /* ── Enregistrement ── */
  save() {
    if (!Auth.isAdmin()) return UI.toast(I18n.t('toast_err_admin'), 'danger');
    const L = this._lines.filter(l => l.itemId || l.qty !== '' || l.price !== '');
    if (!L.length) return UI.toast('Ajoute au moins un produit.', 'danger');
    for (const l of L) {
      const c = this.calc(l);
      if (!c) return UI.toast('Choisis le produit de chaque ligne.', 'danger');
      if (!(c.qty > 0)) return UI.toast(`Quantité à saisir pour « ${c.it.name} ».`, 'danger');
      if (l.price === '' || isNaN(Number(l.price)) || Number(l.price) < 0) return UI.toast(`Prix d'achat à saisir pour « ${c.it.name} ».`, 'danger');
    }
    const date = document.getElementById('arr-date')?.value || new Date().toISOString().slice(0, 10), supId = document.getElementById('arr-sup')?.value || '', ref = document.getElementById('arr-ref')?.value.trim() || '';
    this.commit(L, date, supId, ref);
  },
  // Applique des lignes d'arrivage déjà validées
  commit(L, date, supId, ref) {
    const sup = (DB.data.suppliers || []).find(s => s.id === supId), when = new Date(date + 'T12:00:00').toISOString(), rec = { id: Utils.uid(), date: when, supplierId: supId, supplier: sup ? sup.name : '', ref, lines: [] };
    L.forEach(l => {
      const c = this.calc(l), it = c.it, oldBuy = it.buy;
      it.qty = c.newQty; it.buy = c.nb;
      if (l.upd && l.sugg) it.sell = l.sugg;
      if (supId) it.supplierId = supId;
      if (typeof StockLog !== 'undefined') StockLog.add(it, 'Arrivage', c.qb, [sup ? sup.name : '', ref].filter(Boolean).join(' · '));
      rec.lines.push({ itemId: it.id, name: it.name, qty: c.qty, unit: c.u.name, qtyBase: c.qb, price: Number(l.price), oldBuy, newBuy: c.nb });
    });
    DB.data.arrivals = (DB.data.arrivals || []).concat([rec]).slice(-500);
    if (this._clear) ['i-name', 'i-code', 'i-buy', 'i-sell', 'i-qty', 'i-min', 'i-desc', 'i-unit', 'i-pack-name', 'i-pack-n'].forEach(id => { const e = document.getElementById(id); if (e) e.value = ''; });
    DB.save(); UI.renderAll(); this.close(); document.getElementById('fam-ov')?.remove();
    UI.toast(`Arrivage enregistré : ${rec.lines.length} produit(s).`, 'success');
  },

  /* ── Historique ── */
  openHistory() {
    document.getElementById('arr-hist')?.remove();
    const list = (DB.data.arrivals || []).slice().reverse().slice(0, 60), e = Utils.esc;
    const d = document.createElement('div');
    d.id = 'arr-hist';
    d.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,.85);z-index:99996;overflow-y:auto;padding:12px';
    d.innerHTML = `<div style="background:var(--bg2,#0b1117);border:1px solid var(--border,#2a3441);border-radius:16px;padding:16px;max-width:640px;margin:0 auto 40px"><div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px"><h3 style="margin:0">Historique des arrivages</h3><button type="button" class="btn btn-ghost btn-sm" onclick="document.getElementById('arr-hist').remove()">✕</button></div>` +
      (list.length ? list.map(a => { const tot = a.lines.reduce((t, x) => t + x.qty * x.price, 0); return `<div style="padding:10px 0;border-bottom:1px solid var(--border,#1f2933)"><div style="display:flex;justify-content:space-between;gap:8px"><strong>${new Date(a.date).toLocaleDateString('fr-FR')}${a.supplier ? ' · ' + e(a.supplier) : ''}${a.ref ? ' · ' + e(a.ref) : ''}</strong><strong>${this.$(tot)}</strong></div><div style="font-size:.74rem;opacity:.75;margin-top:4px">${a.lines.map(x => `${e(x.name)} : ${this.qt(x.qty)} ${e(x.unit)} à ${this.$(x.price)}`).join('<br>')}</div></div>`; }).join('') : '<div style="text-align:center;opacity:.6;padding:24px">Aucun arrivage enregistré sur cet appareil.</div>') +
      '<div style="font-size:.66rem;opacity:.6;margin-top:10px">Cet historique est gardé sur l\'appareil où l\'arrivage a été fait. Le stock, lui, est partagé entre tous les appareils.</div></div>';
    document.body.appendChild(d);
  }
};
