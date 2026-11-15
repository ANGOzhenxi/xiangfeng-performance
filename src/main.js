const ACCOUNTS = {
  xf_sales01: { name: "销售人员 1", role: "销售", hash: "f4502917bf330d11d3ef46182cab88cb47e243d7386f053bd0b76d6e8db204c3" },
  xf_sales02: { name: "销售人员 2", role: "销售", hash: "1f37f0cad61f527087eeaae0aaf7e55b9e1b4b0461c035803a1a4343eefc6687" },
  xf_sales03: { name: "销售人员 3", role: "销售", hash: "4d74dc70f0768363a8446bf1c820e64a5d4511edc250a4c20543a8066e7ef0f4" },
  xf_finance01: { name: "财务人员 1", role: "财务", hash: "98060b77863a0d085802ad9e5ab3e68caba37d4352b5e00248700a36938e7235" },
  xf_admin01: { name: "管理人员 1", role: "管理", hash: "b3fb93d928b1513aca9aed7f5f0a6b15fd55824e30ef73feadff6239d070c970" },
  xf_admin02: { name: "管理人员 2", role: "管理", hash: "4277aead5f48099faafed06c22967074a1bccb72695a2afea257622dbdadadec" }
};

const SESSION_KEY = "xf_session";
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

function validSession() {
  try {
    const session = JSON.parse(sessionStorage.getItem(SESSION_KEY));
    return session && session.expiresAt > Date.now() && ACCOUNTS[session.username];
  } catch {
    return false;
  }
}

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

async function credentialHash(username, secret) {
  const data = new TextEncoder().encode(`${username}:${secret}`);
  const digest = await crypto.subtle.digest("SHA-256", data);
  return Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, "0")).join("");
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
    if (hash !== ACCOUNTS[username].hash) {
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
