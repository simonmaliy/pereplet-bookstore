import { translate } from "./language.js?v=account-orders";
// Главная: подборки по жанру переключаются без перезагрузки страницы

import { getSelectedCurrency, loadRates } from "./currency.js?v=account-orders";
import { apiRequest } from "./api.js?v=account-orders";
import { bookCardHtml, handleAddToCartClicks, showStatus } from "./common.js?v=account-orders";

const currency = getSelectedCurrency();
const rates = currency === "RUB" ? Promise.resolve(null) : loadRates().catch(() => null);
const tabs = document.getElementById("genre-tabs");
const picks = document.getElementById("picks");
const statusElement = document.getElementById("picks-status");

async function showPicks(genre) {
  showStatus(statusElement, "Загружаем подборку…", "loader");
  const query = genre ? `genre=${encodeURIComponent(genre)}` : "featured=true";
  try {
    const [books, exchange] = await Promise.all([apiRequest(`/api/books?${query}`), rates]);
    picks.innerHTML = books.slice(0, 6).map((book) => bookCardHtml(book, currency, exchange)).join("");
    showStatus(statusElement, books.length ? "" : "В этом жанре пока нет книг.");
  } catch (error) {
    picks.innerHTML = "";
    showStatus(statusElement, error.message, "status-error");
  }
}

async function loadGenreTabs() {
  try {
    const genres = await apiRequest("/api/genres");
    for (const genre of genres) {
      const button = document.createElement("button");
      button.type = "button";
      button.dataset.genre = genre.slug;
      button.setAttribute("aria-pressed", "false");
      button.textContent = translate(genre.name);
      tabs.append(button);
    }
  } catch {
    // Без списка жанров остаётся вкладка «Выбор редакции»
  }
}

tabs.addEventListener("click", (event) => {
  const button = event.target.closest("button");
  if (!button) return;
  tabs.querySelectorAll("button").forEach((b) => b.setAttribute("aria-pressed", String(b === button)));
  showPicks(button.dataset.genre);
});

handleAddToCartClicks(picks);
loadGenreTabs();
showPicks("");
