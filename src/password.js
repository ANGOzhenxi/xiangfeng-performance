import { credentialHash, getPasswordHash, savePasswordHash, validSession } from "./auth.js";

const session = validSession();
if (!session) location.replace("./index.html");

const dialog = document.querySelector("#passwordDialog");
const form = document.querySelector("#passwordForm");
const currentPassword = document.querySelector("#currentPassword");
const newPassword = document.querySelector("#newPassword");
const confirmPassword = document.querySelector("#confirmPassword");
const message = document.querySelector("#passwordMessage");
const saveButton = document.querySelector("#savePassword");

function showMessage(text, success = false) {
  message.textContent = text;
  message.className = `dialog-message${text ? " show" : ""}${success ? " success" : ""}`;
}

const openButton = document.querySelector("#openPasswordDialog");
openButton.disabled = true;
openButton.addEventListener("click", () => {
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
  saveButton.textContent = "正在保存…";
  try {
    const currentHash = await credentialHash(session.username, currentPassword.value);
    if (currentHash !== getPasswordHash(session.username)) {
      showMessage("当前密码不正确，请重新输入。");
      currentPassword.select();
      return;
    }
    const newHash = await credentialHash(session.username, newPassword.value);
    savePasswordHash(session.username, newHash);
    form.reset();
    showMessage("密码修改成功。下次在本浏览器登录时，请使用新密码。", true);
  } catch {
    showMessage("密码保存失败，请检查浏览器存储权限后重试。");
  } finally {
    saveButton.disabled = false;
    saveButton.textContent = "保存新密码";
  }
});

openButton.disabled = false;
openButton.dataset.ready = "true";
