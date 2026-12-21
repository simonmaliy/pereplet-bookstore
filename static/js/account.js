// Личный кабинет: доступен только после входа (сервер проверяет токен)

import { isEnglish, translate } from "./language.js?v=account-orders";
import { apiRequest } from "./api.js?v=account-orders";
import { coverSrc, escapeHtml, showStatus } from "./common.js?v=account-orders";
import { formatRub } from "./currency.js?v=account-orders";

const statusElement = document.getElementById("account-status");

function goToLogin() {
  location.href = "login.html?next=/account.html";
}

let readingBooks = [];
const readingSearch = document.getElementById("reading-search");

function renderReadingList() {
  const query = readingSearch.value.trim().toLowerCase();
  const books = readingBooks.filter((book) =>
    [book.title, book.author].some((value) => value.toLowerCase().includes(query)));
  document.getElementById("reading-no-results").hidden = !readingBooks.length || books.length > 0;
  const list = document.getElementById("reading-list");
  document.getElementById("reading-empty").hidden = readingBooks.length > 0;
  list.innerHTML = books.map((book) => `
    <div class="reading-item" data-id="${book.id}">
      <img src="${escapeHtml(coverSrc(book.cover))}" alt="Обложка книги «${escapeHtml(book.title)}»" width="46" height="69">
      <div class="info">
        <a href="book.html?id=${book.id}">${escapeHtml(book.title)}</a><br>
        <span class="hint">${escapeHtml(book.author)} · ${formatRub(book.price)}</span>
      </div>
      <button class="btn btn-small btn-outline" type="button" data-remove>${translate("Убрать")}</button>
    </div>`).join("");
}

function renderOrders(orders) {
  document.getElementById("orders-empty").hidden = orders.length > 0;
  document.getElementById("orders").innerHTML = orders.map((order) => `
    <article class="order">
      <h3>${translate("Заказ")} #${order.id} — ${formatRub(order.total)}</h3>
      <p class="hint">${new Date(order.created_at).toLocaleString(isEnglish ? "en-GB" : "ru-RU")} · ${translate("статус")}: ${escapeHtml(order.status)}</p>
      <ul>${order.items.map((item) => `<li>${escapeHtml(item.title)} × ${item.quantity}</li>`).join("")}</ul>
      ${order.address ? `<p>${translate("Адрес доставки")}: ${escapeHtml(order.address)} · ${escapeHtml(order.phone)}</p>` : ""}
      ${order.status === "новый" ? `<button class="btn btn-small btn-outline" type="button" data-cancel="${order.id}">${translate("Отменить заказ")}</button>` : ""}
    </article>`).join("");
}

readingSearch.addEventListener("input", renderReadingList);

document.getElementById("orders").addEventListener("click", async (event) => {
  const button = event.target.closest("[data-cancel]");
  if (!button || button.disabled) return;
  button.disabled = true;
  try {
    await apiRequest(`/api/orders/${button.dataset.cancel}/cancel`, { method: "POST" });
    renderOrders(await apiRequest("/api/orders"));
  } catch (error) {
    showError(error.message);
    button.disabled = false;
  }
});

const passwordForm = document.getElementById("password-form");
passwordForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  const submit = passwordForm.querySelector("button");
  const status = document.getElementById("password-status");
  submit.disabled = true;
  try {
    const body = Object.fromEntries(new FormData(passwordForm));
    await apiRequest("/api/auth/change-password", { method: "POST", body });
    location.href = "login.html?next=/account.html&password-changed=1";
  } catch (error) {
    showStatus(status, error.message, "status-error");
    submit.disabled = false;
  }
});

document.getElementById("reading-list").addEventListener("click", async (event) => {
  const button = event.target.closest("[data-remove]");
  if (!button) return;
  const item = button.closest(".reading-item");
  try {
    await apiRequest(`/api/reading-list/${item.dataset.id}`, { method: "DELETE" });
    readingBooks = readingBooks.filter((book) => book.id !== Number(item.dataset.id));
    renderReadingList();
  } catch (error) {
    showError(error.message);
  }
});

function showError(message) {
  statusElement.hidden = false;
  showStatus(statusElement, message, "status-error");
}

document.getElementById("logout").addEventListener("click", async () => {
  try {
    await apiRequest("/api/auth/logout", { method: "POST" });
    location.href = "index.html";
  } catch (error) {
    showError(error.message);
  }
});

async function init() {
  try {
    const [user, readingList, orders] = await Promise.all([
      apiRequest("/api/me"),
      apiRequest("/api/reading-list"),
      apiRequest("/api/orders"),
    ]);
    document.getElementById("profile-name").textContent = user.name;
    document.getElementById("profile-email").textContent = user.email;
    document.getElementById("profile-date").textContent = new Date(user.created_at).toLocaleDateString(isEnglish ? "en-GB" : "ru-RU");
    readingBooks = readingList;
    renderReadingList();
    renderOrders(orders);
    statusElement.hidden = true;
    document.getElementById("account").hidden = false;
  } catch (error) {
    if (error.status === 401) goToLogin();
    else showStatus(statusElement, error.message, "status-error");
  }
}

init();
