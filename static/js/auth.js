// Вход и регистрация

import { apiRequest } from "./api.js?v=account-orders";
import { showStatus } from "./common.js?v=account-orders";
import { rules, validateForm, validateOnInput } from "./validation.js?v=account-orders";

const loginForm = document.getElementById("login-form");
const registerForm = document.getElementById("register-form");
if (new URLSearchParams(location.search).has("password-changed")) {
  showStatus(document.getElementById("login-status"), "Пароль изменён. Войдите заново.", "status-ok");
}

// Переход только на страницу этого же сайта, чтобы ссылка ?next= не уводила на чужой адрес
function redirectAfterLogin() {
  const next = new URLSearchParams(location.search).get("next");
  location.href = next && /^\/(?:account|cart|book)\.html(?:[?#].*)?$/.test(next) ? next : "account.html";
}

const loginRules = {
  "login-email": rules.email,
  "login-password": (value) => (value ? "" : "Введите пароль"),
};

const registerRules = {
  "reg-name": rules.name,
  "reg-email": rules.email,
  "reg-password": rules.password,
  "reg-password2": (value) => {
    if (!value) return "Повторите пароль";
    return value === registerForm.querySelector("#reg-password").value ? "" : "Пароли не совпадают";
  },
};

validateOnInput(loginForm, loginRules);
validateOnInput(registerForm, registerRules);

async function submit(form, statusElement, path, body) {
  const button = form.querySelector("button[type=submit]");
  button.disabled = true;
  showStatus(statusElement, "Отправляем…", "loader");
  try {
    await apiRequest(path, { method: "POST", body });
    redirectAfterLogin();
  } catch (error) {
    showStatus(statusElement, error.message, "status-error");
    button.disabled = false;
  }
}

loginForm.addEventListener("submit", (event) => {
  event.preventDefault();
  if (!validateForm(loginForm, loginRules)) return;
  submit(loginForm, document.getElementById("login-status"), "/api/auth/login", {
    email: loginForm.querySelector("#login-email").value.trim(),
    password: loginForm.querySelector("#login-password").value,
  });
});

registerForm.addEventListener("submit", (event) => {
  event.preventDefault();
  if (!validateForm(registerForm, registerRules)) return;
  submit(registerForm, document.getElementById("register-status"), "/api/auth/register", {
    name: registerForm.querySelector("#reg-name").value.trim(),
    email: registerForm.querySelector("#reg-email").value.trim(),
    password: registerForm.querySelector("#reg-password").value,
  });
});

const loginPanel = document.getElementById("login-panel");
const registrationPanel = document.getElementById("register-panel");

for (const button of document.querySelectorAll(".auth-mode")) {
  button.addEventListener("click", () => {
    const target = document.getElementById(button.getAttribute("aria-controls"));
    loginPanel.hidden = target !== loginPanel;
    registrationPanel.hidden = target !== registrationPanel;
    target.querySelector("h2").focus();
  });
}
