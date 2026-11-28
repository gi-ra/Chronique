// Sale prices and discount-code rules, shared by the shop API, checkout,
// admin and SEO tags so a price is worked out the same way everywhere.

// Dates are stored as YYYY-MM-DD and compared in the shop's own time zone,
// so a sale "ending 30 Nov" runs until midnight in Queensland, not UTC.
const SHOP_TIME_ZONE = 'Australia/Brisbane';

function shopToday() {
  // en-CA formats as YYYY-MM-DD.
  return new Intl.DateTimeFormat('en-CA', { timeZone: SHOP_TIME_ZONE }).format(new Date());
}

// Accepts a date from an <input type="date"> (YYYY-MM-DD); anything else
// is treated as "no date".
function parseDate(input) {
  const s = String(input || '').trim();
  return /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : '';
}

// 'active' | 'scheduled' (starts later) | 'ended' — blank dates are open-ended.
function windowStatus(start, end, today = shopToday()) {
  if (start && today < start) return 'scheduled';
  if (end && today > end) return 'ended';
  return 'active';
}

// 'none' | 'active' | 'scheduled' | 'ended'
function saleStatus(row) {
  const sale = row && row.sale_price;
  if (sale == null || !(sale > 0) || !(sale < row.price)) return 'none';
  return windowStatus(row.sale_starts, row.sale_ends);
}

function isOnSale(row) {
  return saleStatus(row) === 'active';
}

function effectivePrice(row) {
  return isOnSale(row) ? row.sale_price : row.price;
}

// Parses the admin form's "Sale price" field. Blank, zero, or not below
// the regular price all mean "not on sale" (stored as NULL).
function parseSalePrice(input, regularPrice) {
  const n = parseFloat(input);
  if (!Number.isFinite(n) || n <= 0 || n >= regularPrice) return null;
  return Math.round(n * 100) / 100;
}

// 'active' | 'disabled' | 'scheduled' | 'ended' | 'used_up'
function codeStatus(row) {
  if (!row.active) return 'disabled';
  if (row.max_uses != null && row.used_count >= row.max_uses) return 'used_up';
  return windowStatus(row.starts_at, row.ends_at);
}

// Does this code's "applies to" rule cover this product row?
function codeCoversProduct(codeRow, productRow) {
  const scope = codeRow.applies_to || 'all';
  if (scope === 'all') return true;
  const targets = JSON.parse(codeRow.target_ids || '[]');
  if (scope === 'products') return targets.includes(productRow.id);
  if (scope === 'collections') {
    const productCollections = JSON.parse(productRow.collections || '[]');
    return productCollections.some((c) => targets.includes(c));
  }
  return false;
}

// lines: [{ product (db row), quantity }]. Works out what a code is worth
// against this cart. Returns { valid, error, discountCents, freeShipping, codeRow }.
function evaluateCode(codeRow, lines) {
  const fail = (error) => ({ valid: false, error, discountCents: 0, freeShipping: false, codeRow: null });
  if (!codeRow) return fail('That code is not valid.');
  const status = codeStatus(codeRow);
  if (status === 'disabled') return fail('That code is not valid.');
  if (status === 'used_up') return fail('That code has already been used up.');
  if (status === 'scheduled') return fail("That code isn't active yet.");
  if (status === 'ended') return fail('That code has expired.');

  const lineCents = (l) => Math.round(effectivePrice(l.product) * 100) * l.quantity;
  const subtotalCents = lines.reduce((sum, l) => sum + lineCents(l), 0);
  if (subtotalCents < codeRow.min_subtotal_cents) {
    return fail(`That code needs a minimum order of $${(codeRow.min_subtotal_cents / 100).toFixed(2)}.`);
  }
  const eligibleCents = lines
    .filter((l) => codeCoversProduct(codeRow, l.product))
    .reduce((sum, l) => sum + lineCents(l), 0);
  if (eligibleCents === 0) return fail("That code doesn't apply to anything in your bag.");

  if (codeRow.type === 'free_shipping') {
    return { valid: true, error: null, discountCents: 0, freeShipping: true, codeRow };
  }
  const discountCents =
    codeRow.type === 'percent'
      ? Math.round((eligibleCents * codeRow.value) / 100)
      : Math.min(codeRow.value, eligibleCents);
  return { valid: true, error: null, discountCents, freeShipping: false, codeRow };
}

module.exports = {
  shopToday,
  parseDate,
  saleStatus,
  isOnSale,
  effectivePrice,
  parseSalePrice,
  codeStatus,
  evaluateCode,
};
