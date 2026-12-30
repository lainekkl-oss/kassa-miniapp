// ==========================================
// КОНФИГУРАЦИЯ MINI APP
// ==========================================
const DEFAULT_API_URL = "https://script.google.com/macros/s/AKfycbyGMUFHmjDiczVbLtW-oWZbixfRh3qE-bdSaUrVMyVlnMhBmEOs5ajJk8WecjSGFaCKZA/exec";

const tg = window.Telegram && window.Telegram.WebApp ? window.Telegram.WebApp : null;
if (tg) {
  tg.ready();
  tg.expand();
}

const state = {
  apiUrl: new URLSearchParams(window.location.search).get("api") || localStorage.getItem("kassa_api_url") || DEFAULT_API_URL,
  point: localStorage.getItem("kassa_point") || "М",
  activeTab: "worker",
  user: null,
  isOwner: false,
  isDirector: false,
  currentOp: null,
  opContext: {},
  submitting: false,
  selectedFile: null
};

const els = {
  userSubtitle: document.getElementById("user-subtitle"),
  settingsBtn: document.getElementById("settings-btn"),
  pointBtns: document.querySelectorAll(".point-btn"),
  tabBtns: document.querySelectorAll(".tab-btn"),
  tabAdminBtn: document.getElementById("tab-admin-btn"),
  tabOwnerBtn: document.getElementById("tab-owner-btn"),
  panels: {
    worker: document.getElementById("tab-worker"),
    live: document.getElementById("tab-live"),
    admin: document.getElementById("tab-admin"),
    owner: document.getElementById("tab-owner")
  },
  formView: document.getElementById("form-view"),
  formTitle: document.getElementById("form-title"),
  opForm: document.getElementById("op-form"),
  backBtn: document.getElementById("back-btn"),
  cardCashOut: document.getElementById("card-cash-out"),
  refreshLiveBtn: document.getElementById("refresh-live-btn"),
  liveMotivationBox: document.getElementById("live-motivation-box"),
  liveTipsBox: document.getElementById("live-tips-box"),
  invoicesBox: document.getElementById("invoices-box"),
  statsPeriod: document.getElementById("stats-period"),
  ownerStatsBox: document.getElementById("owner-stats-box"),
  ownerRepairsBox: document.getElementById("owner-repairs-box"),
  toast: document.getElementById("toast")
};

// ==========================================
// ИНИЦИАЛИЗАЦИЯ И НАВИГАЦИЯ
// ==========================================
function init() {
  renderPoint();

  els.pointBtns.forEach(btn => {
    btn.addEventListener("click", () => {
      state.point = btn.dataset.point;
      localStorage.setItem("kassa_point", state.point);
      renderPoint();
      haptic("light");
    });
  });

  els.tabBtns.forEach(btn => {
    btn.addEventListener("click", () => switchTab(btn.dataset.tab));
  });

  document.querySelectorAll(".card[data-op]").forEach(card => {
    card.addEventListener("click", () => openOperation(card.dataset.op));
  });

  els.backBtn.addEventListener("click", closeOperation);
  els.settingsBtn.addEventListener("click", promptApiUrl);
  els.refreshLiveBtn.addEventListener("click", () => {
    haptic("light");
    loadLiveReports();
  });
  els.statsPeriod.addEventListener("change", () => loadOwnerStats());

  if (tg && tg.BackButton) {
    tg.BackButton.onClick(() => {
      if (state.currentOp) closeOperation();
    });
  }

  loadProfile();
}

function renderPoint() {
  els.pointBtns.forEach(btn => {
    btn.classList.toggle("active", btn.dataset.point === state.point);
  });
}

function switchTab(tab) {
  state.activeTab = tab;
  if (state.currentOp) closeOperation();

  els.tabBtns.forEach(btn => btn.classList.toggle("active", btn.dataset.tab === tab));
  Object.keys(els.panels).forEach(k => {
    els.panels[k].classList.toggle("hidden", k !== tab);
  });
  haptic("light");

  if (tab === "live") loadLiveReports();
  else if (tab === "admin") loadAdminInvoices();
  else if (tab === "owner") {
    loadOwnerStats();
    loadOwnerRepairs();
  }
}

function promptApiUrl() {
  const url = window.prompt("Вставьте URL веб-приложения Google Apps Script (/exec):", state.apiUrl || "");
  if (url !== null) {
    state.apiUrl = url.trim();
    localStorage.setItem("kassa_api_url", state.apiUrl);
    loadProfile();
  }
}

async function loadProfile() {
  if (tg && tg.initDataUnsafe && tg.initDataUnsafe.user) {
    const u = tg.initDataUnsafe.user;
    els.userSubtitle.textContent = `${u.first_name || "Сотрудник"} • Точка ${state.point}`;
  } else {
    els.userSubtitle.textContent = "Режим предпросмотра (вне Telegram)";
  }

  if (!state.apiUrl) {
    els.userSubtitle.textContent = "⚠️ Нажмите ⚙️ и укажите URL скрипта";
    return;
  }

  try {
    const res = await callApi("get_profile", {});
    if (res.ok && res.user) {
      state.user = res.user;
      state.isOwner = Boolean(res.user.isOwner);
      state.isDirector = Boolean(res.user.isDirector);
      const roleLabel = state.isOwner ? "Владелец" : (state.isDirector ? "Директор" : "Сотрудник");
      els.userSubtitle.textContent = `${res.user.first_name} • ${roleLabel}`;

      els.cardCashOut.classList.toggle("hidden", !state.isOwner && !state.isDirector);
      els.tabAdminBtn.classList.toggle("hidden", !state.isOwner && !state.isDirector);
      els.tabOwnerBtn.classList.toggle("hidden", !state.isOwner);
    }
  } catch (e) {
    showToast("Не удалось связаться с сервером: " + e.message, "error");
  }
}

// ==========================================
// LIVE ОТЧЁТЫ (МОТИВАЦИЯ И ЧАЕВЫЕ)
// ==========================================
async function loadLiveReports() {
  els.liveMotivationBox.innerHTML = "⏳ Загрузка мотивации...";
  els.liveTipsBox.innerHTML = "⏳ Загрузка чаевых...";

  try {
    const [mot, tips] = await Promise.all([
      callApi("get_motivation", {}),
      callApi("get_tips", {})
    ]);

    if (mot.ok) {
      els.liveMotivationBox.innerHTML = `
        <div class="info-card-header" style="margin-bottom: 8px;">
          <span>🎯 Мотивация (Live)</span>
          <span style="font-size: 12px; color: var(--hint);">День ${mot.daysPassed} из ${mot.daysInMonth}</span>
        </div>
        <div style="font-size: 12px; color: var(--hint); margin-bottom: 10px;">Период: ${mot.periodStart} — ${mot.periodEnd}</div>
        ${renderMotivationPoint("М", mot.pointM)}
        <div style="height: 10px;"></div>
        ${renderMotivationPoint("Д", mot.pointD)}
      `;
    } else {
      els.liveMotivationBox.textContent = "❌ " + (mot.error || "Ошибка загрузки мотивации");
    }

    if (tips.ok) {
      const listHtml = tips.list.length > 0
        ? tips.list.map((item, i) => {
            const medal = i === 0 ? "🥇 " : i === 1 ? "🥈 " : i === 2 ? "🥉 " : `${i + 1}. `;
            return `<div class="stat-row"><span>${medal}${escapeHtml(item.name)}</span><b>${fmtMoney(item.amount)}</b></div>`;
          }).join("")
        : `<div style="color: var(--hint);">На этой неделе чаевых пока нет.</div>`;

      els.liveTipsBox.innerHTML = `
        <div class="info-card-header" style="margin-bottom: 6px;">
          <span>💰 Чаевые (текущая неделя)</span>
          <b>${fmtMoney(tips.total)}</b>
        </div>
        <div style="font-size: 12px; color: var(--hint); margin-bottom: 8px;">${tips.weekStart} — ${tips.weekEnd} (прошлая: ${fmtMoney(tips.prevTotal)})</div>
        ${listHtml}
      `;
    } else {
      els.liveTipsBox.textContent = "❌ " + (tips.error || "Ошибка загрузки чаевых");
    }
  } catch (e) {
    els.liveMotivationBox.textContent = "❌ Ошибка сети: " + e.message;
    els.liveTipsBox.textContent = "";
  }
}

function renderMotivationPoint(point, info) {
  const target = info.nextThreshold || info.currentThreshold;
  const pct = target > 0 ? Math.min(100, Math.round((info.turnover / target) * 100)) : 100;
  const nextText = info.nextThreshold
    ? `До ×${info.nextCoef} осталось: <b>${fmtMoney(info.remaining)}</b> (порог ${fmtMoney(info.nextThreshold)})`
    : `🏆 Максимальный коэффициент ×${info.currentCoef} достигнут!`;

  return `
    <div>
      <div class="stat-row">
        <span>📍 <b>Точка ${point}</b> (коэф. ×${info.currentCoef})</span>
        <b>${fmtMoney(info.turnover)}</b>
      </div>
      <div class="progress-wrap"><div class="progress-bar" style="width:${pct}%"></div></div>
      <div style="font-size: 12px; color: var(--hint);">${nextText}</div>
    </div>
  `;
}

// ==========================================
// УПРАВЛЕНИЕ (СЧЕТА)
// ==========================================
async function loadAdminInvoices() {
  els.invoicesBox.innerHTML = "⏳ Загрузка счетов...";
  try {
    const res = await callApi("get_invoices", {});
    if (!res.ok) {
      els.invoicesBox.textContent = "❌ " + (res.error || "Ошибка");
      return;
    }

    const unpaidHtml = res.unpaid.length > 0
      ? res.unpaid.map(inv => `
          <div class="list-item">
            <div>
              <div><b>${inv.id}</b> • ${escapeHtml(inv.supplier)}</div>
              <div style="font-size: 12px; color: var(--hint);">Точка ${inv.point} • ${fmtMoney(inv.sum)} • до ${inv.payDate}</div>
            </div>
            <button class="pill-btn" data-pay-id="${inv.id}" data-pay-sup="${escapeHtml(inv.supplier)}" data-pay-sum="${inv.sum}">Оплатить</button>
          </div>
        `).join("")
      : `<div style="color: var(--hint);">✅ Все счета оплачены!</div>`;

    els.invoicesBox.innerHTML = `
      <div class="info-card-header" style="margin-bottom: 8px;">
        <span>💳 Неоплаченные счета (${res.unpaid.length})</span>
      </div>
      ${unpaidHtml}
    `;

    els.invoicesBox.querySelectorAll("[data-pay-id]").forEach(btn => {
      btn.addEventListener("click", () => {
        openOperation("invoice_pay", {
          invoiceId: btn.dataset.payId,
          supplier: btn.dataset.paySup,
          sum: btn.dataset.paySum
        });
      });
    });
  } catch (e) {
    els.invoicesBox.textContent = "❌ Ошибка сети: " + e.message;
  }
}

// ==========================================
// ВЛАДЕЛЕЦ (СТАТИСТИКА И ПОЛОМКИ)
// ==========================================
async function loadOwnerStats() {
  els.ownerStatsBox.innerHTML = "⏳ Загрузка статистики...";
  try {
    const res = await callApi("get_stats", { period: els.statsPeriod.value });
    if (!res.ok) {
      els.ownerStatsBox.textContent = "❌ " + (res.error || "Ошибка");
      return;
    }
    const songsRow = res.songs.total > 0
      ? `<div class="stat-row"><span>🎵 Песни (30% / 70%)</span><b>${fmtMoney(res.songs.total)}</b></div>`
      : "";

    els.ownerStatsBox.innerHTML = `
      <div style="font-size: 12px; color: var(--hint); margin-bottom: 8px;">${res.start} — ${res.end}</div>
      <div class="stat-row"><span>📍 Точка М (оборот / расход)</span><span>${fmtMoney(res.pointM.oborot)} / ${fmtMoney(res.pointM.rashod)}</span></div>
      <div class="stat-row"><span>📍 Точка Д (оборот / расход)</span><span>${fmtMoney(res.pointD.oborot)} / ${fmtMoney(res.pointD.rashod)}</span></div>
      ${songsRow}
      <div class="stat-row"><span>💎 <b>Чистая прибыль сети</b></span><b>${fmtMoney(res.total.profit)}</b></div>
    `;
  } catch (e) {
    els.ownerStatsBox.textContent = "❌ Ошибка сети: " + e.message;
  }
}

async function loadOwnerRepairs() {
  els.ownerRepairsBox.innerHTML = "⏳ Загрузка заявок на ремонт...";
  try {
    const res = await callApi("get_repairs", {});
    if (!res.ok) {
      els.ownerRepairsBox.textContent = "❌ " + (res.error || "Ошибка");
      return;
    }
    const items = res.repairs.length > 0
      ? res.repairs.map(r => `
          <div class="list-item">
            <div>
              <div><b>Точка ${r.point}</b> • ${escapeHtml(r.desc)}</div>
              <div style="font-size: 12px; color: var(--hint);">${r.date} • ${escapeHtml(r.user)} • ${escapeHtml(r.media)}</div>
            </div>
            <button class="pill-btn success" data-solve-row="${r.rowId}">Решено</button>
          </div>
        `).join("")
      : `<div style="color: var(--hint);">✅ Активных поломок нет.</div>`;

    els.ownerRepairsBox.innerHTML = `
      <div class="info-card-header" style="margin-bottom: 8px;">
        <span>🛠 Активные поломки (${res.repairs.length})</span>
      </div>
      ${items}
    `;

    els.ownerRepairsBox.querySelectorAll("[data-solve-row]").forEach(btn => {
      btn.addEventListener("click", async () => {
        btn.disabled = true;
        btn.textContent = "⏳";
        const r = await callApi("solve_repair", { rowId: btn.dataset.solveRow });
        if (r.ok) {
          haptic("success");
          showToast(r.message, "success");
          loadOwnerRepairs();
        } else {
          btn.disabled = false;
          btn.textContent = "Решено";
          showToast(r.error || "Ошибка", "error");
        }
      });
    });
  } catch (e) {
    els.ownerRepairsBox.textContent = "❌ Ошибка сети: " + e.message;
  }
}

// ==========================================
// ОТКРЫТИЕ ФОРМ ОПЕРАЦИЙ
// ==========================================
const OP_TITLES = {
  kassa_morning: "☀️ Касса Утро",
  smena_morning: "📈 Смена Утро (оборот)",
  kassa_evening: "🌙 Касса Вечер",
  rashod: "💸 Расход из кассы",
  cash_in: "💵 Внести в кассу",
  cash_out: "🏦 Инкассация",
  remont: "🛠 Заявка на ремонт",
  rent: "🏠 Аренда",
  tips: "💰 Чаевые",
  rashod_budget: "👛 Расход из Бюджета",
  invoice_create: "📄 Создать счёт",
  invoice_pay: "💳 Оплата счёта",
  songs_add: "🎵 Учёт песен"
};

function openOperation(op, context) {
  state.currentOp = op;
  state.opContext = context || {};
  state.selectedFile = null;
  els.formTitle.textContent = `${OP_TITLES[op]} • Точка ${state.point}`;
  Object.values(els.panels).forEach(p => p.classList.add("hidden"));
  els.formView.classList.remove("hidden");
  if (tg && tg.BackButton) tg.BackButton.show();
  haptic("light");
  renderForm(op);
}

function closeOperation() {
  state.currentOp = null;
  state.opContext = {};
  state.selectedFile = null;
  els.formView.classList.add("hidden");
  els.panels[state.activeTab].classList.remove("hidden");
  if (tg && tg.BackButton) tg.BackButton.hide();
}

function renderForm(op) {
  let html = "";
  const todayIso = new Date().toISOString().slice(0, 10);

  if (op === "kassa_morning" || op === "smena_morning") {
    const label = op === "kassa_morning" ? "Сумма утренней кассы (₽)" : "Оборот утренней смены (₽)";
    html = `
      <div class="field">
        <label>${label}</label>
        <input type="number" inputmode="decimal" name="sum" placeholder="Например: 15000" required />
      </div>
    `;
  } else if (op === "kassa_evening") {
    html = `
      <div class="field">
        <label>Касса на конец смены (₽)</label>
        <input type="number" inputmode="decimal" name="kassaEve" placeholder="Фактический остаток" required />
      </div>
      <div class="field">
        <label>Оборот наличными (₽)</label>
        <input type="number" inputmode="decimal" name="nal" placeholder="0" required />
      </div>
      <div class="field">
        <label>Оборот по безналу (₽)</label>
        <input type="number" inputmode="decimal" name="card" placeholder="0" required />
      </div>
      ${fileInputHtml("Фотография вечернего отчёта *", "image/*", true)}
    `;
  } else if (op === "rashod" || op === "rashod_budget") {
    const dateField = op === "rashod_budget"
      ? `<div class="field"><label>Дата расхода</label><input type="date" name="date" value="${todayIso}" required /></div>`
      : "";
    html = `
      <div class="field">
        <label>Сумма расхода (₽)</label>
        <input type="number" inputmode="decimal" name="sum" placeholder="Например: 1200" required />
      </div>
      ${dateField}
      <div class="field">
        <label>Описание (на что потрачено)</label>
        <textarea name="desc" rows="2" placeholder="Например: Вода, салфетки" required></textarea>
      </div>
      ${fileInputHtml("Фото или файл чека (необязательно)", "image/*,application/pdf", false)}
    `;
  } else if (op === "cash_in" || op === "cash_out") {
    html = `
      <div class="field">
        <label>Сумма (₽)</label>
        <input type="number" inputmode="decimal" name="sum" placeholder="Например: 5000" required />
      </div>
      <div class="field">
        <label>Комментарий (необязательно)</label>
        <input type="text" name="comment" placeholder="Без комментария" />
      </div>
    `;
  } else if (op === "remont") {
    html = `
      <div class="field">
        <label>Описание проблемы или поломки</label>
        <textarea name="desc" rows="3" placeholder="Опишите, что сломалось" required></textarea>
      </div>
      ${fileInputHtml("Фото или видео поломки (необязательно)", "image/*,video/*", false)}
    `;
  } else if (op === "rent") {
    html = `
      <div class="field">
        <label>Что сдаём в аренду</label>
        <input type="text" name="item" placeholder="Название оборудования" required />
      </div>
      <div class="field">
        <label>Срок аренды</label>
        <input type="text" name="duration" placeholder="1 день / неделя / месяц" required />
      </div>
      <div class="field">
        <label>Стоимость аренды (₽)</label>
        <input type="number" inputmode="decimal" name="cost" placeholder="2000" required />
      </div>
      <div class="field">
        <label>Способ оплаты аренды</label>
        <select name="rentPayMethod">
          <option value="Наличные">💵 Наличные</option>
          <option value="Перевод">💳 Перевод</option>
        </select>
      </div>
      <div class="field">
        <label>Залог</label>
        <select name="deposit" id="rent-deposit">
          <option value="Паспорт">📄 Паспорт</option>
          <option value="Права">🪪 Права</option>
          <option value="Без залога">❌ Без залога</option>
          <option value="Сумма">💰 Денежный залог</option>
        </select>
      </div>
      <div id="rent-deposit-extra" class="hidden">
        <div class="field">
          <label>Сумма залога (₽)</label>
          <input type="number" inputmode="decimal" name="depositAmount" placeholder="5000" />
        </div>
        <div class="field" style="margin-top: 10px;">
          <label>Способ оплаты залога</label>
          <select name="depositPayMethod">
            <option value="Наличные">💵 Наличные</option>
            <option value="Перевод">💳 Перевод</option>
          </select>
        </div>
      </div>
      <div class="field">
        <label>Телефон и имя арендатора</label>
        <input type="text" name="contacts" placeholder="+7 999 000-00-00 Иван" required />
      </div>
      ${fileInputHtml("Фото расписки (необязательно)", "image/*", false)}
    `;
  } else if (op === "tips") {
    html = `
      <div class="field">
        <label>Сумма чаевых (₽)</label>
        <input type="number" inputmode="decimal" name="amount" placeholder="500" required />
      </div>
      <label class="checkbox-row">
        <input type="checkbox" name="split" id="tips-split" />
        <span>Разделить между несколькими сотрудниками</span>
      </label>
      <div class="field">
        <label id="tips-who-label">Кому (имя сотрудника)</label>
        <input type="text" name="who" id="tips-who-input" placeholder="Иван" required />
      </div>
      <div class="field">
        <label>Номер чека или столика</label>
        <input type="text" name="checkNumber" placeholder="Стол 4 / Чек 128" required />
      </div>
    `;
  } else if (op === "invoice_create") {
    html = `
      <div class="field">
        <label>Поставщик</label>
        <input type="text" name="supplier" placeholder="Название поставщика" required />
      </div>
      <div class="field">
        <label>Сумма счёта (₽)</label>
        <input type="number" inputmode="decimal" name="sum" placeholder="15000" required />
      </div>
      <div class="field">
        <label>Дата заказа</label>
        <input type="date" name="orderDate" value="${todayIso}" required />
      </div>
      <div class="field">
        <label>Отсрочка платежа (дней)</label>
        <input type="number" inputmode="numeric" name="delay" value="7" required />
      </div>
      ${fileInputHtml("Файл счёта (необязательно)", "image/*,application/pdf", false)}
    `;
  } else if (op === "invoice_pay") {
    html = `
      <div style="font-size: 14px;">
        <div>Счёт: <b>${state.opContext.invoiceId}</b></div>
        <div>Поставщик: <b>${escapeHtml(state.opContext.supplier || "")}</b></div>
        <div>Сумма: <b>${fmtMoney(state.opContext.sum || 0)}</b></div>
      </div>
      <input type="hidden" name="invoiceId" value="${state.opContext.invoiceId}" />
      ${fileInputHtml("Документ оплаты (необязательно)", "image/*,application/pdf", false)}
    `;
  } else if (op === "songs_add") {
    html = `
      <div class="field">
        <label>Количество исполненных песен</label>
        <input type="number" inputmode="numeric" name="count" placeholder="Например: 12" required />
      </div>
    `;
  }

  html += `<button type="submit" class="submit-btn" id="submit-btn">Отправить</button>`;
  els.opForm.innerHTML = html;

  bindDynamicFormEvents(op);
}

function fileInputHtml(label, accept, required) {
  return `
    <div class="field">
      <label>${label}</label>
      <label class="file-box">
        <input type="file" id="op-file" accept="${accept}" ${required ? "required" : ""} />
        <span>📎 Нажмите, чтобы прикрепить файл</span>
        <span id="file-preview" class="file-preview">Файл не выбран</span>
      </label>
    </div>
  `;
}

function bindDynamicFormEvents(op) {
  const fileInput = document.getElementById("op-file");
  if (fileInput) {
    fileInput.addEventListener("change", async e => {
      const file = e.target.files[0];
      const preview = document.getElementById("file-preview");
      if (!file) {
        state.selectedFile = null;
        preview.textContent = "Файл не выбран";
        return;
      }
      preview.textContent = "⏳ Подготовка файла...";
      try {
        state.selectedFile = await prepareFilePayload(file);
        preview.textContent = `✅ ${file.name} (${Math.round(state.selectedFile.base64.length * 0.75 / 1024)} КБ)`;
      } catch (err) {
        state.selectedFile = null;
        preview.textContent = "❌ Ошибка: " + err.message;
      }
    });
  }

  if (op === "rent") {
    const depSelect = document.getElementById("rent-deposit");
    const depExtra = document.getElementById("rent-deposit-extra");
    depSelect.addEventListener("change", () => {
      depExtra.classList.toggle("hidden", depSelect.value !== "Сумма");
    });
  }

  if (op === "tips") {
    const splitBox = document.getElementById("tips-split");
    const whoLabel = document.getElementById("tips-who-label");
    const whoInput = document.getElementById("tips-who-input");
    splitBox.addEventListener("change", () => {
      if (splitBox.checked) {
        whoLabel.textContent = "Имена сотрудников через запятую";
        whoInput.placeholder = "Иван, Мария, Петр";
      } else {
        whoLabel.textContent = "Кому (имя сотрудника)";
        whoInput.placeholder = "Иван";
      }
    });
  }

  els.opForm.onsubmit = async e => {
    e.preventDefault();
    if (state.submitting) return;
    await submitCurrentForm();
  };
}

async function submitCurrentForm() {
  if (!state.apiUrl) {
    return showToast("Укажите URL скрипта в настройках ⚙️", "error");
  }

  const fd = new FormData(els.opForm);
  const payload = { point: state.point };
  for (const [k, v] of fd.entries()) {
    payload[k] = v;
  }
  if (state.currentOp === "tips") {
    payload.split = document.getElementById("tips-split").checked;
  }
  if (state.selectedFile) {
    payload.file = state.selectedFile;
  }

  const btn = document.getElementById("submit-btn");
  state.submitting = true;
  btn.disabled = true;
  btn.textContent = "⏳ Отправка...";

  try {
    const res = await callApi(state.currentOp, payload);
    if (res.ok) {
      haptic("success");
      showToast(res.message || "Готово!", "success");
      const prevTab = state.activeTab;
      closeOperation();
      if (prevTab === "admin") loadAdminInvoices();
    } else {
      haptic("error");
      showToast(res.error || "Ошибка сервера", "error");
    }
  } catch (err) {
    haptic("error");
    showToast("Ошибка сети: " + err.message, "error");
  } finally {
    state.submitting = false;
    btn.disabled = false;
    btn.textContent = "Отправить";
  }
}

// ==========================================
// API, СЖАТИЕ И УТИЛИТЫ
// ==========================================
async function callApi(action, data) {
  const initData = tg ? tg.initData : "";
  const body = JSON.stringify({
    miniapp: true,
    initData,
    action,
    data
  });

  const resp = await fetch(state.apiUrl, {
    method: "POST",
    headers: { "Content-Type": "text/plain;charset=utf-8" },
    body
  });

  if (!resp.ok) throw new Error("HTTP " + resp.status);
  return await resp.json();
}

function prepareFilePayload(file) {
  if (file.type.startsWith("image/")) {
    return compressImage(file, 1280, 0.78);
  }
  if (file.size > 4 * 1024 * 1024) {
    return Promise.reject(new Error("Файл больше 4 МБ"));
  }
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const base64 = String(reader.result).split(",")[1];
      resolve({ name: file.name, mimeType: file.type || "application/octet-stream", base64 });
    };
    reader.onerror = () => reject(new Error("Не удалось прочитать файл"));
    reader.readAsDataURL(file);
  });
}

function compressImage(file, maxSide, quality) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    const url = URL.createObjectURL(file);
    img.onload = () => {
      URL.revokeObjectURL(url);
      let { width, height } = img;
      if (width > maxSide || height > maxSide) {
        if (width > height) {
          height = Math.round((height * maxSide) / width);
          width = maxSide;
        } else {
          width = Math.round((width * maxSide) / height);
          height = maxSide;
        }
      }
      const canvas = document.createElement("canvas");
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext("2d");
      ctx.drawImage(img, 0, 0, width, height);
      const dataUrl = canvas.toDataURL("image/jpeg", quality);
      resolve({
        name: file.name.replace(/\.[^.]+$/, "") + ".jpg",
        mimeType: "image/jpeg",
        base64: dataUrl.split(",")[1]
      });
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("Не удалось обработать изображение"));
    };
    img.src = url;
  });
}

function fmtMoney(val) {
  return `${Number(val || 0).toLocaleString("ru-RU")} ₽`;
}

function escapeHtml(text) {
  return String(text || "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

function showToast(text, type) {
  els.toast.textContent = text;
  els.toast.className = "toast " + (type || "");
  clearTimeout(showToast._t);
  showToast._t = setTimeout(() => {
    els.toast.classList.add("hidden");
  }, 3500);
}

function haptic(kind) {
  if (!tg || !tg.HapticFeedback) return;
  if (kind === "success" || kind === "error") tg.HapticFeedback.notificationOccurred(kind);
  else tg.HapticFeedback.impactOccurred(kind);
}

init();
