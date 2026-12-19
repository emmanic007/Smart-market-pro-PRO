'use strict';
/* ═══════════════ FAMILLES — modèles, variantes (pointure, couleur, taille…) et tranches ═══════════════
   Chaque variante est un vrai produit (stock, prix, étiquette propres). Les champs « family », « attr », « variant », « band »
   servent à regrouper : vue d'ensemble par modèle, prix commun par tranche, arrivage en grille. */
const Families = {
  nat(a, b) { return String(a).localeCompare(String(b), undefined, { numeric: true, sensitivity: 'base' }); },
  e(s) { return Utils.esc(s == null ? '' : s); },
  qt(n) { return typeof Formats !== 'undefined' ? Formats.qtyText(n) : String(Math.round(n * 1000) / 1000); },
  $(n) { return Utils.currency(Math.round((Number(n) || 0) * 100) / 100); },
  close() { document.getElementById('fam-ov')?.remove(); },
  shell(title, inner, wide) {
    document.getElementById('fam-ov')?.remove();
    const d = document.createElement('div');
    d.id = 'fam-ov';
    d.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,.82);z-index:99985;overflow-y:auto;padding:12px';
    d.innerHTML = `<div style="background:var(--bg2,#0b1117);border:1px solid var(--border,#2a3441);border-radius:16px;padding:16px;max-width:${wide || 640}px;margin:0 auto 40px"><div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:12px"><h3 style="margin:0">${title}</h3><button type="button" class="btn btn-ghost btn-sm" onclick="Families.close()">✕</button></div>${inner}</div>`;
    document.body.appendChild(d);
    return d;
  },

  /* ── Regroupement ── */
  groups() {
    const g = {};
    DB.data.items.filter(i => i.family).forEach(i => { (g[i.family] = g[i.family] || []).push(i); });
    return Object.entries(g).sort((a, b) => this.nat(a[0], b[0])).map(([name, items]) => ({ name, items: items.sort((a, b) => this.nat(a.band || '', b.band || '') || this.nat(a.variant || '', b.variant || '')) }));
  },
  bandsOf(items) { const m = {}; items.forEach(i => { (m[i.band || ''] = m[i.band || ''] || []).push(i); }); return Object.entries(m).sort((a, b) => this.nat(a[0], b[0])); },

  /* ── Vue d'ensemble par modèle ── */
  open() {
    const G = this.groups();
    let h = `<div style="display:flex;gap:8px;margin-bottom:12px"><button type="button" class="btn btn-primary" style="flex:1" onclick="Families.openCreate()">+ Créer des variantes</button></div>`;
    h += G.length ? G.map((f, n) => {
      const tot = f.items.reduce((t, i) => t + (i.qty || 0), 0), low = f.items.filter(i => i.qty <= (i.min || 0)).length, val = f.items.reduce((t, i) => t + (i.qty || 0) * (i.buy || 0), 0);
      return `<div style="border:1px solid var(--border,#2a3441);border-radius:12px;margin-bottom:10px;overflow:hidden">
        <div style="padding:12px;cursor:pointer;display:flex;justify-content:space-between;gap:10px;align-items:center" onclick="Families.toggle(${n})"><div><strong>${this.e(f.name)}</strong><div style="font-size:.72rem;opacity:.7">${f.items.length} variante(s) · valeur à l'achat ${this.$(val)}</div></div>
          <div style="text-align:right"><strong style="font-size:1.1rem">${this.qt(tot)}</strong><div style="font-size:.68rem;${low ? 'color:var(--danger)' : 'opacity:.6'}">${low ? low + ' en alerte' : 'en stock'}</div></div></div>
        <div id="fam-d-${n}" style="display:none;padding:0 12px 12px">${this.detail(f, n)}</div></div>`;
    }).join('') : '<div style="text-align:center;opacity:.65;padding:28px;font-size:.85rem">Aucun modèle pour l\'instant.<br>Crée par exemple « Sandale Lux » avec les pointures 41 à 45.</div>';
    this.shell('Modèles et variantes', h);
  },
  toggle(n) { const d = document.getElementById('fam-d-' + n); if (d) d.style.display = d.style.display === 'none' ? '' : 'none'; },
  detail(f, n) {
    const fe = this.e(f.name).replace(/'/g, '&#39;');
    return this.bandsOf(f.items).map(([band, its]) => {
      const bt = its.reduce((t, i) => t + (i.qty || 0), 0);
      return `<div style="margin-top:10px"><div style="display:flex;justify-content:space-between;align-items:center;gap:8px;font-size:.8rem"><strong>${band ? 'Tranche ' + this.e(band) : 'Sans tranche'} — ${this.qt(bt)} en stock</strong>
        <button type="button" class="btn btn-ghost btn-sm" onclick="Families.bandPrice('${fe}','${this.e(band).replace(/'/g, '&#39;')}')">Prix de la tranche</button></div>
        ${its.map(i => `<div style="display:flex;justify-content:space-between;padding:7px 2px;border-bottom:1px solid var(--border,#1f2933);font-size:.82rem"><span>${this.e(i.attr || 'Variante')} ${this.e(i.variant || '')}</span><span><strong style="${i.qty <= (i.min || 0) ? 'color:var(--danger)' : ''}">${this.qt(i.qty)}</strong> · ${this.$(i.sell)}</span></div>`).join('')}</div>`;
    }).join('') + `<div style="display:flex;gap:8px;margin-top:12px;flex-wrap:wrap"><button type="button" class="btn btn-secondary btn-sm" onclick="Families.openGrid('${fe}')">Arrivage (grille)</button><button type="button" class="btn btn-ghost btn-sm" onclick="Families.openCreate('${fe}')">+ Variantes</button></div>`;
  },

  /* ── Création en lot ── */
  parseValues(s, step) {
    s = String(s || '').trim(); if (!s) return [];
    const m = s.match(/^(\d+(?:[.,]\d+)?)\s*(?:-|–|à|a)\s*(\d+(?:[.,]\d+)?)$/i);
    if (m) {
      const a = parseFloat(m[1].replace(',', '.')), b = parseFloat(m[2].replace(',', '.')), st = Number(step) > 0 ? Number(step) : 1, out = [];
      if (b < a) return [];
      for (let x = a; x <= b + 1e-9 && out.length < 80; x += st) out.push(String(Math.round(x * 100) / 100).replace('.', ','));
      return out;
    }
    const parts = (/[,;\n]/.test(s) ? s.split(/[,;\n]+/) : s.split(/\s+/)).map(x => x.trim()).filter(Boolean);
    return [...new Set(parts)].slice(0, 80);
  },
  openCreate(famName) {
    const ex = famName ? DB.data.items.find(i => i.family === famName) : null, fams = this.groups().map(g => g.name);
    const inp = (id, label, v, extra) => `<div class="form-group" style="margin:0"><label class="form-label">${label}</label><input id="${id}" value="${this.e(v)}" ${extra || ''} oninput="Families.preview()"></div>`;
    const h = `<datalist id="fam-dl">${fams.map(f => `<option value="${this.e(f)}">`).join('')}</datalist>
      <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:10px">
      ${inp('fc-fam', 'Modèle *', famName || '', 'list="fam-dl" placeholder="Sandale Lux"')}${inp('fc-attr', 'Variante de quoi ?', ex ? ex.attr || 'Pointure' : 'Pointure', 'placeholder="Pointure, Couleur, Taille…"')}
      ${inp('fc-vals', 'Valeurs * (41-45 ou S, M, L)', '', 'placeholder="41-45"')}${inp('fc-step', 'Pas (si de … à …)', '1', 'type="number" min="0" step="any" inputmode="decimal"')}
      ${inp('fc-band', 'Tranche (nom du prix commun)', '', 'placeholder="auto : 41-45"')}${inp('fc-cat', 'Catégorie', ex ? ex.category || 'Autre' : 'Autre')}
      ${inp('fc-buy', 'Prix d\'achat (1 unité) *', ex ? ex.buy : '', 'type="number" min="0" step="any" inputmode="decimal"')}${inp('fc-sell', 'Prix de vente *', ex ? ex.sell : '', 'type="number" min="0" step="any" inputmode="decimal"')}
      ${inp('fc-qty', 'Stock initial par variante', '0', 'type="number" min="0" step="any" inputmode="decimal"')}${inp('fc-min', 'Seuil d\'alerte', ex ? ex.min : '2', 'type="number" min="0" step="any" inputmode="decimal"')}</div>
      <div id="fc-prev" style="font-size:.76rem;margin:12px 0;line-height:1.6;opacity:.9"></div>
      <div style="display:flex;gap:8px"><button type="button" class="btn btn-secondary" style="flex:1" onclick="Families.close()">Annuler</button><button type="button" class="btn btn-primary" style="flex:2" onclick="Families.create()">Créer les variantes</button></div>`;
    this.shell('Créer des variantes', h); this.preview();
  },
  _spec() {
    const g = id => document.getElementById(id)?.value.trim() || '', fam = g('fc-fam'), attr = g('fc-attr') || 'Variante';
    const raw = g('fc-vals'), vals = this.parseValues(raw, g('fc-step'));
    const rg = raw.match(/^(\d+(?:[.,]\d+)?)\s*(?:-|–|à|a)\s*(\d+(?:[.,]\d+)?)$/i);
    const band = g('fc-band') || (rg ? `${rg[1]}-${rg[2]}` : '');
    return { fam, attr, vals, band, cat: g('fc-cat') || 'Autre', buy: Utils.num(g('fc-buy')), sell: Utils.num(g('fc-sell')), qty: Utils.num(g('fc-qty')) || 0, min: Utils.num(g('fc-min')) };
  },
  _name(s, v) { return `${s.fam} — ${v}`; },
  preview() {
    const el = document.getElementById('fc-prev'); if (!el) return;
    const s = this._spec(); if (!s.fam || !s.vals.length) { el.textContent = 'Saisis le modèle et les valeurs (ex. 41-45).'; return; }
    const have = new Set(DB.data.items.map(i => i.name.trim().toLowerCase())), novel = s.vals.filter(v => !have.has(this._name(s, v).toLowerCase()));
    el.innerHTML = `<strong>${novel.length}</strong> variante(s) seront créées${s.band ? ' dans la tranche <strong>' + this.e(s.band) + '</strong>' : ''} : ${novel.slice(0, 12).map(v => this.e(this._name(s, v))).join(', ')}${novel.length > 12 ? '…' : ''}` + (s.vals.length > novel.length ? `<br><span style="color:var(--warning)">${s.vals.length - novel.length} existe(nt) déjà et sera(ont) ignorée(s).</span>` : '');
  },
  async create() {
    if (!Auth.isAdmin()) return UI.toast(I18n.t('toast_err_admin'), 'danger');
    const s = this._spec();
    if (!s.fam) return UI.toast('Indique le modèle.', 'danger');
    if (!s.vals.length) return UI.toast('Indique les valeurs (ex. 41-45 ou S, M, L).', 'danger');
    if (isNaN(s.buy) || isNaN(s.sell) || s.buy < 0 || s.sell <= 0) return UI.toast('Indique le prix d\'achat et le prix de vente.', 'danger');
    if (s.buy >= s.sell && typeof StockFix !== 'undefined' && !await StockFix.confirmBuy(s.buy, s.sell)) return;
    const have = new Set(DB.data.items.map(i => i.name.trim().toLowerCase())); let n = 0;
    s.vals.forEach(v => {
      const name = this._name(s, v); if (have.has(name.toLowerCase())) return;
      const it = { id: Utils.uid(), name, code: '', buy: s.buy, sell: s.sell, sellWithTVA: s.sell, tva: 0, qty: s.qty, min: isNaN(s.min) ? 2 : s.min, category: s.cat, desc: '', supplierId: '', family: s.fam, attr: s.attr, variant: v, createdAt: new Date().toISOString() };
      if (s.band) it.band = s.band;
      DB.data.items.push(it); if (s.qty > 0 && typeof StockLog !== 'undefined') StockLog.add(it, 'Création', s.qty, ''); n++;
    });
    DB.save(); UI.renderAll(); UI.toast(`${n} variante(s) créée(s).`, 'success'); this.open();
  },

  /* ── Prix de la tranche ── */
  bandPrice(fam, band) {
    const its = DB.data.items.filter(i => i.family === fam && (i.band || '') === band), c = its[0]; if (!c) return;
    const h = `<div style="font-size:.8rem;opacity:.8;margin-bottom:10px">${its.length} variante(s) : ${this.e(fam)}${band ? ' · ' + this.e(band) : ''}</div>
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px"><div class="form-group" style="margin:0"><label class="form-label">Prix de vente</label><input id="bp-sell" type="number" min="0" step="any" inputmode="decimal" value="${c.sell}"></div>
      <div class="form-group" style="margin:0"><label class="form-label">Prix d'achat (1 unité)</label><input id="bp-buy" type="number" min="0" step="any" inputmode="decimal" value="${c.buy}"></div></div>
      <div style="display:flex;gap:8px;margin-top:14px"><button type="button" class="btn btn-secondary" style="flex:1" onclick="Families.open()">Retour</button><button type="button" class="btn btn-primary" style="flex:2" data-f="${this.e(fam)}" data-b="${this.e(band)}" onclick="Families.applyBand(this.dataset.f,this.dataset.b)">Appliquer à toute la tranche</button></div>`;
    this.shell('Prix de la tranche', h, 460);
  },
  applyBand(fam, band) {
    const sell = Utils.num(document.getElementById('bp-sell')?.value), buy = Utils.num(document.getElementById('bp-buy')?.value);
    if (isNaN(sell) || sell <= 0 || isNaN(buy) || buy < 0) return UI.toast('Prix invalides.', 'danger');
    const its = DB.data.items.filter(i => i.family === fam && (i.band || '') === band);
    its.forEach(i => { i.sell = sell; i.sellWithTVA = sell; i.buy = buy; });
    DB.save(); UI.renderAll(); UI.toast(`Prix mis à jour sur ${its.length} variante(s).`, 'success'); this.open();
  },

  /* ── Arrivage en grille ── */
  openGrid(fam) {
    const its = (this.groups().find(g => g.name === fam) || { items: [] }).items; if (!its.length) return;
    const sup = (DB.data.suppliers || []).map(s => `<option value="${this.e(s.id)}">${this.e(s.name)}</option>`).join('');
    const h = `<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(140px,1fr));gap:10px;margin-bottom:12px">
      <div class="form-group" style="margin:0"><label class="form-label">Date</label><input type="date" id="arr-date" value="${new Date().toISOString().slice(0, 10)}"></div>
      <div class="form-group" style="margin:0"><label class="form-label">Fournisseur</label><select id="arr-sup"><option value="">—</option>${sup}</select></div>
      <div class="form-group" style="margin:0"><label class="form-label">Référence</label><input id="arr-ref" maxlength="40" placeholder="facultatif"></div>
      <div class="form-group" style="margin:0"><label class="form-label">Prix d'achat (1 unité)</label><input id="g-price" type="number" min="0" step="any" inputmode="decimal" value="${its[0].buy}"></div>
      <div class="form-group" style="margin:0"><label class="form-label">Si le prix change</label><select id="g-pol"><option value="avg">Moyenne</option><option value="replace">Nouveau prix</option><option value="keep">Ancien prix</option></select></div></div>
      <div style="font-size:.72rem;opacity:.7;margin-bottom:6px">Saisis la quantité reçue pour chaque variante ; laisse vide celles qui n'arrivent pas.</div>
      ${its.map(i => `<div style="display:flex;align-items:center;gap:10px;padding:8px 2px;border-bottom:1px solid var(--border,#1f2933)"><div style="flex:1"><strong>${this.e(i.attr || 'Variante')} ${this.e(i.variant || '')}</strong><div style="font-size:.68rem;opacity:.65">${i.band ? this.e(i.band) + ' · ' : ''}stock ${this.qt(i.qty)}</div></div><input type="number" min="0" step="any" inputmode="decimal" data-id="${this.e(i.id)}" class="g-q" placeholder="0" style="width:96px;margin:0"></div>`).join('')}
      <div style="display:flex;gap:8px;margin-top:14px"><button type="button" class="btn btn-secondary" style="flex:1" onclick="Families.open()">Retour</button><button type="button" class="btn btn-primary" style="flex:2" onclick="Families.saveGrid()">Enregistrer l'arrivage</button></div>`;
    this.shell('Arrivage : ' + this.e(fam), h, 560);
  },
  saveGrid() {
    const price = document.getElementById('g-price')?.value, pol = document.getElementById('g-pol')?.value || 'avg';
    if (price === '' || isNaN(Number(price)) || Number(price) < 0) return UI.toast('Indique le prix d\'achat.', 'danger');
    const L = [...document.querySelectorAll('.g-q')].filter(e => Number(e.value) > 0).map(e => ({ itemId: e.dataset.id, unit: '', qty: e.value, price, policy: pol, upd: false, sugg: null }));
    if (!L.length) return UI.toast('Saisis au moins une quantité.', 'danger');
    if (!Auth.isAdmin()) return UI.toast(I18n.t('toast_err_admin'), 'danger');
    const g = id => document.getElementById(id)?.value || '';
    Arrival.commit(L, g('arr-date') || new Date().toISOString().slice(0, 10), g('arr-sup'), g('arr-ref').trim());
    this.close();
  }
};
