import { translate } from "./language.js?v=account-orders";
// Общие функции для всех страниц: корзина, шапка, карточка книги

import { apiRequest } from "./api.js?v=account-orders";
import { MAX_BOOK_QUANTITY } from "./order.js?v=account-orders";
import { convertPrice, formatRub } from "./currency.js?v=account-orders";

const CART_KEY = "pereplet-cart";

// ---------- Корзина хранится в браузере до оформления заказа ----------

export function getCart() {
  try {
    return JSON.parse(localStorage.getItem(CART_KEY)) || {};
  } catch {
    return {};
  }
}

function saveCart(cart) {
  localStorage.setItem(CART_KEY, JSON.stringify(cart));
  updateCartCount();
  updateCartActions();
}

export function addToCart(bookId, quantity = 1) {
  const cart = getCart();
  cart[bookId] = (cart[bookId] || 0) + quantity;
  saveCart(cart);
}

export function setCartQuantity(bookId, quantity) {
  const cart = getCart();
  if (quantity > 0) cart[bookId] = quantity;
  else delete cart[bookId];
  saveCart(cart);
}

export function clearCart() {
  saveCart({});
}

export function updateCartCount() {
  const total = Object.values(getCart()).reduce((sum, qty) => sum + qty, 0);
  document.querySelectorAll("[data-cart-count]").forEach((el) => {
    el.textContent = total;
  });
}

// ---------- Шапка: ссылка «Войти» или «Кабинет» ----------

async function updateAccountLink() {
  const link = document.querySelector("[data-account-link]");
  if (!link) return;
  try {
    await apiRequest("/api/me");
    link.textContent = translate("Кабинет");
  } catch {
    link.textContent = translate("Войти");
  }
}

// ---------- Карточка книги ----------

export function escapeHtml(text) {
  const div = document.createElement("div");
  div.textContent = text;
  return div.innerHTML.replaceAll('"', "&quot;").replaceAll("'", "&#39;");
}

export function coverSrc(cover) {
  return /^img\/covers\/[0-9]+\.svg$/.test(cover) ? cover : "favicon.svg";
}

export function priceHtml(rub, currency, rates) {
  const alt = convertPrice(rub, currency, rates);
  return `${formatRub(rub)}${alt ? `<span class="price-alt">${alt}</span>` : ""}`;
}

export function cartActionHtml(book, small = false) {
  const quantity = getCart()[book.id] || 0;
  const size = small ? " btn-small" : "";
  return `<span class="cart-action" data-cart-book="${book.id}" data-stock="${Math.min(book.stock, MAX_BOOK_QUANTITY)}">
    <button class="btn${size}" type="button" data-add-to-cart
      ${quantity ? "hidden" : ""} ${book.stock === 0 ? "disabled" : ""}>${translate(book.stock === 0 ? "Нет в наличии" : "В корзину")}</button>
    <span class="cart-stepper" role="group" aria-label="${escapeHtml(book.title)}" ${quantity ? "" : "hidden"}>
      <button type="button" data-cart-step="-1" aria-label="${translate("Уменьшить количество")}">−</button>
      <output aria-live="polite">${quantity}</output>
      <button type="button" data-cart-step="1" aria-label="${translate("Увеличить количество")}"
        ${quantity >= Math.min(book.stock, MAX_BOOK_QUANTITY) ? "disabled" : ""}>+</button>
    </span>
  </span>`;
}

function updateCartActions() {
  const cart = getCart();
  for (const action of document.querySelectorAll("[data-cart-book]")) {
    const quantity = cart[action.dataset.cartBook] || 0;
    action.querySelector("[data-add-to-cart]").hidden = quantity > 0;
    action.querySelector(".cart-stepper").hidden = quantity === 0;
    const output = action.querySelector("output");
    if (output.textContent !== String(quantity)) output.textContent = quantity;
    action.querySelector('[data-cart-step="1"]').disabled = quantity >= Number(action.dataset.stock);
  }
}

export function bookCardHtml(book, currency = "RUB", rates = null) {
  const title = escapeHtml(book.title);
  return `
    <li>
      <article class="book-card">
        <a class="cover-link" href="book.html?id=${book.id}" tabindex="-1" aria-hidden="true">
          <img src="${coverSrc(book.cover)}" alt="Обложка книги «${title}»" width="300" height="450" loading="lazy">
        </a>
        <div class="body">
          <span class="genre-label">${escapeHtml(translate(book.genre_name))}</span>
          <h3><a href="book.html?id=${book.id}">${title}</a></h3>
          <p class="author">${escapeHtml(book.author)}, ${book.year}</p>
          <div class="card-footer">
            <span class="price" data-price="${book.price}">${priceHtml(book.price, currency, rates)}</span>
            ${cartActionHtml(book, true)}
          </div>
        </div>
      </article>
    </li>`;
}

// Одна подписка на весь список: работает и для карточек, добавленных позже
export function handleAddToCartClicks(container) {
  container.addEventListener("click", (event) => {
    const button = event.target.closest("[data-add-to-cart], [data-cart-step]");
    if (!button || button.disabled || button.hidden) return;
    const action = button.closest("[data-cart-book]");
    const id = Number(action.dataset.cartBook);
    const quantity = getCart()[id] || 0;
    const step = Number(button.dataset.cartStep || 1);
    if (step > 0 && quantity >= Number(action.dataset.stock)) return;

    const nextQuantity = quantity + step;
    setCartQuantity(id, nextQuantity);
    if (!nextQuantity) {
      action.querySelector("[data-add-to-cart]").focus();
    } else if (!quantity || button.disabled) {
      action.querySelector('[data-cart-step="-1"]').focus();
    }
    if (!quantity && nextQuantity) container.dispatchEvent(new CustomEvent("book-added-to-cart"));
  });
}

export function showStatus(element, message, type = "") {
  element.className = `status ${type}`.trim();
  element.textContent = translate(message);
}

function refreshCartUi() {
  updateCartCount();
  updateCartActions();
}
window.addEventListener("pageshow", refreshCartUi);
window.addEventListener("storage", (event) => {
  if (event.key === CART_KEY || event.key === null) refreshCartUi();
});
updateCartCount();
updateAccountLink();
