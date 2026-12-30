// ==========================================
// КОНФИГУРАЦИЯ MINI APP
// ==========================================
// Вставьте сюда URL вашего развёрнутого Google Apps Script (Web App /exec)
const DEFAULT_API_URL = "https://script.google.com/macros/s/AKfycbwhG939JDg2orcA10OgszYydgy2SwNj_CN7M6CQdY17KTyFvB3okgTU_pP10J5ZhYtR_A/exec";

const tg = window.Telegram && window.Telegram.WebApp ? window.Telegram.WebApp : null;
if (tg) {
  tg.ready();
  tg.expand();
}

const state = {
  apiUrl: new URLSearchParams(window.location.search).get("api") || localStorage.getItem("kassa_api_url") || DEFAULT_API_URL,
  point: localStorage.getItem("kassa_point") || "М",
  user: null,
  isOwnerOrDirector: false,
  currentOp: null,
  submitting: false,
  selectedFile: null
};

const els = {
  userSubtitle: document.getElementById("user-subtitle"),
  settingsBtn: document.getElementById("settings-btn"),
  pointBtns: document.querySelectorAll(".point-btn"),
  menuView: document.getElementById("menu-view"),
  formView: document.getElementById("form-view"),
  formTitle: document.getElementById("form-title"),
  opForm: document.getElementById("op-form"),
  backBtn: document.getElementById("back-btn"),
  cardCashOut: document.getElementById("card-cash-out"),
  toast: document.getElementById("toast")
};

// ==========================================
// ИНИЦИАЛИЗАЦИЯ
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

  document.querySelectorAll(".card[data-op]").forEach(card => {
    card.addEventListener("click", () => openOperation(card.dataset.op));
  });

  els.backBtn.addEventListener("click", closeOperation);
  els.settingsBtn.addEventListener("click", promptApiUrl);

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
      state.isOwnerOrDirector = Boolean(res.user.isOwner || res.user.isDirector);
      els.userSubtitle.textContent = `${res.user.first_name} • Смена открыта`;
      els.cardCashOut.classList.toggle("hidden", !state.isOwnerOrDirector);
    }
  } catch (e) {
    showToast("Не удалось связаться с сервером: " + e.message, "error");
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
  tips: "💰 Чаевые"
};

function openOperation(op) {
  state.currentOp = op;
  state.selectedFile = null;
  els.formTitle.textContent = `${OP_TITLES[op]} • Точка ${state.point}`;
  els.menuView.classList.add("hidden");
  els.formView.classList.remove("hidden");
  if (tg && tg.BackButton) tg.BackButton.show();
  haptic("light");
  renderForm(op);
}

function closeOperation() {
  state.currentOp = null;
  state.selectedFile = null;
  els.formView.classList.add("hidden");
  els.menuView.classList.remove("hidden");
  if (tg && tg.BackButton) tg.BackButton.hide();
}

function renderForm(op) {
  let html = "";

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
  } else if (op === "rashod") {
    html = `
      <div class="field">
        <label>Сумма расхода (₽)</label>
        <input type="number" inputmode="decimal" name="sum" placeholder="Например: 1200" required />
      </div>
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
      closeOperation();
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
// API И СЖАТИЕ ИЗОБРАЖЕНИЙ
// ==========================================
async function callApi(action, data) {
  const initData = tg ? tg.initData : "";
  const body = JSON.stringify({
    miniapp: true,
    initData,
    action,
    data
  });

  // text/plain избавляет от CORS preflight (OPTIONS), который не поддерживается GAS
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
