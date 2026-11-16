import { ACCOUNTS, configured, supabase, validSession } from "./auth.js";

const dialog = document.querySelector("#passwordDialog");
const form = document.querySelector("#passwordForm");
const currentPassword = document.querySelector("#currentPassword");
const newPassword = document.querySelector("#newPassword");
const confirmPassword = document.querySelector("#confirmPassword");
const message = document.querySelector("#passwordMessage");
const saveButton = document.querySelector("#savePassword");
const openButton = document.querySelector("#openPasswordDialog");
let account;

function showMessage(text, success = false) {
  message.textContent = text;
  message.className = `dialog-message${text ? " show" : ""}${success ? " success" : ""}`;
}

if (configured) {
  const session = await validSession();
  if (session) {
    const username = sessionStorage.getItem("xf_username") || session.user.user_metadata.username || Object.keys(ACCOUNTS).find(key => ACCOUNTS[key].email === session.user.email);
    account = ACCOUNTS[username];
  }
}

openButton.addEventListener("click", () => {
  if (!account) return;
  form.reset();
  showMessage("");
  dialog.showModal();
  currentPassword.focus();
});

document.querySelector("#closePasswordDialog").addEventListener("click", () => dialog.close());
dialog.addEventListener("click", event => {
  if (event.target !== dialog) return;
  const rect = dialog.getBoundingClientRect();
  const outside = event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom;
  if (outside) dialog.close();
});

form.addEventListener("submit", async event => {
  event.preventDefault();
  if (!account) return;
  showMessage("");
  if (!currentPassword.value || !newPassword.value || !confirmPassword.value) {
    showMessage("请完整填写当前密码、新密码和确认密码。");
    return;
  }
  if (!/^(?=.*[a-z])(?=.*[A-Z])(?=.*\d).{10,64}$/.test(newPassword.value)) {
    showMessage("新密码需为 10～64 位，并同时包含大写字母、小写字母和数字。");
    newPassword.focus();
    return;
  }
  if (newPassword.value !== confirmPassword.value) {
    showMessage("两次输入的新密码不一致。");
    confirmPassword.focus();
    return;
  }
  if (newPassword.value === currentPassword.value) {
    showMessage("新密码不能与当前密码相同。");
    newPassword.focus();
    return;
  }

  saveButton.disabled = true;
  saveButton.textContent = "正在验证并保存…";
  const login = await supabase.auth.signInWithPassword({ email: account.email, password: currentPassword.value });
  if (login.error) {
    showMessage("当前密码不正确，请重新输入。");
    currentPassword.select();
    saveButton.disabled = false;
    saveButton.textContent = "保存新密码";
    return;
  }
  const { error } = await supabase.auth.updateUser({ password: newPassword.value });
  if (error) {
    showMessage(`密码修改失败：${error.message}`);
    saveButton.disabled = false;
    saveButton.textContent = "保存新密码";
    return;
  }
  form.reset();
  showMessage("密码已在服务器更新，所有设备都需要使用新密码重新登录。", true);
  await supabase.auth.signOut({ scope: "global" });
  setTimeout(() => { location.href = "./index.html?passwordChanged=1"; }, 1000);
});

openButton.disabled = !account;
openButton.dataset.ready = account ? "true" : "false";
