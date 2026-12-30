'use strict';
/* ═══════════════ SCANNER — douchette (clavier) et caméra ═══════════════
   Un scan = un code (champ « code-barres » du produit). Selon l'écran ouvert : ajoute au panier, sélectionne dans la vente,
   ajoute à un arrivage, ou affiche la fiche du produit. */
const Scanner = {
  _buf: '', _last: 0, _fast: 0, _el: null, _startVal: null, _cam: null,
  find(code) { const c = String(code).trim().toLowerCase(); return DB.data.items.find(i => i.code && String(i.code).trim().toLowerCase() === c) || null; },
  vis(id) { const e = document.getElementById(id); return !!(e && e.getClientRects().length); },
  beep(ok) { try { const a = new (window.AudioContext || window.webkitAudioContext)(), o = a.createOscillator(), g = a.createGain(); o.frequency.value = ok ? 1000 : 300; g.gain.value = .08; o.connect(g); g.connect(a.destination); o.start(); setTimeout(() => { o.stop(); a.close(); }, ok ? 90 : 260); } catch (_) {} },

  /* ── Douchette USB / Bluetooth : elle « tape » le code très vite puis Entrée ── */
  key(e) {
    if (e.ctrlKey || e.altKey || e.metaKey) return;
    const now = Date.now(), gap = now - this._last;
    if (e.key === 'Enter') {
      const code = this._buf, fast = this._fast >= 3; this._buf = ''; this._fast = 0;
      if (code.length >= 4 && fast && gap < 120) {
        e.preventDefault(); e.stopPropagation();
        const el = this._el; if (el && this._startVal !== null && 'value' in el) { el.value = this._startVal; el.dispatchEvent(new Event('input', { bubbles: true })); }   // retire le code tapé dans le champ
        this.handle(code);
      }
      return;
    }
    if (e.key.length !== 1) return;
    if (gap > 60) { this._buf = e.key; this._fast = 0; this._el = e.target; this._startVal = (e.target && 'value' in e.target) ? e.target.value : null; }
    else { this._buf += e.key; this._fast++; }
    this._last = now;
  },

  handle(code) {
    const it = this.find(code);
    if (!it) { this.beep(false); UI.toast(`Code inconnu : ${code}`, 'warning'); return; }
    this.beep(true);
    const grid = document.getElementById('fam-ov') && document.querySelector(`.g-q[data-id="${it.id}"]`);
    if (grid) { grid.value = (Number(grid.value) || 0) + 1; UI.toast(`${it.name} : +1`, 'success'); return; }                                   // arrivage en grille : chaque paire scannée = +1
    if (document.getElementById('arr-overlay') && typeof Arrival !== 'undefined') { Arrival.scanned(it); return; }                             // arrivage
    if (document.getElementById('sc-sale')) { SellerMode.addToCart(it.id, ''); this.renderSale(); return; }                                   // vente par scan
    if (typeof SellerMode !== 'undefined' && SellerMode._active) { SellerMode.addToCart(it.id, ''); return; }                                  // caisse vendeur : ajout au panier
    if (this.vis('stock-search')) { this.info(it); return; }                                                                                  // onglet Stock : fiche du produit
    this.openSale(!document.getElementById('sc-cam'), it);                                                                                    // ailleurs : vente par scan, plusieurs produits à la suite
  },
  info(it) {
    document.getElementById('sc-info')?.remove();
    const e = Utils.esc, d = document.createElement('div');
    d.id = 'sc-info'; d.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,.7);z-index:100001;display:flex;align-items:flex-end;justify-content:center';
    d.onclick = ev => { if (ev.target === d) d.remove(); };
    const stock = typeof Formats !== 'undefined' ? Formats.stockShort(it) : it.qty;
    d.innerHTML = `<div style="background:var(--bg2,#0b1117);border:1px solid var(--border,#2a3441);border-radius:18px 18px 0 0;width:100%;max-width:520px;padding:16px 16px calc(16px + env(safe-area-inset-bottom,0px))">
      <div style="font-weight:800;font-size:1.05rem">${e(it.name)}</div><div style="opacity:.7;font-size:.8rem;margin:4px 0 12px">Stock : <strong>${e(stock)}</strong> · Vente ${Utils.currency(it.sell)} · Achat ${Utils.currency(it.buy)}${it.band ? ' · tranche ' + e(it.band) : ''}</div>
      <div style="display:flex;gap:8px;flex-wrap:wrap"><button type="button" class="btn btn-primary btn-sm" onclick="document.getElementById('sc-info').remove();Arrival.openWith(DB.data.items.find(i=>i.id==='${e(it.id)}'),'', ${Number(it.buy) || 0})">Arrivage</button>
      <button type="button" class="btn btn-secondary btn-sm" onclick="document.getElementById('sc-info').remove();Stock.openEdit('${e(it.id)}')">Modifier</button>
      <button type="button" class="btn btn-ghost btn-sm" onclick="document.getElementById('sc-info').remove();Labels.open('${e(it.id)}')">Étiquette</button>
      <button type="button" class="btn btn-ghost btn-sm" onclick="document.getElementById('sc-info').remove()">Fermer</button></div></div>`;
    document.body.appendChild(d);
  },

  /* ── Caméra ── */
  async _startCam(v, msg) {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) return msg('La caméra n\'est pas disponible ici. Utilise une douchette ou ouvre l\'app dans Chrome.');
    if (!('BarcodeDetector' in window)) return msg('Cet appareil ne sait pas lire les codes avec la caméra (cas des PC Windows). Utilise une douchette, ou un téléphone Android avec Chrome.');
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' } }, audio: false });
      if (!v.isConnected) { stream.getTracks().forEach(t => t.stop()); return; }
      v.srcObject = stream; await v.play(); v.style.opacity = 1;
      const det = new BarcodeDetector({ formats: ['ean_13', 'ean_8', 'upc_a', 'upc_e', 'code_128', 'code_39', 'qr_code'] });
      let lastCode = '', lastT = 0; this._cam = { stream, timer: null };
      this._cam.timer = setInterval(async () => {
        try {
          const r = await det.detect(v); if (!r.length) return;
          const c = r[0].rawValue, t = Date.now(); if (c === lastCode && t - lastT < 1800) return;
          lastCode = c; lastT = t; this.handle(c); msg('Dernier code : ' + c);
        } catch (_) {}
      }, 250);
    } catch (err) { msg(err && err.name === 'NotAllowedError' ? 'Autorise l\'accès à la caméra pour scanner.' : 'Caméra indisponible : ' + (err && err.message || err)); }
  },
  VID: '<video id="sc-video" playsinline muted disablepictureinpicture controlslist="nodownload nofullscreen noremoteplayback" style="width:100%;height:100%;object-fit:cover;background:#000;opacity:0"></video>',
  async openCamera() {
    this.closeCamera();
    const d = document.createElement('div');
    d.id = 'sc-cam'; d.style.cssText = 'position:fixed;inset:0;background:#000;z-index:99999;display:flex;flex-direction:column';
    d.innerHTML = `<div style="flex:1;min-height:0">${this.VID}</div>
      <div style="position:absolute;left:12%;right:12%;top:30%;height:30%;border:2px solid rgba(0,230,118,.9);border-radius:14px;pointer-events:none"></div>
      <div id="sc-msg" style="position:absolute;left:0;right:0;top:12px;text-align:center;color:#fff;font-size:.85rem;padding:0 16px;text-shadow:0 1px 4px #000">Place le code dans le cadre</div>
      <button type="button" class="btn btn-primary" style="position:absolute;left:16px;right:16px;bottom:calc(16px + env(safe-area-inset-bottom,0px))" onclick="Scanner.closeCamera()">Terminer</button>`;
    document.body.appendChild(d);
    await this._startCam(document.getElementById('sc-video'), t => { const m = document.getElementById('sc-msg'); if (m) m.textContent = t; });
  },
  closeCamera() { if (this._cam) { clearInterval(this._cam.timer); this._cam.stream.getTracks().forEach(t => t.stop()); this._cam = null; } document.getElementById('sc-cam')?.remove(); },

  /* ── Vente par scan : on scanne, le panier se remplit, on valide ── */
  async openSale(noCam, first) {
    if (typeof SellerMode === 'undefined') return;
    if (document.getElementById('sc-sale')) { if (first) { SellerMode.addToCart(first.id, ''); this.renderSale(); } return; }
    this.closeCamera(); SellerMode._cart = [];
    const d = document.createElement('div');
    d.id = 'sc-sale'; d.style.cssText = 'position:fixed;inset:0;background:var(--bg,#05080c);z-index:99997;display:flex;flex-direction:column';
    d.innerHTML = `<div style="position:relative;height:34vh;background:#000;flex:none">${this.VID}
        <div style="position:absolute;left:10%;right:10%;top:22%;height:50%;border:2px solid rgba(0,230,118,.9);border-radius:12px;pointer-events:none"></div>
        <div id="ss-msg" style="position:absolute;left:0;right:0;top:6px;text-align:center;color:#fff;font-size:.78rem;padding:0 12px;text-shadow:0 1px 4px #000">Scanne les produits (ou utilise la douchette)</div></div>
      <div style="flex:1;overflow-y:auto;padding:10px 12px" id="ss-cart"></div>
      <div style="padding:10px 12px calc(10px + env(safe-area-inset-bottom,0px));border-top:1px solid var(--border,#1f2933)">
        <div style="display:flex;gap:8px;margin-bottom:8px"><input id="ss-paid" type="number" inputmode="decimal" min="0" step="any" placeholder="Montant payé (vide = tout payé)" style="margin:0;flex:1"><input id="ss-client" placeholder="Client (facultatif)" style="margin:0;flex:1"></div>
        <div style="display:flex;gap:8px;align-items:center"><div style="flex:1;font-weight:800;font-size:1.15rem" id="ss-total">0 F</div>
          <button type="button" class="btn btn-secondary btn-sm" onclick="Scanner.closeSale()">Fermer</button>
          <button type="button" class="btn btn-primary" style="min-width:150px" onclick="Scanner.validateSale()">Valider la vente</button></div></div>`;
    document.body.appendChild(d);
    if (first) SellerMode.addToCart(first.id, '');
    this.renderSale();
    if (!noCam) await this._startCam(document.getElementById('sc-video'), t => { const m = document.getElementById('ss-msg'); if (m) m.textContent = t; });
    else { const m = document.getElementById('ss-msg'); if (m) m.textContent = 'Scanne chaque produit : le panier se remplit'; }
  },
  renderSale() {
    const box = document.getElementById('ss-cart'); if (!box) return;
    const c = SellerMode._cart, e = Utils.esc, tot = c.reduce((t, x) => t + x.price * x.qty, 0);
    box.innerHTML = c.length ? c.map(x => { const k = e(x.key || x.itemId); return `<div style="display:flex;align-items:center;gap:8px;padding:9px 0;border-bottom:1px solid var(--border,#1f2933)"><div style="flex:1;min-width:0"><div style="font-weight:600;font-size:.88rem">${e(x.itemName)}${x.fmtName ? ' — ' + e(x.fmtName) : ''}</div><div style="display:flex;align-items:center;gap:6px;margin-top:3px"><input type="number" inputmode="decimal" min="0" step="any" value="${x.price}" onchange="Scanner.priceSale('${k}',this.value)" style="width:86px;margin:0;padding:4px 6px;font-size:.78rem${x.price < x.buy ? ';border-color:var(--danger)' : ''}"><span style="font-size:.66rem;opacity:.65">${x.price < x.buy ? 'sous le coût !' : 'prix modifiable'}</span></div></div>
        <button type="button" class="btn btn-secondary btn-sm" onclick="Scanner.qtySale('${k}',-1)">−</button><strong style="min-width:22px;text-align:center">${x.qty}</strong><button type="button" class="btn btn-secondary btn-sm" onclick="Scanner.qtySale('${k}',1)">+</button>
        <div style="min-width:70px;text-align:right;font-weight:700">${Utils.currency(x.price * x.qty)}</div></div>`; }).join('') : '<div style="text-align:center;opacity:.6;padding:26px;font-size:.85rem">Panier vide : scanne un produit.</div>';
    const t = document.getElementById('ss-total'); if (t) t.textContent = Utils.currency(tot);
  },
  priceSale(key, v) { const x = SellerMode._cart.find(c => (c.key || c.itemId) === key), n = Number(v); if (x && !isNaN(n) && n >= 0) x.price = n; this.renderSale(); },
  qtySale(key, d) { SellerMode.changeQty(key, d); this.renderSale(); },
  async validateSale() {
    if (!SellerMode._cart.length) return UI.toast('Le panier est vide.', 'warning');
    const total = SellerMode._cart.reduce((t, x) => t + x.price * x.qty, 0);
    const pe = document.getElementById('sm-paid'), ce = document.getElementById('sm-client');
    if (pe) pe.value = document.getElementById('ss-paid')?.value || ''; if (ce) ce.value = document.getElementById('ss-client')?.value || '';
    const n = SellerMode._cart.length;
    await SellerMode.validate();
    if (SellerMode._cart.length) return;                       // refus (stock insuffisant…) : le message est déjà affiché
    ['ss-paid', 'ss-client'].forEach(i => { const x = document.getElementById(i); if (x) x.value = ''; });
    this.renderSale(); UI.toast(`Vente enregistrée : ${Utils.currency(total)} (${n} ligne${n > 1 ? 's' : ''})`, 'success');
  },
  closeSale() { this.closeCamera(); document.getElementById('sc-sale')?.remove(); if (typeof SellerMode !== 'undefined') SellerMode._cart = []; if (typeof UI !== 'undefined') UI.renderAll(); },
  init() { document.addEventListener('keydown', e => this.key(e), true); }
};
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => Scanner.init()); else Scanner.init();
