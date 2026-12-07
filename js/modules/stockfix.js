'use strict';
/* ═══════════════ STOCKFIX — évite et corrige les prix d'achat saisis « par lot » ═══════════════
   Le prix d'achat d'un produit est TOUJOURS le prix d'UNE unité de base. Si on saisit le prix d'un lot
   (paquet, casier, carton) avec une quantité en unités, la valeur du stock devient fausse. */
const StockFix = {
  _big(item) { return (item.formats || []).filter(f => f && f.n > 1).sort((a, b) => b.n - a.n)[0] || null; },
  _r2(x) { return Math.round(x * 100) / 100; },

  // Aide à la saisie dans « Ajouter » : affiche le prix par unité calculé
  hint() {
    const el = document.getElementById('i-buy-hint'); if (!el) return;
    const buy = Utils.num(document.getElementById('i-buy')?.value), n = Utils.num(document.getElementById('i-pack-n')?.value);
    const pk = document.getElementById('i-pack-name')?.value.trim(), u = document.getElementById('i-unit')?.value.trim() || 'unité';
    el.textContent = (buy > 0 && n > 0 && pk) ? `= ${Utils.currency(this._r2(buy / n))} par ${u} (le prix saisi est celui d'un ${pk})` : '';
  },

  // Ajout d'un produit sans lot : prix d'achat ≥ prix de vente ?
  async confirmBuy(buy, sell) {
    return SmpModal.confirm(`Le prix d'achat (${Utils.currency(buy)}) est supérieur ou égal au prix de vente (${Utils.currency(sell)}).\n\nSi ${Utils.currency(buy)} est le prix d'un lot (paquet, casier, carton), remplis « Acheté par » et « Unités par conditionnement » : l'app calculera le prix d'une unité.\n\nContinuer quand même ?`,
      { title: 'Prix d\'achat à vérifier', icon: '⚠️', okLabel: 'Continuer quand même', okClass: 'btn-warning', cancelLabel: 'Corriger' });
  },

  // Modification d'un produit : renvoie le prix d'achat à enregistrer, ou null pour annuler
  async askBuy(buy, sell, big) {
    if (!big) return (await this.confirmBuy(buy, sell)) ? buy : null;
    const per = this._r2(buy / big.n);
    const useLot = await SmpModal.confirm(`Le prix d'achat (${Utils.currency(buy)}) dépasse le prix de vente d'une unité (${Utils.currency(sell)}).\n\nEst-ce le prix d'un « ${big.name} » (${Formats.qtyText(big.n)} unités) ? L'unité reviendrait alors à ${Utils.currency(per)}.`,
      { title: 'Prix d\'achat par lot ?', icon: '⚠️', okLabel: `Oui, diviser par ${Formats.qtyText(big.n)}`, okClass: 'btn-warning', cancelLabel: 'Non, garder tel quel' });
    return useLot ? per : buy;
  },

  // Produits dont le prix d'achat ressemble à un prix de lot
  candidates() {
    return ((DB.data && DB.data.items) || []).filter(i => Formats.has(i) && (i.sell || 0) > 0 && (i.buy || 0) >= i.sell && this._big(i));
  },
  refresh() {
    const b = document.getElementById('fix-buy-btn'); if (!b) return;
    const n = this.candidates().length;
    b.style.display = n ? '' : 'none';
    b.textContent = `Corriger les prix d'achat (${n})`;
  },
  async run() {
    if (!Auth.isAdmin()) return UI.toast(I18n.t('toast_err_admin'), 'danger');
    const c = this.candidates(); if (!c.length) { this.refresh(); return; }
    const ex = c.slice(0, 5).map(i => `• ${i.name} : ${Utils.currency(i.buy)} → ${Utils.currency(this._r2(i.buy / this._big(i).n))}`).join('\n');
    if (!await SmpModal.confirm(`${c.length} produit(s) ont un prix d'achat supérieur ou égal à leur prix de vente. Cela vient souvent d'un prix de lot saisi pour une seule unité.\n\nCorrection proposée : diviser par le nombre d'unités du plus grand format.\n\n${ex}${c.length > 5 ? '\n…' : ''}`,
      { title: 'Corriger les prix d\'achat', icon: '🛠', okLabel: 'Corriger', okClass: 'btn-warning', cancelLabel: 'Annuler' })) return;
    c.forEach(i => { i.buy = this._r2(i.buy / this._big(i).n); });
    DB.save(); UI.renderAll();
    UI.toast(`${c.length} prix d'achat corrigé(s).`, 'success');
  },
  init() {
    if (typeof UI === 'undefined' || UI._sfWrapped) return;
    const o = UI.renderAll; UI._sfWrapped = true;
    UI.renderAll = function () { const r = o.apply(this, arguments); StockFix.refresh(); return r; };
    this.refresh();
  }
};
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => StockFix.init()); else StockFix.init();
