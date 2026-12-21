export const MAX_BOOK_QUANTITY = 20;

export function mergeBookOrder(lines, maxQty) {
  const quantities = new Map();
  for (const { bookId, qty } of lines) {
    quantities.set(bookId, (quantities.get(bookId) ?? 0) + qty);
  }
  return [...quantities]
    .filter(([, qty]) => qty >= 1 && qty <= maxQty)
    .sort(([a], [b]) => a - b)
    .map(([bookId, qty]) => ({ bookId, qty }));
}

export function bookOrderTotal(lines, deliveryPrice, freeFrom) {
  const subtotal = lines.reduce((sum, { price, qty }) => sum + price * qty, 0);
  const delivery = subtotal === 0 || subtotal >= freeFrom ? 0 : deliveryPrice;
  return { subtotal, delivery, total: subtotal + delivery };
}
