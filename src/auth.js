export const ACCOUNTS = {
  xf_sales01: { name: "销售人员 1", role: "销售", hash: "f4502917bf330d11d3ef46182cab88cb47e243d7386f053bd0b76d6e8db204c3" },
  xf_sales02: { name: "销售人员 2", role: "销售", hash: "1f37f0cad61f527087eeaae0aaf7e55b9e1b4b0461c035803a1a4343eefc6687" },
  xf_sales03: { name: "销售人员 3", role: "销售", hash: "4d74dc70f0768363a8446bf1c820e64a5d4511edc250a4c20543a8066e7ef0f4" },
  xf_finance01: { name: "财务人员 1", role: "财务", hash: "98060b77863a0d085802ad9e5ab3e68caba37d4352b5e00248700a36938e7235" },
  xf_admin01: { name: "管理人员 1", role: "管理", hash: "b3fb93d928b1513aca9aed7f5f0a6b15fd55824e30ef73feadff6239d070c970" },
  xf_admin02: { name: "管理人员 2", role: "管理", hash: "4277aead5f48099faafed06c22967074a1bccb72695a2afea257622dbdadadec" }
};

export const SESSION_KEY = "xf_session";
const OVERRIDES_KEY = "xf_password_overrides";

export async function credentialHash(username, secret) {
  const data = new TextEncoder().encode(`${username}:${secret}`);
  const digest = await crypto.subtle.digest("SHA-256", data);
  return Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, "0")).join("");
}

function getOverrides() {
  try {
    const value = JSON.parse(localStorage.getItem(OVERRIDES_KEY));
    return value && typeof value === "object" ? value : {};
  } catch {
    return {};
  }
}

export function getPasswordHash(username) {
  return getOverrides()[username] || ACCOUNTS[username]?.hash || "";
}

export function savePasswordHash(username, hash) {
  if (!ACCOUNTS[username]) throw new Error("Unknown account");
  const overrides = getOverrides();
  overrides[username] = hash;
  localStorage.setItem(OVERRIDES_KEY, JSON.stringify(overrides));
}

export function validSession() {
  try {
    const session = JSON.parse(sessionStorage.getItem(SESSION_KEY));
    return session && session.expiresAt > Date.now() && ACCOUNTS[session.username] ? session : null;
  } catch {
    return null;
  }
}
