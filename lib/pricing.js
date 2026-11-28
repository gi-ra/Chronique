// A product can be put on sale from admin by setting sale_price below its
// regular price. Everywhere that charges or displays a price should go
// through effectivePrice() so the sale is honoured consistently (shop,
// cart, Stripe checkout, manual orders, SEO tags).
function isOnSale(row) {
  const sale = row && row.sale_price;
  return sale != null && sale > 0 && sale < row.price;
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

module.exports = { isOnSale, effectivePrice, parseSalePrice };
