"use strict";

const STORAGE_KEY = "rashody";
const initialCategories = ["Еда", "Транспорт", "Дом"];
const byId = (id) => document.getElementById(id);
const expenseForm = byId("expense-form");
const budgetForm = byId("budget-form");
let data = { categories: [...initialCategories], expenses: [] };

function localDate(date = new Date()) {
  return `${String(date.getFullYear()).padStart(4, "0")}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

function validDate(value) {
  return /^\d{4}-\d{2}-\d{2}$/.test(value) && value.slice(0, 4) !== "0000" &&
    localDate(new Date(`${value}T12:00:00`)) === value;
}

function money(amount, currency) {
  const digits = String(amount).padStart(currency === "USD" ? 3 : 1, "0");
  const whole = currency === "USD" ? digits.slice(0, -2) : digits;
  const grouped = whole.replace(/\B(?=(\d{3})+(?!\d))/g, " ");
  return currency === "USD" ? `${grouped},${digits.slice(-2)} $` : `${grouped} ₸`;
}

function parseAmount(value, currency) {
  const raw = value.trim().replace(/[ \u00a0\u202f]/g, "");
  if (!(currency === "USD" ? /^\d+([.,]\d{1,2})?$/ : /^\d+$/).test(raw)) return null;
  const [whole, fraction = ""] = raw.split(/[.,]/);
  const amount = Number(currency === "USD" ? whole + fraction.padEnd(2, "0") : whole);
  return Number.isSafeInteger(amount) && amount > 0 ? amount : null;
}

function totals(expenses) {
  return expenses.reduce((sum, expense) => {
    sum[expense.currency] += expense.amount;
    return sum;
  }, { KZT: 0, USD: 0 });
}

function renderTotals(prefix, sum) {
  byId(`${prefix}-total`).textContent = money(sum.KZT, "KZT");
  byId(`${prefix}-total-usd`).textContent = money(sum.USD, "USD");
}

function renderMonthComparison(current, previous) {
  for (const currency of Object.keys(current)) {
    const suffix = currency.toLowerCase();
    const difference = current[currency] - previous[currency];
    byId(`previous-total-${suffix}`).textContent = money(previous[currency], currency);
    byId(`month-change-${suffix}`).textContent = difference === 0
      ? "Без изменений"
      : `${difference > 0 ? "Больше" : "Меньше"} на ${money(Math.abs(difference), currency)}`;
  }
}

function renderTopCategories(expenses) {
  const sums = { KZT: new Map(), USD: new Map() };
  for (const { category, currency, amount } of expenses) {
    const categories = sums[currency];
    categories.set(category, (categories.get(category) ?? 0) + amount);
  }

  byId("month-empty").hidden = expenses.length > 0;
  byId("month-categories").hidden = expenses.length === 0;
  for (const [currency, categories] of Object.entries(sums)) {
    const section = byId(`month-categories-${currency.toLowerCase()}`);
    section.hidden = categories.size === 0;
    const top = [...categories]
      .sort(([nameA, amountA], [nameB, amountB]) => amountB - amountA || nameA.localeCompare(nameB, "ru-RU"))
      .slice(0, 3);
    section.querySelector("ul").replaceChildren(...top.map(([name, amount]) => {
      const item = document.createElement("li");
      const category = document.createElement("span");
      category.textContent = name;
      const total = document.createElement("strong");
      total.textContent = money(amount, currency);
      item.append(category, total);
      return item;
    }));
  }
}

function fieldError(id, message) {
  const field = byId(id);
  field.setAttribute("aria-invalid", String(Boolean(message)));
  byId(`${id}-error`).textContent = message;
  byId(`${id}-error`).hidden = !message;
}

function save(next) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    data = next;
    byId("storage-error").hidden = true;
    return true;
  } catch {
    byId("storage-error").textContent = "Не удалось сохранить данные. Проверьте свободное место и разрешение браузера на хранение данных. Введённое осталось в форме.";
    byId("storage-error").hidden = false;
    return false;
  }
}

function budgetTotal(limits) {
  return limits.reduce((sum, limit) => sum + limit.amount, 0);
}

function validBudgets(budgets, categories) {
  return budgets && typeof budgets === "object" && !Array.isArray(budgets) &&
    Object.entries(budgets).every(([month, limits]) =>
      /^\d{4}-(0[1-9]|1[0-2])$/.test(month) && month.slice(0, 4) !== "0000" &&
      Array.isArray(limits) &&
      limits.every((limit) => limit && categories.includes(limit.category) &&
        Number.isSafeInteger(limit.amount) && limit.amount > 0) &&
      new Set(limits.map((limit) => limit.category)).size === limits.length &&
      Number.isSafeInteger(budgetTotal(limits))
    );
}

function load() {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved === null) return;
    const parsed = JSON.parse(saved);
    if (!parsed || !Array.isArray(parsed.categories) || !Array.isArray(parsed.expenses) ||
      !initialCategories.every((name) => parsed.categories.includes(name)) ||
      !parsed.categories.every((name) => typeof name === "string" && name.trim()) ||
      !parsed.expenses.every((expense) => expense && Number.isSafeInteger(expense.amount) && expense.amount > 0 &&
        parsed.categories.includes(expense.category) && typeof expense.date === "string" && validDate(expense.date) &&
        typeof expense.comment === "string" && (expense.currency === undefined || ["KZT", "USD"].includes(expense.currency)))) {
      throw new Error("Invalid saved data");
    }
    parsed.expenses = parsed.expenses.map((expense) => ({ ...expense, currency: expense.currency === undefined ? "KZT" : expense.currency }));
    if (!Object.values(totals(parsed.expenses)).every(Number.isSafeInteger)) throw new Error("Invalid saved total");
    if (parsed.budgets !== undefined && !validBudgets(parsed.budgets, parsed.categories)) {
      throw new Error("Invalid saved budgets");
    }
    data = parsed;
  } catch {
    byId("storage-error").textContent = "Не удалось прочитать сохранённые данные. Они не изменены. Добавление недоступно: проверьте разрешение браузера на хранение данных или восстановите сохранённые записи.";
    byId("storage-error").hidden = false;
    expenseForm.querySelectorAll("input, select, textarea, button").forEach((field) => { field.disabled = true; });
    byId("budget-fields").disabled = true;
  }
}

function renderCategories(selected = byId("category").value) {
  byId("category").replaceChildren(...data.categories.map((name) => new Option(name, name)));
  byId("category").value = data.categories.includes(selected) ? selected : data.categories[0];
}

function renderBudget(now = new Date()) {
  const month = localDate(now).slice(0, 7);
  const limits = data.budgets?.[month] ?? [];
  const limitedCategories = new Set(limits.map((limit) => limit.category));
  const available = data.categories.filter((category) => !limitedCategories.has(category));
  const select = byId("budget-category");
  const selected = select.value;
  select.replaceChildren(...available.map((category) => new Option(category, category)));
  if (available.includes(selected)) select.value = selected;
  budgetForm.dataset.month = month;
  budgetForm.hidden = available.length === 0;
  byId("budget-month-label").textContent = now.toLocaleDateString("ru-RU", { month: "long", year: "numeric" });
  byId("budget-empty").hidden = limits.length > 0;
  const list = byId("budget-list");
  list.hidden = limits.length === 0;
  list.replaceChildren(...limits.map((limit) => {
    const item = document.createElement("li");
    item.className = "budget-limit";
    const category = document.createElement("span");
    category.textContent = limit.category;
    const amount = document.createElement("strong");
    amount.textContent = money(limit.amount, "KZT");
    item.append(category, amount);
    return item;
  }));
}

function render() {
  const now = new Date();
  const month = localDate(now).slice(0, 7);
  const previousDate = new Date(now);
  previousDate.setDate(0);
  const previousMonth = localDate(previousDate).slice(0, 7);
  const monthExpenses = data.expenses.filter((expense) => expense.date.slice(0, 7) === month);
  const previousExpenses = data.expenses.filter((expense) => expense.date.slice(0, 7) === previousMonth);
  const monthTotals = totals(monthExpenses);
  byId("month-label").textContent = now.toLocaleDateString("ru-RU", { month: "long", year: "numeric" });
  renderBudget(now);
  renderTotals("month", monthTotals);
  renderTopCategories(monthExpenses);
  renderMonthComparison(monthTotals, totals(previousExpenses));

  const from = byId("period-from").value;
  const to = byId("period-to").value;
  const invalidFrom = Boolean(from) && !validDate(from);
  const invalidTo = Boolean(to) && !validDate(to);
  const reversed = from && to && from > to;
  const invalidPeriod = invalidFrom || invalidTo || reversed;
  byId("period-error").textContent = reversed ? "Дата «С» должна быть не позже даты «По»." : "Укажите корректные даты периода.";
  byId("period-error").hidden = !invalidPeriod;
  byId("period-from").setAttribute("aria-invalid", String(Boolean(invalidFrom || reversed)));
  byId("period-to").setAttribute("aria-invalid", String(Boolean(invalidTo || reversed)));
  byId("period-summary").hidden = invalidPeriod || !(from || to);

  const expenses = data.expenses.filter((expense) => invalidPeriod ||
    ((!from || expense.date >= from) && (!to || expense.date <= to)))
    .sort((a, b) => b.date.localeCompare(a.date));
  renderTotals("period", totals(expenses));
  byId("empty-state").hidden = expenses.length > 0;
  byId("empty-state").textContent = data.expenses.length ? "За этот период трат нет" : "Пока нет трат";
  byId("expense-list").replaceChildren(...expenses.map((expense) => {
    const item = document.createElement("li");
    item.className = "expense";
    const category = document.createElement("p");
    category.className = "expense-category";
    category.textContent = expense.category;
    const amount = document.createElement("p");
    amount.className = "expense-amount";
    amount.textContent = money(expense.amount, expense.currency);
    const date = document.createElement("time");
    date.className = "expense-date";
    date.dateTime = expense.date;
    date.textContent = expense.date.split("-").reverse().join(".");
    item.append(category, amount, date);
    if (expense.comment) {
      const comment = document.createElement("p");
      comment.className = "expense-comment";
      comment.textContent = expense.comment;
      item.append(comment);
    }
    return item;
  }));
}

budgetForm.addEventListener("submit", (event) => {
  event.preventDefault();
  if (byId("budget-fields").disabled) return;

  const now = new Date();
  const month = localDate(now).slice(0, 7);
  if (budgetForm.dataset.month !== month) {
    renderBudget(now);
    fieldError("budget-amount", "Месяц изменился. Проверьте категорию и сохраните лимит снова.");
    return;
  }

  const category = byId("budget-category").value;
  const limits = data.budgets?.[month] ?? [];
  if (!data.categories.includes(category) || limits.some((limit) => limit.category === category)) return;

  const amountField = byId("budget-amount");
  const amount = parseAmount(amountField.value, "KZT");
  const message = amount === null
    ? "Введите положительный лимит в целых тенге, например 15 000."
    : !Number.isSafeInteger(budgetTotal(limits) + amount)
      ? "Лимит слишком велик для точного расчёта бюджета." : "";
  fieldError("budget-amount", message);
  if (message) {
    amountField.focus();
    return;
  }

  const budgets = { ...data.budgets, [month]: [...limits, { category, amount }] };
  if (!save({ ...data, budgets })) return;
  amountField.value = "";
  renderBudget(now);
  (budgetForm.hidden ? byId("budget-list") : byId("budget-category")).focus();
});

expenseForm.addEventListener("submit", (event) => {
  event.preventDefault();
  byId("save-status").textContent = "";
  const currency = byId("currency").value;
  const amount = parseAmount(byId("amount").value, currency);
  const category = byId("category").value;
  const date = byId("date").value;
  const amountError = amount === null
    ? currency === "USD" ? "Введите положительную сумму в долларах, не более двух знаков после запятой." : "Введите положительную сумму в целых тенге, например 5 000."
    : !Number.isSafeInteger(totals(data.expenses)[currency] + amount)
      ? "Сумма слишком велика для точного расчёта итога." : "";
  fieldError("amount", amountError);
  fieldError("currency", ["KZT", "USD"].includes(currency) ? "" : "Выберите валюту.");
  fieldError("category", data.categories.includes(category) ? "" : "Выберите категорию.");
  fieldError("date", validDate(date) ? "" : "Укажите корректную дату.");
  const firstInvalid = expenseForm.querySelector('[aria-invalid="true"]:not(#new-category)');
  if (firstInvalid) {
    firstInvalid.focus();
    return;
  }
  const expense = { amount, currency, category, date, comment: byId("comment").value.trim() };
  if (!save({ ...data, expenses: [expense, ...data.expenses] })) return;
  byId("amount").value = "";
  byId("comment").value = "";
  render();
  byId("save-status").textContent = "Трата добавлена";
  byId("amount").focus();
});

byId("currency").addEventListener("change", () => {
  byId("amount").inputMode = byId("currency").value === "USD" ? "decimal" : "numeric";
  byId("amount").placeholder = byId("currency").value === "USD" ? "12,50" : "5 000";
  fieldError("amount", "");
  fieldError("currency", "");
});

byId("save-category").addEventListener("click", () => {
  const name = byId("new-category").value.trim();
  fieldError("new-category", name ? "" : "Введите название категории.");
  if (!name) {
    byId("new-category").focus();
    return;
  }
  const existing = data.categories.find((category) => category.toLocaleLowerCase("ru-RU") === name.toLocaleLowerCase("ru-RU"));
  if (!existing && !save({ ...data, categories: [...data.categories, name] })) return;
  renderCategories(existing || name);
  renderBudget();
  fieldError("category", "");
  byId("new-category").value = "";
  byId("category-details").open = false;
  byId("category").focus();
});

byId("new-category").addEventListener("keydown", (event) => {
  if (event.key === "Enter") {
    event.preventDefault();
    byId("save-category").click();
  }
});

byId("period-from").addEventListener("change", render);
byId("period-to").addEventListener("change", render);
byId("reset-period").addEventListener("click", () => {
  byId("period-from").value = "";
  byId("period-to").value = "";
  render();
});

document.querySelectorAll("[data-days]").forEach((button) => {
  button.addEventListener("click", () => {
    const end = new Date();
    const start = new Date(end);
    start.setDate(start.getDate() - Number(button.dataset.days) + 1);
    byId("period-from").value = localDate(start);
    byId("period-to").value = localDate(end);
    render();
  });
});

load();
renderCategories();
byId("date").value = localDate();
render();
document.addEventListener("visibilitychange", () => {
  if (!document.hidden) render();
});
