'use strict';
/* ═══════════════ LABELS — codes uniques, QR, code-barres EAN-13 et impression d'étiquettes ═══════════════ */
const Codes = {
  // Code interne : EAN-13 valide commençant par 2 (plage réservée à l'usage interne des magasins)
  check(d12) { let s = 0; for (let i = 0; i < 12; i++) s += (+d12[i]) * (i % 2 ? 3 : 1); return (10 - s % 10) % 10; },
  gen() {
    const used = new Set(DB.data.items.map(i => String(i.code || '')));
    for (let n = 0; n < 50; n++) { let d = '2'; for (let i = 0; i < 11; i++) d += Math.floor(Math.random() * 10); const c = d + this.check(d); if (!used.has(c)) return c; }
    return '2' + Date.now().toString().slice(-11) + '0';
  },
  ensure(it) { if (!it.code) { it.code = this.gen(); return true; } return false; },
  isEAN(c) { return /^\d{13}$/.test(c) && this.check(c.slice(0, 12)) === +c[12]; }
};

/* ── Code-barres EAN-13 ── */
const EAN13 = {
  L: ['0001101', '0011001', '0010011', '0111101', '0100011', '0110001', '0101111', '0111011', '0110111', '0001011'],
  R: ['1110010', '1100110', '1101100', '1000010', '1011100', '1001110', '1010000', '1000100', '1001000', '1110100'],
  PAR: ['LLLLLL', 'LLGLGG', 'LLGGLG', 'LLGGGL', 'LGLLGG', 'LGGLLG', 'LGGGLL', 'LGLGLG', 'LGLGGL', 'LGGLGL'],
  bits(code) {
    const g = d => this.R[d].split('').reverse().join(''), p = this.PAR[+code[0]];
    let s = '101';
    for (let i = 0; i < 6; i++) s += p[i] === 'L' ? this.L[+code[i + 1]] : g(+code[i + 1]);
    s += '01010';
    for (let i = 7; i < 13; i++) s += this.R[+code[i]];
    return s + '101';
  },
  svg(code, h) {
    const b = this.bits(code), q = 9, w = b.length + q * 2; h = h || 40;
    let r = ''; for (let i = 0; i < b.length; i++) if (b[i] === '1') r += `<rect x="${i + q}" y="0" width="1" height="${h}"/>`;
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h + 9}" preserveAspectRatio="xMidYMid meet" shape-rendering="crispEdges"><rect width="${w}" height="${h + 9}" fill="#fff"/><g fill="#000">${r}</g><text x="${w / 2}" y="${h + 8}" font-family="monospace" font-size="8" text-anchor="middle" fill="#000">${code}</text></svg>`;
  }
};

/* ── QR code (octets, correction M, versions 1 à 6) ── */
const QR = {
  RAW: [0, 26, 44, 70, 100, 134, 172], ECL: [0, 10, 16, 26, 18, 24, 16], BLK: [0, 1, 1, 1, 2, 2, 4], CAP: [0, 14, 26, 42, 62, 84, 106],
  ALIGN: [null, [], [6, 18], [6, 22], [6, 26], [6, 30], [6, 34]],
  mul(x, y) { let z = 0; for (let i = 7; i >= 0; i--) { z = (z << 1) ^ ((z >>> 7) * 0x11D); z ^= ((y >>> i) & 1) * x; } return z; },
  divisor(deg) { const r = new Array(deg - 1).fill(0).concat([1]); let root = 1; for (let i = 0; i < deg; i++) { for (let j = 0; j < deg; j++) { r[j] = this.mul(r[j], root); if (j + 1 < deg) r[j] ^= r[j + 1]; } root = this.mul(root, 2); } return r; },
  remainder(data, div) { const r = div.map(() => 0); data.forEach(b => { const f = b ^ r.shift(); r.push(0); div.forEach((c, i) => { r[i] ^= this.mul(c, f); }); }); return r; },
  encode(text) {
    const bytes = Array.from(new TextEncoder().encode(text));
    let v = 1; while (v <= 6 && bytes.length > this.CAP[v]) v++;
    if (v > 6) throw new Error('texte trop long pour le QR');
    const size = v * 4 + 17, raw = this.RAW[v], ecl = this.ECL[v], nb = this.BLK[v], dataCw = raw - ecl * nb;
    const bits = []; const push = (val, n) => { for (let i = n - 1; i >= 0; i--) bits.push((val >>> i) & 1); };
    push(4, 4); push(bytes.length, 8); bytes.forEach(b => push(b, 8));
    push(0, Math.min(4, dataCw * 8 - bits.length)); while (bits.length % 8) bits.push(0);
    for (let pad = 0xEC; bits.length < dataCw * 8; pad ^= 0xEC ^ 0x11) push(pad, 8);
    const cw = []; for (let i = 0; i < bits.length; i += 8) { let b = 0; for (let j = 0; j < 8; j++) b = (b << 1) | bits[i + j]; cw.push(b); }
    const per = dataCw / nb, div = this.divisor(ecl), blocks = [];
    for (let i = 0; i < nb; i++) { const d = cw.slice(i * per, (i + 1) * per); blocks.push({ d, e: this.remainder(d, div) }); }
    const all = []; for (let i = 0; i < per; i++) blocks.forEach(b => all.push(b.d[i])); for (let i = 0; i < ecl; i++) blocks.forEach(b => all.push(b.e[i]));
    const m = Array.from({ length: size }, () => new Array(size).fill(false)), fn = Array.from({ length: size }, () => new Array(size).fill(false));
    const set = (x, y, d) => { m[y][x] = d; fn[y][x] = true; };
    for (let i = 0; i < size; i++) { set(6, i, i % 2 === 0); set(i, 6, i % 2 === 0); }
    const finder = (cx, cy) => { for (let dy = -4; dy <= 4; dy++) for (let dx = -4; dx <= 4; dx++) { const d = Math.max(Math.abs(dx), Math.abs(dy)), x = cx + dx, y = cy + dy; if (x >= 0 && x < size && y >= 0 && y < size) set(x, y, d !== 2 && d !== 4); } };
    finder(3, 3); finder(size - 4, 3); finder(3, size - 4);
    const ap = this.ALIGN[v], n = ap.length;
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) { if ((i === 0 && j === 0) || (i === 0 && j === n - 1) || (i === n - 1 && j === 0)) continue; for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) set(ap[i] + dx, ap[j] + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1); }
    const fmt = mask => {
      const data = (0 << 3) | mask; let rem = data; for (let i = 0; i < 10; i++) rem = (rem << 1) ^ ((rem >>> 9) * 0x537);
      const b = ((data << 10) | rem) ^ 0x5412, bit = i => ((b >>> i) & 1) !== 0;
      for (let i = 0; i <= 5; i++) set(8, i, bit(i)); set(8, 7, bit(6)); set(8, 8, bit(7)); set(7, 8, bit(8)); for (let i = 9; i < 15; i++) set(14 - i, 8, bit(i));
      for (let i = 0; i < 8; i++) set(size - 1 - i, 8, bit(i)); for (let i = 8; i < 15; i++) set(8, size - 15 + i, bit(i)); set(8, size - 8, true);
    };
    fmt(0);
    let k = 0; for (let right = size - 1; right >= 1; right -= 2) { if (right === 6) right = 5; for (let vert = 0; vert < size; vert++) for (let j = 0; j < 2; j++) { const x = right - j, up = ((right + 1) & 2) === 0, y = up ? size - 1 - vert : vert; if (!fn[y][x] && k < all.length * 8) { m[y][x] = ((all[k >>> 3] >>> (7 - (k & 7))) & 1) !== 0; k++; } } }
    const maskFn = [(x, y) => (x + y) % 2 === 0, (x, y) => y % 2 === 0, (x, y) => x % 3 === 0, (x, y) => (x + y) % 3 === 0, (x, y) => (Math.floor(x / 3) + Math.floor(y / 2)) % 2 === 0, (x, y) => x * y % 2 + x * y % 3 === 0, (x, y) => (x * y % 2 + x * y % 3) % 2 === 0, (x, y) => ((x + y) % 2 + x * y % 3) % 2 === 0];
    const apply = mk => { for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) if (!fn[y][x] && maskFn[mk](x, y)) m[y][x] = !m[y][x]; };
    const penalty = () => {
      let p = 0;
      for (let t = 0; t < 2; t++) for (let a = 0; a < size; a++) { let run = 1, prev = null; for (let b = 0; b < size; b++) { const c = t ? m[b][a] : m[a][b]; if (c === prev) { run++; if (run === 5) p += 3; else if (run > 5) p++; } else { run = 1; prev = c; } } }
      for (let y = 0; y < size - 1; y++) for (let x = 0; x < size - 1; x++) { const c = m[y][x]; if (c === m[y][x + 1] && c === m[y + 1][x] && c === m[y + 1][x + 1]) p += 3; }
      let dark = 0; m.forEach(r => r.forEach(c => { if (c) dark++; })); p += (Math.ceil(Math.abs(dark * 20 - size * size * 10) / (size * size)) - 1) * 10;
      return p;
    };
    let best = 0, bp = Infinity;
    for (let mk = 0; mk < 8; mk++) { apply(mk); fmt(mk); const p = penalty(); if (p < bp) { bp = p; best = mk; } apply(mk); }
    apply(best); fmt(best);
    return m;
  },
  svg(text) {
    const m = this.encode(text), n = m.length, q = 2, w = n + q * 2; let r = '';
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (m[y][x]) r += `<rect x="${x + q}" y="${y + q}" width="1" height="1"/>`;
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${w}" shape-rendering="crispEdges"><rect width="${w}" height="${w}" fill="#fff"/><g fill="#000">${r}</g></svg>`;
  }
};

/* ── Impression d'étiquettes ── */
const Labels = {
  _cnt: {}, _type: 'ean', _size: 'm',
  e(s) { return Utils.esc(s == null ? '' : s); },
  close() { document.getElementById('lbl-ov')?.remove(); },
  open(preselect) {
    document.getElementById('lbl-ov')?.remove();
    if (preselect) (Array.isArray(preselect) ? preselect : [preselect]).forEach(id => { if (!this._cnt[id]) this._cnt[id] = 1; });
    const d = document.createElement('div');
    d.id = 'lbl-ov'; d.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,.84);z-index:99980;overflow-y:auto;padding:12px';
    d.innerHTML = `<div style="background:var(--bg2,#0b1117);border:1px solid var(--border,#2a3441);border-radius:16px;padding:16px;max-width:640px;margin:0 auto 40px">
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px"><h3 style="margin:0">Étiquettes</h3><button type="button" class="btn btn-ghost btn-sm" onclick="Labels.close()">✕</button></div>
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-bottom:10px">
        <div class="form-group" style="margin:0"><label class="form-label">Type de code</label><select id="lbl-type" onchange="Labels._type=this.value"><option value="ean">Code-barres (toutes douchettes)</option><option value="qr">QR code (caméra)</option></select></div>
        <div class="form-group" style="margin:0"><label class="form-label">Taille</label><select id="lbl-size" onchange="Labels._size=this.value"><option value="s">Petite 40 × 25 mm</option><option value="m" selected>Moyenne 50 × 30 mm</option><option value="l">Grande 70 × 40 mm</option></select></div></div>
      <input type="search" id="lbl-q" placeholder="Rechercher un produit..." oninput="Labels.list()" style="margin-bottom:8px">
      <div style="display:flex;gap:6px;flex-wrap:wrap;margin-bottom:8px"><button type="button" class="btn btn-ghost btn-sm" onclick="Labels.fill('stock')">Autant que le stock</button><button type="button" class="btn btn-ghost btn-sm" onclick="Labels.fill('one')">1 chacun</button><button type="button" class="btn btn-ghost btn-sm" onclick="Labels.fill('none')">Tout effacer</button></div>
      <div id="lbl-list" style="max-height:46vh;overflow-y:auto;border:1px solid var(--border,#1f2933);border-radius:10px"></div>
      <div id="lbl-sum" style="font-size:.78rem;margin:10px 0;opacity:.85"></div>
      <div style="display:flex;gap:8px"><button type="button" class="btn btn-secondary" style="flex:1" onclick="Labels.close()">Fermer</button><button type="button" class="btn btn-primary" style="flex:2" onclick="Labels.print()">Imprimer les étiquettes</button></div></div>`;
    document.body.appendChild(d);
    document.getElementById('lbl-type').value = this._type; document.getElementById('lbl-size').value = this._size;
    this.list();
  },
  list() {
    const box = document.getElementById('lbl-list'); if (!box) return;
    const nz = s => String(s).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, ''), qs = nz(document.getElementById('lbl-q')?.value || '').split(/\s+/).filter(Boolean);
    const l = [...DB.data.items].sort((a, b) => a.name.localeCompare(b.name, 'fr', { numeric: true, sensitivity: 'base' })).filter(i => qs.every(w => nz(i.name).includes(w)));
    box.innerHTML = l.map(i => `<div style="display:flex;align-items:center;gap:10px;padding:8px 10px;border-bottom:1px solid var(--border,#1f2933)"><div style="flex:1;min-width:0"><div style="font-weight:600;font-size:.84rem">${this.e(i.name)}</div><div style="font-size:.66rem;opacity:.6">stock ${i.qty} · ${Utils.currency(i.sell)}${i.code ? ' · ' + this.e(i.code) : ' · code à créer'}</div></div><input type="number" min="0" step="1" inputmode="numeric" value="${this._cnt[i.id] || ''}" placeholder="0" style="width:70px;margin:0" oninput="Labels.set('${this.e(i.id)}',this.value)"></div>`).join('') || '<div style="padding:20px;text-align:center;opacity:.6">Aucun produit.</div>';
    this.sum();
  },
  set(id, v) { const n = Math.max(0, Math.floor(Number(v) || 0)); if (n) this._cnt[id] = n; else delete this._cnt[id]; this.sum(); },
  fill(mode) { this._cnt = {}; if (mode !== 'none') DB.data.items.forEach(i => { const n = mode === 'stock' ? Math.max(0, Math.floor(i.qty)) : 1; if (n) this._cnt[i.id] = n; }); this.list(); },
  sum() { const el = document.getElementById('lbl-sum'); if (!el) return; const ids = Object.keys(this._cnt); el.textContent = ids.length ? `${ids.reduce((t, k) => t + this._cnt[k], 0)} étiquette(s) pour ${ids.length} produit(s).` : 'Saisis le nombre d\'étiquettes voulu pour chaque produit.'; },
  labelHTML(it) {
    const type = this._type === 'ean' && Codes.isEAN(it.code) ? 'ean' : 'qr', dim = { s: [40, 25], m: [50, 30], l: [70, 40] }[this._size], [w, h] = dim;
    const sym = type === 'ean' ? EAN13.svg(it.code, 40) : QR.svg(it.code), sw = type === 'ean' ? Math.min(w - 4, 36) : Math.min(h - 8, 20);
    return `<div class="lbl" style="width:${w}mm;height:${h}mm"><div class="lbl-sym" style="width:${sw}mm">${sym}</div><div class="lbl-txt"><div class="lbl-n">${this.e(it.name)}</div><div class="lbl-p">${Utils.currency(it.sell)}</div></div></div>`;
  },
  print() {
    if (!Auth.isAdmin()) return UI.toast(I18n.t('toast_err_admin'), 'danger');
    const ids = Object.keys(this._cnt); if (!ids.length) return UI.toast('Choisis au moins un produit.', 'danger');
    let created = 0, html = '';
    ids.forEach(id => { const it = DB.data.items.find(i => i.id === id); if (!it) return; if (Codes.ensure(it)) created++; for (let k = 0; k < this._cnt[id]; k++) html += this.labelHTML(it); });
    if (created) { DB.save(); UI.renderAll(); }
    document.getElementById('lbl-print')?.remove(); document.getElementById('lbl-style')?.remove();
    const st = document.createElement('style'); st.id = 'lbl-style';
    st.textContent = `#lbl-print{display:none}@media print{body>*:not(#lbl-print){display:none!important}#lbl-print{display:flex!important;flex-wrap:wrap;gap:1.5mm;background:#fff;color:#000}@page{margin:5mm}}
      .lbl{box-sizing:border-box;border:.2mm dashed #bbb;padding:1.5mm;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:.6mm;overflow:hidden;page-break-inside:avoid;background:#fff;color:#000;font-family:Arial,sans-serif}
      .lbl-sym svg{width:100%;height:auto;display:block}.lbl-txt{text-align:center;line-height:1.15;width:100%}.lbl-n{font-size:7pt;font-weight:700;overflow:hidden;max-height:2.4em}.lbl-p{font-size:9pt;font-weight:800}`;
    const box = document.createElement('div'); box.id = 'lbl-print'; box.innerHTML = html;
    document.head.appendChild(st); document.body.appendChild(box);
    this.close();
    const done = () => { box.remove(); st.remove(); window.removeEventListener('afterprint', done); };
    window.addEventListener('afterprint', done); setTimeout(() => window.print(), 150); setTimeout(done, 120000);
  }
};
