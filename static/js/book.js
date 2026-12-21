import { isEnglish, translate } from "./language.js?v=account-orders";
// Страница книги: данные по идентификатору из адреса ?id=…

import { apiRequest } from "./api.js?v=account-orders";
import { bookCardHtml, cartActionHtml, handleAddToCartClicks, priceHtml, showStatus } from "./common.js?v=account-orders";
import { setupCurrencySelect } from "./currency.js?v=account-orders";

const bookId = Number(new URLSearchParams(location.search).get("id"));
const statusElement = document.getElementById("book-status");
const actionStatus = document.getElementById("action-status");
const cartAction = document.getElementById("book-cart-action");
let book = null;

function fill(id, text) {
  document.getElementById(id).textContent = text;
}

function renderBook() {
  document.title = `${book.title} — ${isEnglish ? "Pereplet" : "«Переплёт»"}`;
  fill("crumb-title", book.title);
  fill("book-genre", translate(book.genre_name));
  fill("book-title", book.title);
  fill("book-author", book.author);
  fill("book-description", book.description);
  fill("book-year", book.year);
  fill("book-pages", book.pages);
  fill("book-binding", translate(book.binding));
  fill("book-stock", isEnglish ? (book.stock > 0 ? book.stock + " in stock" : "Out of stock") : book.stock > 0 ? `в наличии, ${book.stock} шт.` : "нет в наличии");
  const cover = document.getElementById("book-cover");
  cover.src = book.cover;
  cover.alt = `Обложка книги «${book.title}», ${book.author}`;
  cartAction.innerHTML = cartActionHtml(book);
  document.getElementById("book").hidden = false;
}

async function loadSimilar() {
  try {
    const books = await apiRequest(`/api/books?genre=${encodeURIComponent(book.genre_slug)}`);
    const others = books.filter((b) => b.id !== book.id).slice(0, 4);
    if (!others.length) return;
    const list = document.getElementById("similar");
    list.innerHTML = others.map((b) => bookCardHtml(b)).join("");
    handleAddToCartClicks(list);
    document.getElementById("similar-section").hidden = false;
  } catch {
    // Блок «Ещё в этом жанре» необязателен — при ошибке просто не показываем его
  }
}

handleAddToCartClicks(cartAction);
cartAction.addEventListener("book-added-to-cart", () => {
  showStatus(actionStatus, isEnglish ? `“${book.title}” added to your cart.` : `«${book.title}» добавлена в корзину.`, "status-ok");
});

document.getElementById("read-later").addEventListener("click", async () => {
  try {
    await apiRequest("/api/reading-list", { method: "POST", body: { book_id: book.id } });
    showStatus(actionStatus, "Книга добавлена в список «Прочитать позже».", "status-ok");
  } catch (error) {
    if (error.status === 401) {
      location.href = `login.html?next=${encodeURIComponent(location.pathname + location.search)}`;
      return;
    }
    showStatus(actionStatus, error.message, "status-error");
  }
});

async function init() {
  if (!Number.isInteger(bookId) || bookId <= 0) {
    showStatus(statusElement, "Книга не выбрана. Вернитесь в каталог.", "status-error");
    return;
  }
  try {
    book = await apiRequest(`/api/books/${bookId}`);
  } catch (error) {
    showStatus(statusElement, error.message, "status-error");
    return;
  }
  showStatus(statusElement, "");
  renderBook();
  setupCurrencySelect(
    document.getElementById("currency"),
    document.getElementById("currency-status"),
    (rates, code) => {
      document.getElementById("book-price").innerHTML = priceHtml(book.price, code, rates);
    },
  );
  loadSimilar();
}

init();
