// Корзина: количество меняется без перезагрузки, заказ оформляется на сервере

import { isEnglish, translate } from "./language.js?v=account-orders";
import { apiRequest } from "./api.js?v=account-orders";
import { coverSrc, escapeHtml, getCart, setCartQuantity, showStatus } from "./common.js?v=account-orders";
import { formatRub } from "./currency.js?v=account-orders";

import { bookOrderTotal, MAX_BOOK_QUANTITY } from "./order.js?v=account-orders";

let policy;
let submitting = false;
const checkoutForm = document.getElementById("checkout-form");

const table = document.getElementById("cart-table");
const body = document.getElementById("cart-body");
const statusElement = document.getElementById("cart-status");
const checkoutButton = document.getElementById("checkout");
const checkoutStatus = document.getElementById("checkout-status");

let books = {};

function rowHtml(book, quantity) {
  const title = escapeHtml(book.title);
  return `
    <tr data-id="${book.id}">
      <td>
        <div class="cart-book">
          <img src="${escapeHtml(coverSrc(book.cover))}" alt="Обложка книги «${title}»" width="48" height="72">
          <div><a href="book.html?id=${book.id}">${title}</a><br><span class="hint">${escapeHtml(book.author)}</span></div>
        </div>
      </td>
      <td data-label="Цена">${formatRub(book.price)}</td>
      <td data-label="Количество">
        <div class="qty">
          <button type="button" data-step="-1" aria-label="Уменьшить количество «${title}»">−</button>
          <output aria-live="polite">${quantity}</output>
          <button type="button" data-step="1" aria-label="Увеличить количество «${title}»"
            ${quantity >= Math.min(book.stock, MAX_BOOK_QUANTITY) ? "disabled" : ""}>+</button>
        </div>
      </td>
      <td data-label="Сумма">${formatRub(book.price * quantity)}</td>
      <td><button class="btn btn-small btn-outline" type="button" data-remove>${translate("Удалить")}</button></td>
    </tr>`;
}

function missingRow(id) {
  return `<tr data-id="${escapeHtml(id)}">
    <td colspan="4">${translate("Книга больше не продаётся")} (#${escapeHtml(id)})</td>
    <td><button class="btn btn-small btn-outline" type="button" data-remove>${translate("Удалить")}</button></td>
  </tr>`;
}

function render() {
  const cart = getCart();
  const ids = Object.keys(cart).filter((id) => books[id]);
  if (!Object.keys(cart).length) {
    table.hidden = true;
    showStatus(statusElement, "Корзина пуста. Добавьте книги из каталога.");
    statusElement.insertAdjacentHTML("beforeend", ' <a href="catalog.html">Перейти в каталог</a>');
  } else {
    table.hidden = false;
    showStatus(statusElement, "");
  }
  body.innerHTML = Object.keys(cart)
    .map((id) => books[id] ? rowHtml(books[id], cart[id]) : missingRow(id)).join("");

  const count = ids.reduce((sum, id) => sum + cart[id], 0);
  const lines = ids.map((id) => ({ price: books[id].price, qty: cart[id] }));
  const { subtotal, delivery, total } = policy
    ? bookOrderTotal(lines, policy.delivery_price, policy.free_from)
    : { subtotal: 0, delivery: 0, total: 0 };
  document.getElementById("summary-count").textContent = count;
  document.getElementById("summary-delivery").textContent = subtotal === 0 ? "—" : delivery ? formatRub(delivery) : translate("бесплатно");
  document.getElementById("summary-total").textContent = formatRub(total);
  const invalid = ids.some((id) => cart[id] > Math.min(books[id].stock, MAX_BOOK_QUANTITY));
  checkoutButton.disabled = submitting || !policy || !count || invalid || ids.length !== Object.keys(cart).length;
  if (invalid) showStatus(statusElement, "Уменьшите количество до доступного остатка или удалите позицию.", "status-error");
}

body.addEventListener("click", (event) => {
  const row = event.target.closest("tr[data-id]");
  if (!row || submitting) return;
  const id = row.dataset.id;
  const quantity = getCart()[id] || 0;
  if (event.target.closest("[data-remove]")) setCartQuantity(id, 0);
  const step = event.target.closest("[data-step]");
  if (step && books[id]) setCartQuantity(id, quantity + Number(step.dataset.step));
  render();
});

checkoutForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  if (checkoutButton.disabled) return;
  const items = Object.entries(getCart()).map(([bookId, quantity]) => ({ book_id: Number(bookId), quantity }));
  const { address, phone } = Object.fromEntries(new FormData(checkoutForm));
  submitting = true;
  checkoutButton.disabled = true;
  showStatus(checkoutStatus, "Оформляем заказ…", "loader");
  try {
    const order = await apiRequest("/api/orders", { method: "POST", body: { items, address, phone } });
    for (const { book_id, quantity } of items) {
      setCartQuantity(book_id, (getCart()[book_id] || 0) - quantity);
    }
    checkoutForm.reset();
    render();
    showStatus(checkoutStatus, isEnglish ? `Order #${order.id} placed. Total: ${formatRub(order.total)}.` : `Заказ № ${order.id} на ${formatRub(order.total)} оформлен.`, "status-ok");
    checkoutStatus.insertAdjacentHTML("beforeend", ' <a href="account.html">Мои заказы</a>');
  } catch (error) {
    showStatus(checkoutStatus, error.message, "status-error");
    if (error.status === 401) {
      checkoutStatus.insertAdjacentHTML("beforeend", ' <a href="login.html?next=/cart.html">Войти</a>');
    }
    if (error.status === 404 || error.status === 409) await init();
  } finally {
    submitting = false;
    render();
  }
});

async function init() {
  const ids = Object.keys(getCart());
  if (!ids.length) {
    render();
    return;
  }
  showStatus(statusElement, "Загружаем корзину…", "loader");
  try {
    const [list, conditions] = await Promise.all([
      apiRequest(`/api/books?ids=${ids.join(",")}`),
      apiRequest("/api/order-policy"),
    ]);
    policy = conditions;
    books = Object.fromEntries(list.map((book) => [book.id, book]));
    render();
  } catch (error) {
    showStatus(statusElement, error.message, "status-error");
  }
}

init();
