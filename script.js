import { initializeApp } from "https://www.gstatic.com/firebasejs/12.11.0/firebase-app.js";
import {
  getAuth,
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  onAuthStateChanged,
  signOut,
  setPersistence,
  browserLocalPersistence,
  browserSessionPersistence
} from "https://www.gstatic.com/firebasejs/12.11.0/firebase-auth.js";
import {
  getFirestore,
  doc,
  setDoc,
  getDoc,
  collection,
  addDoc,
  getDocs,
  deleteDoc,
  serverTimestamp
} from "https://www.gstatic.com/firebasejs/12.11.0/firebase-firestore.js";

const firebaseConfig = {
  apiKey: "AIzaSyAxO__YSs0Jdnc9cqGp-4prcgS3S7CgX6k",
  authDomain: "azhar-financials-8c82f.firebaseapp.com",
  projectId: "azhar-financials-8c82f",
  storageBucket: "azhar-financials-8c82f.firebasestorage.app",
  messagingSenderId: "1095410830592",
  appId: "1:1095410830592:web:ff36e5d12507bc6659f7e5"
};

const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getFirestore(app);

const $ = (id) => document.getElementById(id);

let currentUser = null;
let state = {
  profile: null,
  income: [],
  expenses: [],
  cards: []
};

function escapeHtml(value) {
  return String(value ?? "").replace(/[&<>"']/g, (m) => {
    const map = {
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#039;"
    };
    return map[m];
  });
}

function formatMoney(value) {
  const num = Number(value || 0);
  return num.toLocaleString(undefined, {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  });
}

function formatPercent(value) {
  return `${Number(value || 0).toFixed(0)}%`;
}

function monthLabel(monthValue) {
  if (!monthValue) return "-";
  const [year, month] = monthValue.split("-");
  const date = new Date(Number(year), Number(month) - 1, 1);
  return date.toLocaleDateString(undefined, { month: "short", year: "numeric" });
}

function showAuthMessage(message = "", isError = true) {
  const box = $("authMessage");
  box.textContent = message;
  box.style.color = isError ? "#ffd0d0" : "#9ef0b8";
}

function showAppMessage(message = "", isError = false) {
  const box = $("appMessage");
  box.textContent = message;
  box.style.color = isError ? "#ffd0d0" : "#9ef0b8";
}

function clearMessages() {
  showAuthMessage("");
  showAppMessage("");
}

function resetState() {
  state = {
    profile: null,
    income: [],
    expenses: [],
    cards: []
  };
}

function setTodayDefaults() {
  const today = new Date();
  const yyyy = today.getFullYear();
  const mm = String(today.getMonth() + 1).padStart(2, "0");
  const dd = String(today.getDate()).padStart(2, "0");

  $("expenseDate").value = `${yyyy}-${mm}-${dd}`;
  $("incomeMonth").value = `${yyyy}-${mm}`;
}

function setAuthMode(mode) {
  const isLogin = mode === "login";
  $("loginForm").classList.toggle("hidden", !isLogin);
  $("registerForm").classList.toggle("hidden", isLogin);
  $("tabLogin").classList.toggle("active", isLogin);
  $("tabRegister").classList.toggle("active", !isLogin);
  clearMessages();
}

function showApp(loggedIn) {
  $("authView").classList.toggle("hidden", loggedIn);
  $("appView").classList.toggle("hidden", !loggedIn);
}

function switchPage(pageId) {
  document.querySelectorAll(".page").forEach((page) => {
    page.classList.toggle("active", page.id === pageId);
  });

  document.querySelectorAll(".nav-btn").forEach((btn) => {
    btn.classList.toggle("active", btn.dataset.page === pageId);
  });

  const titleMap = {
    dashboardPage: "Dashboard",
    incomePage: "Income",
    expensesPage: "Expenses",
    cardsPage: "Credit Cards",
    insightsPage: "Insights"
  };

  $("pageTitle").textContent = titleMap[pageId] || "Dashboard";
  showAppMessage("");
}

function togglePassword(inputId, checkboxId) {
  $(inputId).type = $(checkboxId).checked ? "text" : "password";
}

function toggleCardSelect() {
  const isCredit = $("expenseMethod").value === "credit";
  $("cardSelectWrap").classList.toggle("hidden", !isCredit);
}

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

function getCardStats(card) {
  const appCreditSpend = state.expenses
    .filter((item) => item.method === "credit" && item.cardId === card.id)
    .reduce((sum, item) => sum + Number(item.amount || 0), 0);

  const limit = Number(card.limit || 0);
  const startingUsed = Number(card.initialUsed || 0);
  const duePercent = Number(card.duePercent || 0);

  const used = startingUsed + appCreditSpend;
  const available = limit - used;
  const utilization = limit > 0 ? (used / limit) * 100 : 0;
  const dueNow = used * (duePercent / 100);

  return {
    limit,
    startingUsed,
    appCreditSpend,
    used,
    available,
    utilization,
    dueNow
  };
}

function getSummary() {
  const totalIncome = state.income.reduce((sum, item) => sum + Number(item.amount || 0), 0);
  const totalExpenses = state.expenses.reduce((sum, item) => sum + Number(item.amount || 0), 0);
  const balance = totalIncome - totalExpenses;
  const cashTotal = state.expenses
    .filter((item) => item.method === "cash")
    .reduce((sum, item) => sum + Number(item.amount || 0), 0);
  const creditTotal = state.expenses
    .filter((item) => item.method === "credit")
    .reduce((sum, item) => sum + Number(item.amount || 0), 0);

  const categoryMap = {};
  state.expenses.forEach((item) => {
    categoryMap[item.category] = (categoryMap[item.category] || 0) + Number(item.amount || 0);
  });

  const topCategoryEntry = Object.entries(categoryMap).sort((a, b) => b[1] - a[1])[0] || null;

  const cardStats = state.cards.map((card) => ({
    ...card,
    stats: getCardStats(card)
  }));

  const avgUtilization = cardStats.length
    ? cardStats.reduce((sum, item) => sum + item.stats.utilization, 0) / cardStats.length
    : 0;

  const savingsRate = totalIncome > 0 ? (balance / totalIncome) * 100 : 0;
  const expenseRatio = totalIncome > 0 ? (totalExpenses / totalIncome) * 100 : 0;

  return {
    totalIncome,
    totalExpenses,
    balance,
    cashTotal,
    creditTotal,
    categoryMap,
    topCategoryEntry,
    cardStats,
    avgUtilization,
    savingsRate,
    expenseRatio
  };
}

function buildHealthScore(summary) {
  let score = 50;

  if (summary.savingsRate >= 25) score += 25;
  else if (summary.savingsRate >= 15) score += 18;
  else if (summary.savingsRate >= 5) score += 10;
  else if (summary.savingsRate >= 0) score += 2;
  else score -= 20;

  if (summary.expenseRatio <= 60) score += 15;
  else if (summary.expenseRatio <= 80) score += 10;
  else if (summary.expenseRatio <= 100) score += 2;
  else score -= 15;

  if (summary.avgUtilization <= 20) score += 10;
  else if (summary.avgUtilization <= 40) score += 6;
  else if (summary.avgUtilization <= 70) score += 2;
  else score -= 10;

  if (summary.balance > 0) score += 5;
  if (summary.totalIncome === 0 && summary.totalExpenses === 0) score = 0;

  return clamp(Math.round(score), 0, 100);
}

async function registerUser(event) {
  event.preventDefault();

  const username = $("registerUsername").value.trim();
  const email = $("registerEmail").value.trim();
  const password = $("registerPassword").value;

  if (!username || !email || !password) {
    showAuthMessage("Please fill all create account fields.");
    return;
  }

  try {
    clearMessages();

    const cred = await createUserWithEmailAndPassword(auth, email, password);

    await setDoc(
      doc(db, "users", cred.user.uid),
      {
        username,
        email,
        createdAt: new Date().toISOString()
      },
      { merge: true }
    );

    $("registerForm").reset();
    showAuthMessage("Account created successfully.", false);
  } catch (error) {
    showAuthMessage(error.message || "Registration failed.");
  }
}

async function loginUser(event) {
  event.preventDefault();

  const email = $("loginEmail").value.trim();
  const password = $("loginPassword").value;
  const rememberMe = $("rememberMe").checked;

  if (!email || !password) {
    showAuthMessage("Please enter email and password.");
    return;
  }

  try {
    clearMessages();

    await setPersistence(
      auth,
      rememberMe ? browserLocalPersistence : browserSessionPersistence
    );

    await signInWithEmailAndPassword(auth, email, password);
    $("loginForm").reset();
    $("rememberMe").checked = rememberMe;
  } catch (error) {
    showAuthMessage(error.message || "Login failed.");
  }
}

async function logoutUser() {
  await signOut(auth);
}

async function addIncome(event) {
  event.preventDefault();

  if (!currentUser) return;

  const month = $("incomeMonth").value;
  const amount = Number($("incomeAmount").value);
  const source = $("incomeSource").value.trim();

  if (!month || !amount) {
    showAppMessage("Please enter month and amount.", true);
    return;
  }

  try {
    await addDoc(collection(db, "users", currentUser.uid, "income"), {
      month,
      amount,
      source,
      createdAt: serverTimestamp()
    });

    $("incomeForm").reset();
    setTodayDefaults();
    await loadIncome();
    renderAll();
    showAppMessage("Income saved successfully.");
  } catch (error) {
    console.error("Income save failed:", error);
    showAppMessage(`Income save failed: ${error.message}`, true);
  }
}

async function addExpense(event) {
  event.preventDefault();

  if (!currentUser) return;

  const date = $("expenseDate").value;
  const amount = Number($("expenseAmount").value);
  const category = $("expenseCategory").value;
  const method = $("expenseMethod").value;
  const cardId = $("expenseCard").value;
  const note = $("expenseNote").value.trim();

  if (!date || !amount || !category || !method) {
    showAppMessage("Please complete all required expense fields.", true);
    return;
  }

  if (method === "credit" && !cardId) {
    showAppMessage("Please choose a credit card.", true);
    return;
  }

  try {
    await addDoc(collection(db, "users", currentUser.uid, "expenses"), {
      date,
      amount,
      category,
      method,
      cardId: method === "credit" ? cardId : "",
      note,
      createdAt: serverTimestamp()
    });

    $("expenseForm").reset();
    setTodayDefaults();
    $("expenseMethod").value = "cash";
    toggleCardSelect();

    await loadExpenses();
    renderAll();
    showAppMessage("Expense saved successfully.");
  } catch (error) {
    console.error("Expense save failed:", error);
    showAppMessage(`Expense save failed: ${error.message}`, true);
  }
}

async function addCard(event) {
  event.preventDefault();

  if (!currentUser) return;

  const name = $("cardName").value.trim();
  const limit = Number($("cardLimit").value);
  const initialUsed = Number($("cardInitialUsed").value);
  const duePercent = Number($("cardDuePercent").value);
  const dueDay = Number($("cardDueDay").value);

  if (!name || !limit || Number.isNaN(initialUsed) || !duePercent || !dueDay) {
    showAppMessage("Please complete all card fields.", true);
    return;
  }

  try {
    await addDoc(collection(db, "users", currentUser.uid, "cards"), {
      name,
      limit,
      initialUsed,
      duePercent,
      dueDay,
      createdAt: serverTimestamp()
    });

    $("cardForm").reset();
    await loadCards();
    renderAll();
    showAppMessage("Credit card saved successfully.");
  } catch (error) {
    console.error("Card save failed:", error);
    showAppMessage(`Card save failed: ${error.message}`, true);
  }
}

async function deleteIncome(incomeId) {
  if (!currentUser || !incomeId) return;

  const confirmed = window.confirm("Delete this income entry?");
  if (!confirmed) return;

  try {
    await deleteDoc(doc(db, "users", currentUser.uid, "income", incomeId));
    await loadIncome();
    renderAll();
    showAppMessage("Income entry deleted.");
  } catch (error) {
    console.error("Income delete failed:", error);
    showAppMessage(`Income delete failed: ${error.message}`, true);
  }
}

async function deleteExpense(expenseId) {
  if (!currentUser || !expenseId) return;

  const confirmed = window.confirm("Delete this expense entry?");
  if (!confirmed) return;

  try {
    await deleteDoc(doc(db, "users", currentUser.uid, "expenses", expenseId));
    await loadExpenses();
    renderAll();
    showAppMessage("Expense entry deleted.");
  } catch (error) {
    console.error("Expense delete failed:", error);
    showAppMessage(`Expense delete failed: ${error.message}`, true);
  }
}

async function loadProfile() {
  if (!currentUser) return;
  const snap = await getDoc(doc(db, "users", currentUser.uid));
  state.profile = snap.exists() ? snap.data() : null;
}

async function loadIncome() {
  if (!currentUser) return;
  const snap = await getDocs(collection(db, "users", currentUser.uid, "income"));
  state.income = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
}

async function loadExpenses() {
  if (!currentUser) return;
  const snap = await getDocs(collection(db, "users", currentUser.uid, "expenses"));
  state.expenses = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
}

async function loadCards() {
  if (!currentUser) return;
  const snap = await getDocs(collection(db, "users", currentUser.uid, "cards"));
  state.cards = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
}

async function loadAllData() {
  await Promise.all([loadProfile(), loadIncome(), loadExpenses(), loadCards()]);
}

function getCardNameById(cardId) {
  const card = state.cards.find((item) => item.id === cardId);
  return card ? card.name : "Unknown Card";
}

function getLastSixMonths() {
  const result = [];
  const today = new Date();

  for (let i = 5; i >= 0; i -= 1) {
    const d = new Date(today.getFullYear(), today.getMonth() - i, 1);
    const month = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
    result.push(month);
  }

  return result;
}

function renderStats(summary) {
  $("totalIncome").textContent = formatMoney(summary.totalIncome);
  $("totalExpenses").textContent = formatMoney(summary.totalExpenses);
  $("totalBalance").textContent = formatMoney(summary.balance);
  $("cashTotal").textContent = formatMoney(summary.cashTotal);
  $("creditTotal").textContent = formatMoney(summary.creditTotal);
}

function renderHealth(summary) {
  const score = buildHealthScore(summary);
  const topCategory = summary.topCategoryEntry ? summary.topCategoryEntry[0] : "-";

  $("healthScore").textContent = score;
  $("healthRing").style.background = `conic-gradient(var(--green) ${score * 3.6}deg, rgba(255,255,255,0.08) 0deg)`;
  $("healthSavingsRate").textContent = formatPercent(summary.savingsRate);
  $("healthExpenseRatio").textContent = formatPercent(summary.expenseRatio);
  $("healthCardUtilization").textContent = formatPercent(summary.avgUtilization);
  $("healthTopCategory").textContent = topCategory;

  let status = "Start adding income and expenses to generate better insights.";
  if (score >= 80) status = "Excellent control. Your money habits look strong.";
  else if (score >= 60) status = "Healthy overall. A few small improvements can boost savings.";
  else if (score >= 40) status = "Moderate pressure. Focus on your biggest expense category.";
  else if (score > 0) status = "Warning zone. Cut discretionary spending and watch card usage.";

  $("healthStatus").textContent = status;
}

function renderPaymentMix(summary) {
  const total = summary.cashTotal + summary.creditTotal;
  const cashAngle = total > 0 ? (summary.cashTotal / total) * 360 : 180;

  $("paymentDonut").style.background = total > 0
    ? `conic-gradient(var(--green) ${cashAngle}deg, var(--red) 0deg 360deg)`
    : `conic-gradient(rgba(255,255,255,0.08) 360deg, rgba(255,255,255,0.08) 360deg)`;

  $("paymentMixTotal").textContent = formatMoney(total);

  const cashShare = total > 0 ? (summary.cashTotal / total) * 100 : 0;
  const creditShare = total > 0 ? (summary.creditTotal / total) * 100 : 0;

  $("paymentLegend").innerHTML = `
    <div class="legend-item">
      <div class="legend-left">
        <span class="legend-swatch" style="background: var(--green);"></span>
        <span>Cash</span>
      </div>
      <strong>${formatMoney(summary.cashTotal)} • ${formatPercent(cashShare)}</strong>
    </div>
    <div class="legend-item">
      <div class="legend-left">
        <span class="legend-swatch" style="background: var(--red);"></span>
        <span>Credit Card</span>
      </div>
      <strong>${formatMoney(summary.creditTotal)} • ${formatPercent(creditShare)}</strong>
    </div>
  `;
}

function renderCategoryBars(summary) {
  const categories = Object.entries(summary.categoryMap).sort((a, b) => b[1] - a[1]);
  const maxValue = categories.length ? categories[0][1] : 0;

  $("categoryBars").innerHTML = !categories.length
    ? `<div class="empty-state">No expenses yet.</div>`
    : categories.map(([category, amount]) => {
        const pct = summary.totalExpenses > 0 ? (amount / summary.totalExpenses) * 100 : 0;
        const width = maxValue > 0 ? Math.max((amount / maxValue) * 100, 8) : 0;

        return `
          <div class="bar-row">
            <div class="bar-head">
              <span>${escapeHtml(category)} • ${formatPercent(pct)}</span>
              <span>${formatMoney(amount)}</span>
            </div>
            <div class="bar-track">
              <div class="bar-fill" style="width:${width}%"></div>
            </div>
          </div>
        `;
      }).join("");
}

function renderMonthlyTrend() {
  const months = getLastSixMonths();
  const monthMap = {};

  months.forEach((month) => {
    monthMap[month] = { income: 0, expense: 0 };
  });

  state.income.forEach((item) => {
    if (monthMap[item.month]) {
      monthMap[item.month].income += Number(item.amount || 0);
    }
  });

  state.expenses.forEach((item) => {
    const month = String(item.date || "").slice(0, 7);
    if (monthMap[month]) {
      monthMap[month].expense += Number(item.amount || 0);
    }
  });

  const maxValue = Math.max(
    1,
    ...months.map((month) => Math.max(monthMap[month].income, monthMap[month].expense))
  );

  $("monthlyTrend").innerHTML = months.map((month) => {
    const income = monthMap[month].income;
    const expense = monthMap[month].expense;
    const incomeHeight = Math.max((income / maxValue) * 100, income > 0 ? 6 : 0);
    const expenseHeight = Math.max((expense / maxValue) * 100, expense > 0 ? 6 : 0);

    return `
      <div class="trend-col">
        <div class="trend-bars">
          <div class="trend-bar income" style="height:${incomeHeight}%"></div>
          <div class="trend-bar expense" style="height:${expenseHeight}%"></div>
        </div>
        <div class="trend-values">
          <span>I ${formatMoney(income)}</span>
          <span>E ${formatMoney(expense)}</span>
        </div>
        <div class="trend-label">${monthLabel(month).split(" ")[0]}</div>
      </div>
    `;
  }).join("");
}

function renderRecentExpenses() {
  const recent = [...state.expenses]
    .sort((a, b) => String(b.date || "").localeCompare(String(a.date || "")))
    .slice(0, 6);

  $("recentExpenses").innerHTML = !recent.length
    ? `<div class="empty-state">No recent expenses yet.</div>`
    : recent.map((item) => {
        const cardText = item.method === "credit" && item.cardId
          ? ` • ${escapeHtml(getCardNameById(item.cardId))}`
          : "";

        return `
          <div class="list-item">
            <div>
              <div class="item-title">${escapeHtml(item.category)}</div>
              <div class="item-sub">${escapeHtml(item.date)} • ${escapeHtml(item.method)}${cardText}${item.note ? ` • ${escapeHtml(item.note)}` : ""}</div>
            </div>
            <div class="item-amount">${formatMoney(item.amount)}</div>
          </div>
        `;
      }).join("");
}

function renderCardOverview(summary) {
  $("cardOverview").innerHTML = !summary.cardStats.length
    ? `<div class="empty-state">No credit cards yet.</div>`
    : summary.cardStats.slice(0, 4).map((card) => {
        const util = clamp(card.stats.utilization, 0, 999);
        const badgeClass = util >= 80 ? "danger" : util >= 50 ? "warn" : "good";
        const badgeLabel = util >= 80 ? "High usage" : util >= 50 ? "Watch" : "Healthy";

        return `
          <div class="card-mini">
            <div class="card-mini-top">
              <strong>${escapeHtml(card.name)}</strong>
              <span class="badge ${badgeClass}">${badgeLabel}</span>
            </div>
            <div class="card-mini-grid">
              <div class="card-metric">
                <span>Used</span>
                <strong>${formatMoney(card.stats.used)}</strong>
              </div>
              <div class="card-metric">
                <span>Available</span>
                <strong>${formatMoney(card.stats.available)}</strong>
              </div>
              <div class="card-metric">
                <span>Due Now</span>
                <strong>${formatMoney(card.stats.dueNow)}</strong>
              </div>
            </div>
          </div>
        `;
      }).join("");
}

function renderIncomeList() {
  const items = [...state.income].sort((a, b) => String(b.month || "").localeCompare(String(a.month || "")));

  $("incomeList").innerHTML = !items.length
    ? `<div class="empty-state">No income entries yet.</div>`
    : items.map((item) => `
        <div class="list-item">
          <div>
            <div class="item-title">${escapeHtml(item.source || "Income")}</div>
            <div class="item-sub">${escapeHtml(monthLabel(item.month))}</div>
          </div>
          <div class="entry-actions">
            <div class="item-amount">${formatMoney(item.amount)}</div>
            <button class="delete-btn" type="button" data-delete-income="${item.id}">Delete</button>
          </div>
        </div>
      `).join("");
}

function renderExpenseList() {
  const items = [...state.expenses].sort((a, b) => String(b.date || "").localeCompare(String(a.date || "")));

  $("expenseList").innerHTML = !items.length
    ? `<div class="empty-state">No expense entries yet.</div>`
    : items.map((item) => {
        const cardText = item.method === "credit" && item.cardId
          ? ` • ${escapeHtml(getCardNameById(item.cardId))}`
          : "";

        return `
          <div class="list-item">
            <div>
              <div class="item-title">${escapeHtml(item.category)}</div>
              <div class="item-sub">${escapeHtml(item.date)} • ${escapeHtml(item.method)}${cardText}${item.note ? ` • ${escapeHtml(item.note)}` : ""}</div>
            </div>
            <div class="entry-actions">
              <div class="item-amount">${formatMoney(item.amount)}</div>
              <button class="delete-btn" type="button" data-delete-expense="${item.id}">Delete</button>
            </div>
          </div>
        `;
      }).join("");
}

function renderCardSelect() {
  $("expenseCard").innerHTML = !state.cards.length
    ? `<option value="">No cards available</option>`
    : `
      <option value="">Select card</option>
      ${state.cards.map((card) => `<option value="${card.id}">${escapeHtml(card.name)}</option>`).join("")}
    `;
}

function renderCardList() {
  $("cardList").innerHTML = !state.cards.length
    ? `<div class="empty-state">No credit cards yet.</div>`
    : state.cards.map((card) => {
        const stats = getCardStats(card);
        const util = clamp(stats.utilization, 0, 999);

        return `
          <div class="card-mini">
            <div class="card-mini-top">
              <strong>${escapeHtml(card.name)}</strong>
              <span class="badge ${util >= 80 ? "danger" : util >= 50 ? "warn" : "good"}">${formatPercent(util)} utilized</span>
            </div>

            <div class="card-mini-grid">
              <div class="card-metric">
                <span>Limit</span>
                <strong>${formatMoney(card.limit)}</strong>
              </div>
              <div class="card-metric">
                <span>Used</span>
                <strong>${formatMoney(stats.used)}</strong>
              </div>
              <div class="card-metric">
                <span>Available</span>
                <strong>${formatMoney(stats.available)}</strong>
              </div>
              <div class="card-metric">
                <span>Starting Used</span>
                <strong>${formatMoney(card.initialUsed)}</strong>
              </div>
              <div class="card-metric">
                <span>Due %</span>
                <strong>${formatPercent(card.duePercent)}</strong>
              </div>
              <div class="card-metric">
                <span>Due Day</span>
                <strong>${escapeHtml(card.dueDay)}</strong>
              </div>
            </div>

            <div class="metric-row" style="margin-top:12px;">
              <span>Estimated Due Now</span>
              <strong>${formatMoney(stats.dueNow)}</strong>
            </div>
          </div>
        `;
      }).join("");
}

function renderInsights(summary) {
  const tips = [];
  const actionPlan = [];
  const topCategory = summary.topCategoryEntry ? summary.topCategoryEntry[0] : null;
  const topCategoryShare = summary.topCategoryEntry && summary.totalExpenses > 0
    ? (summary.topCategoryEntry[1] / summary.totalExpenses) * 100
    : 0;

  if (!state.income.length && !state.expenses.length) {
    tips.push("Start by adding monthly income and daily expenses so the app can build real insights.");
    actionPlan.push("Add this month’s income first, then log 5–10 expenses to unlock useful patterns.");
  }

  if (summary.totalIncome > 0 && summary.totalExpenses > summary.totalIncome) {
    tips.push("Your cumulative expenses are higher than your cumulative income. This is the biggest current risk.");
    actionPlan.push("Reduce non-essential spending immediately and review your top category for quick savings.");
  }

  if (topCategory && topCategoryShare >= 30) {
    tips.push(`${topCategory} is your biggest spending category at about ${topCategoryShare.toFixed(0)}% of expenses.`);
    actionPlan.push(`Set a target cap for ${topCategory} next month and compare actual spend against it weekly.`);
  }

  if (summary.creditTotal > summary.cashTotal && summary.totalExpenses > 0) {
    tips.push("Credit-card spending is higher than cash spending. That can make day-to-day spending feel smaller than it is.");
    actionPlan.push("Shift recurring small purchases to cash or debit-style behavior to improve awareness.");
  }

  const highCards = summary.cardStats.filter((card) => card.stats.utilization >= 70);
  if (highCards.length) {
    tips.push(`You have ${highCards.length} card(s) above 70% utilization. This increases pressure on future cash flow.`);
    actionPlan.push("Prioritize paying down the highest-utilization card before adding more discretionary card spending.");
  }

  if (summary.savingsRate >= 20) {
    tips.push(`Great job. Your savings rate is around ${summary.savingsRate.toFixed(0)}%, which is strong.`);
    actionPlan.push("Keep this momentum by automating a fixed monthly savings amount if possible.");
  } else if (summary.totalIncome > 0 && summary.savingsRate >= 0) {
    tips.push(`Your savings rate is around ${summary.savingsRate.toFixed(0)}%. There is room to improve.`);
    actionPlan.push("Aim to raise your savings rate toward 20% by cutting repeated small expenses.");
  }

  if (!tips.length) {
    tips.push("Your finances look stable so far. Keep logging consistently to sharpen your insights.");
  }

  if (!actionPlan.length) {
    actionPlan.push("Continue tracking regularly and review your dashboard weekly.");
  }

  $("tipsList").innerHTML = tips.map((tip) => `<div class="tip-card">${escapeHtml(tip)}</div>`).join("");
  $("actionPlanList").innerHTML = actionPlan.map((tip) => `<div class="tip-card">${escapeHtml(tip)}</div>`).join("");
}

function renderAll() {
  const summary = getSummary();
  const username = state.profile?.username || currentUser?.email?.split("@")[0] || "User";

  $("userDisplay").textContent = username;
  renderStats(summary);
  renderHealth(summary);
  renderPaymentMix(summary);
  renderCategoryBars(summary);
  renderMonthlyTrend();
  renderRecentExpenses();
  renderCardOverview(summary);
  renderIncomeList();
  renderExpenseList();
  renderCardSelect();
  renderCardList();
  renderInsights(summary);
}

function bindEvents() {
  $("tabLogin").addEventListener("click", () => setAuthMode("login"));
  $("tabRegister").addEventListener("click", () => setAuthMode("register"));

  $("loginForm").addEventListener("submit", loginUser);
  $("registerForm").addEventListener("submit", registerUser);
  $("logoutBtn").addEventListener("click", logoutUser);

  $("incomeForm").addEventListener("submit", addIncome);
  $("expenseForm").addEventListener("submit", addExpense);
  $("cardForm").addEventListener("submit", addCard);

  $("expenseMethod").addEventListener("change", toggleCardSelect);

  $("showLoginPassword").addEventListener("change", () => {
    togglePassword("loginPassword", "showLoginPassword");
  });

  $("showRegisterPassword").addEventListener("change", () => {
    togglePassword("registerPassword", "showRegisterPassword");
  });

  $("incomeList").addEventListener("click", (event) => {
    const btn = event.target.closest("[data-delete-income]");
    if (btn) {
      deleteIncome(btn.dataset.deleteIncome);
    }
  });

  $("expenseList").addEventListener("click", (event) => {
    const btn = event.target.closest("[data-delete-expense]");
    if (btn) {
      deleteExpense(btn.dataset.deleteExpense);
    }
  });

  document.querySelectorAll(".nav-btn").forEach((btn) => {
    btn.addEventListener("click", () => switchPage(btn.dataset.page));
  });
}

bindEvents();
setAuthMode("login");
setTodayDefaults();
toggleCardSelect();

onAuthStateChanged(auth, async (user) => {
  if (user) {
    currentUser = user;
    showApp(true);
    await loadAllData();
    renderAll();
    switchPage("dashboardPage");
  } else {
    currentUser = null;
    resetState();
    showApp(false);
    switchPage("dashboardPage");
  }
});