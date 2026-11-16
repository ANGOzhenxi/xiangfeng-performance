import { ACCOUNTS, SESSION_KEY, credentialHash, getPasswordHash, validSession } from "./auth.js";

const REMEMBER_KEY = "xf_remembered_account";
const form = document.querySelector("#loginForm");
const account = document.querySelector("#account");
const password = document.querySelector("#password");
const remember = document.querySelector("#remember");
const message = document.querySelector("#message");
const submitButton = document.querySelector("#submitButton");
const togglePassword = document.querySelector("#togglePassword");
const accountMeta = document.querySelector("#accountMeta");
let failures = 0;
let lockedUntil = 0;
let lockTimer;

if (validSession()) location.replace("./dashboard.html");

const remembered = localStorage.getItem(REMEMBER_KEY);
if (remembered && ACCOUNTS[remembered]) {
  account.value = remembered;
  remember.checked = true;
  updateAccountMeta();
}

function updateAccountMeta() {
  const selected = ACCOUNTS[account.value];
  accountMeta.textContent = selected ? `${selected.role}账号 · 登录后显示为“${selected.name}”` : "账号由管理员统一分配";
}

function showMessage(text) {
  message.textContent = text;
  message.classList.toggle("show", Boolean(text));
}

function startLockCountdown() {
  clearInterval(lockTimer);
  const update = () => {
    const seconds = Math.ceil((lockedUntil - Date.now()) / 1000);
    if (seconds <= 0) {
      clearInterval(lockTimer);
      failures = 0;
      submitButton.disabled = false;
      submitButton.textContent = "进入工作台";
      showMessage("现在可以重新登录。");
      return;
    }
    submitButton.disabled = true;
    submitButton.textContent = `请 ${seconds} 秒后重试`;
    showMessage(`连续验证失败次数过多，请 ${seconds} 秒后重试。`);
  };
  update();
  lockTimer = setInterval(update, 1000);
}

account.addEventListener("change", () => {
  updateAccountMeta();
  showMessage("");
});

togglePassword.addEventListener("click", () => {
  const showing = password.type === "text";
  password.type = showing ? "password" : "text";
  togglePassword.textContent = showing ? "显示" : "隐藏";
  togglePassword.setAttribute("aria-label", showing ? "显示密码" : "隐藏密码");
  togglePassword.setAttribute("aria-pressed", String(!showing));
  password.focus();
});

form.addEventListener("submit", async event => {
  event.preventDefault();
  if (Date.now() < lockedUntil) return;
  const username = account.value;
  if (!username) {
    showMessage("请选择登录账号。");
    account.focus();
    return;
  }
  if (!password.value) {
    showMessage("请输入登录密码。");
    password.focus();
    return;
  }
  if (!crypto.subtle) {
    showMessage("当前浏览器不支持安全验证，请使用最新版浏览器并通过 HTTPS 访问。");
    return;
  }

  submitButton.disabled = true;
  submitButton.textContent = "正在验证…";
  showMessage("");
  try {
    const hash = await credentialHash(username, password.value);
    if (hash !== getPasswordHash(username)) {
      failures += 1;
      password.select();
      if (failures >= 5) {
        lockedUntil = Date.now() + 30000;
        startLockCountdown();
      } else {
        showMessage(`账号或密码不正确，还可尝试 ${5 - failures} 次。`);
        submitButton.disabled = false;
        submitButton.textContent = "进入工作台";
      }
      return;
    }

    const selected = ACCOUNTS[username];
    sessionStorage.setItem(SESSION_KEY, JSON.stringify({
      username,
      name: selected.name,
      role: selected.role,
      expiresAt: Date.now() + 8 * 60 * 60 * 1000
    }));
    if (remember.checked) localStorage.setItem(REMEMBER_KEY, username);
    else localStorage.removeItem(REMEMBER_KEY);
    submitButton.textContent = "验证成功，正在进入…";
    location.href = "./dashboard.html";
  } catch {
    showMessage("验证暂时不可用，请刷新页面后重试。");
    submitButton.disabled = false;
    submitButton.textContent = "进入工作台";
  }
});
