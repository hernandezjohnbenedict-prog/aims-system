const API = "/api";

function $(id) { return document.getElementById(id); }
function currentUser() { return JSON.parse(localStorage.getItem("aimsUser") || "null"); }
function role() { return currentUser()?.role === "Admin" ? "Admin" : "User"; }
function isAdmin() { return role() === "Admin"; }
function authHeaders() {
  const user = currentUser() || {};
  return {
    "Content-Type": "application/json",
    "x-user-name": user.name || "Guest",
    "x-user-email": user.email || "guest@aims.local",
    "x-user-role": user.role || "User"
  };
}
async function request(url, options = {}) {
  const res = await fetch(API + url, { ...options, headers: { ...authHeaders(), ...(options.headers || {}) } });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.message || "Request failed");
  return data;
}
function escapeHtml(value) {
  return String(value ?? "").replace(/[&<>'"]/g, c => ({ "&":"&amp;", "<":"&lt;", ">":"&gt;", "'":"&#39;", '"':"&quot;" }[c]));
}
function showMessage(message, isError = false) {
  const box = $("messageBox");
  if (!box) return alert(message);
  box.textContent = message;
  box.className = isError ? "message error" : "message success";
  setTimeout(() => { box.textContent = ""; box.className = "message"; }, 3500);
}
function requireLogin() {
  const publicPage = location.pathname.endsWith("/") || location.pathname.endsWith("index.html");
  if (!publicPage && !currentUser()) location.href = "index.html";
}
function applyRoleAccess() {
  const user = currentUser();
  if (!user) return;
  document.body.dataset.role = role();
  if ($("currentUserInfo")) $("currentUserInfo").innerHTML = `<strong>${escapeHtml(user.name)}</strong><br>${escapeHtml(role())}`;

  const adminPages = ["users.html", "departments.html", "maintenance.html", "reports.html", "audit.html"];
  const page = location.pathname.split("/").pop() || "dashboard.html";
  if (!isAdmin() && adminPages.includes(page)) {
    alert("This page is for Admin only.");
    location.href = "dashboard.html";
    return;
  }

  if (!isAdmin()) {
    document.querySelectorAll('a[href="users.html"], a[href="departments.html"], a[href="maintenance.html"], a[href="reports.html"], a[href="audit.html"]').forEach(el => el.style.display = "none");
    document.querySelectorAll(".admin-only").forEach(el => el.style.display = "none");
  }
}
function togglePassword(inputId, button) {
  const input = $(inputId);
  if (!input) return;
  const isHidden = input.type === "password";
  input.type = isHidden ? "text" : "password";
  if (button) button.textContent = isHidden ? "Hide" : "Show";
}
function showAuthForm(form) {
  const isLogin = form === "login";
  $("loginForm")?.classList.toggle("hidden", !isLogin);
  $("registerForm")?.classList.toggle("hidden", isLogin);
  $("loginTab")?.classList.toggle("active", isLogin);
  $("registerTab")?.classList.toggle("active", !isLogin);
  if ($("messageBox")) { $("messageBox").textContent = ""; $("messageBox").className = "message"; }
}

async function register() {
  try {
    const name = $("registerName").value.trim();
    const email = $("registerEmail").value.trim();
    const password = $("registerPassword").value.trim();
    const department = $("registerDepartment").value.trim();
    const data = await request("/auth/register", { method: "POST", body: JSON.stringify({ name, email, password, department }) });
    localStorage.setItem("aimsToken", data.token);
    localStorage.setItem("aimsUser", JSON.stringify(data.user));
    location.href = "dashboard.html";
  } catch (error) { showMessage(error.message, true); }
}
async function login() {
  try {
    const email = $("loginEmail").value.trim();
    const password = $("loginPassword").value.trim();
    const data = await request("/auth/login", { method: "POST", body: JSON.stringify({ email, password }) });
    localStorage.setItem("aimsToken", data.token);
    localStorage.setItem("aimsUser", JSON.stringify(data.user));
    location.href = "dashboard.html";
  } catch (error) { showMessage(error.message, true); }
}
async function logout() {
  try { await request("/auth/logout", { method: "POST" }); } catch {}
  localStorage.removeItem("aimsToken");
  localStorage.removeItem("aimsUser");
  location.href = "index.html";
}


async function loadProfile() {
  if (!$('profileForm')) return;
  try {
    const user = await request("/profile");
    $('profileName').value = user.name || "";
    $('profileEmail').value = user.email || "";
    $('profileRole').value = user.role || "";
    $('profileDepartment').value = user.department || "";
  } catch (e) { showMessage(e.message, true); }
}

async function updateProfile() {
  try {
    const payload = {
      name: $('profileName').value.trim(),
      department: $('profileDepartment').value.trim(),
      currentPassword: $('currentPassword').value,
      newPassword: $('newPassword').value.trim()
    };
    const confirmPassword = $('confirmPassword').value.trim();
    if (payload.newPassword && payload.newPassword !== confirmPassword) {
      return showMessage("New password and confirm password do not match.", true);
    }
    const data = await request("/profile", { method: "PUT", body: JSON.stringify(payload) });
    localStorage.setItem("aimsUser", JSON.stringify(data.user));
    $('currentPassword').value = "";
    $('newPassword').value = "";
    $('confirmPassword').value = "";
    applyRoleAccess();
    showMessage(data.message || "Profile updated.");
  } catch (e) { showMessage(e.message, true); }
}

async function loadOptions() {
  const assetSelects = ["issueAsset", "returnAsset", "maintenanceAsset"].map($).filter(Boolean);
  if (assetSelects.length) {
    const assets = await request("/assets");
    assetSelects.forEach(sel => sel.innerHTML = `<option value="">Select Asset</option>` + assets.map(a => `<option value="${a._id}">${escapeHtml(a.name)} (${escapeHtml(a.status || "Available")})</option>`).join(""));
  }

  const userSelects = ["issueUser", "returnUser"].map($).filter(Boolean);
  if (userSelects.length) {
    if (isAdmin()) {
      const users = await request("/users");
      userSelects.forEach(sel => sel.innerHTML = `<option value="">Select User</option>` + users.map(u => `<option value="${u._id}">${escapeHtml(u.name)}</option>`).join(""));
    } else {
      const user = currentUser();
      userSelects.forEach(sel => sel.innerHTML = `<option value="${escapeHtml(user.email)}">${escapeHtml(user.name)}</option>`);
    }
  }

  const departmentSelects = ["userDepartment", "assetDepartment"].map($).filter(Boolean);
  if (departmentSelects.length && isAdmin()) {
    const deps = await request("/departments");
    departmentSelects.forEach(sel => sel.innerHTML = `<option value="">Department</option>` + deps.map(d => `<option>${escapeHtml(d.name)}</option>`).join(""));
  }
}

async function addUser() {
  try {
    await request("/users", { method: "POST", body: JSON.stringify({
      name: $("userName").value, email: $("userEmail").value, password: $("userPassword").value || "user123", role: $("userRole").value, department: $("userDepartment").value
    }) });
    document.querySelectorAll("input, select").forEach(el => el.value = "");
    await loadUsers(); showMessage("User added.");
  } catch (e) { showMessage(e.message, true); }
}
async function loadUsers() {
  if (!$('userTable')) return;
  if (!isAdmin()) return;
  const users = await request("/users");
  $('userTable').innerHTML = users.map(u => `<tr><td>${escapeHtml(u.name)}</td><td>${escapeHtml(u.email)}</td><td>${escapeHtml(u.role)}</td><td>${escapeHtml(u.department)}</td><td><button class="danger" onclick="deleteItem('users','${u._id}',loadUsers)">Delete</button></td></tr>`).join("");
}

async function addDepartment() {
  try {
    await request("/departments", { method: "POST", body: JSON.stringify({ name: $('departmentName').value, officer: $('departmentOfficer').value }) });
    $('departmentName').value = ''; $('departmentOfficer').value = '';
    await loadDepartments(); showMessage("Department added.");
  } catch (e) { showMessage(e.message, true); }
}
async function loadDepartments() {
  if (!$('departmentTable')) return;
  if (!isAdmin()) return;
  const items = await request("/departments");
  $('departmentTable').innerHTML = items.map(d => `<tr><td>${escapeHtml(d.name)}</td><td>${escapeHtml(d.officer)}</td><td><button class="danger" onclick="deleteItem('departments','${d._id}',loadDepartments)">Delete</button></td></tr>`).join("");
}

async function addAsset() {
  try {
    await request("/assets", { method: "POST", body: JSON.stringify({
      name: $('assetName').value, category: $('assetCategory').value, serial: $('assetSerial').value, department: $('assetDepartment').value, status: $('assetStatus').value || 'Available'
    }) });
    document.querySelectorAll("input, select").forEach(el => el.value = "");
    await loadAssets(); await loadOptions(); showMessage("Asset added.");
  } catch (e) { showMessage(e.message, true); }
}
async function loadAssets() {
  if (!$('assetTable')) return;
  if (!isAdmin()) {
    document.querySelector(".asset-form")?.classList.add("hidden");
    const actionHeader = document.querySelector(".asset-action-header");
    if (actionHeader) actionHeader.style.display = "none";
  }
  const search = $('assetSearch')?.value || '';
  const filter = $('assetFilter')?.value || '';
  const assets = await request(`/assets?search=${encodeURIComponent(search)}&filter=${encodeURIComponent(filter)}`);
  $('assetTable').innerHTML = assets.map(a => `<tr><td>${escapeHtml(a.name)}</td><td>${escapeHtml(a.category)}</td><td>${escapeHtml(a.serial)}</td><td>${escapeHtml(a.department)}</td><td><span class="badge">${escapeHtml(a.status)}</span></td>${isAdmin() ? `<td><button class="danger" onclick="deleteItem('assets','${a._id}',loadAssets)">Delete</button></td>` : ""}</tr>`).join("");
}
async function patchAssetStatus(id, status) {
  if (!id || !isAdmin()) return;
  await request(`/assets/${id}/status`, { method: "PATCH", body: JSON.stringify({ status }) });
}

async function addIssuance() {
  try {
    const assetId = $('issueAsset').value;
    const assetText = $('issueAsset').selectedOptions[0]?.textContent || '';
    const userText = isAdmin() ? ($('issueUser').selectedOptions[0]?.textContent || '') : currentUser().name;
    const payload = {
      assetId,
      assetName: assetText,
      userId: isAdmin() ? $('issueUser').value : currentUser().email,
      issuedTo: userText,
      date: $('issueDate').value,
      recordType: isAdmin() ? $('issueRecordType').value : 'Request',
      status: isAdmin() ? $('issueStatus').value : 'Pending'
    };
    await request("/issuance", { method: "POST", body: JSON.stringify(payload) });
    if (isAdmin() && $('issueStatus').value === 'Approved') await patchAssetStatus(assetId, 'Issued');
    await loadIssuance(); await loadOptions(); showMessage(isAdmin() ? "Issuance saved." : "Asset request sent to admin.");
  } catch (e) { showMessage(e.message, true); }
}
async function loadIssuance() {
  if (!$('issuanceTable')) return;
  if (!isAdmin()) {
    $('issueUser')?.closest("select")?.classList.add("hidden");
    if ($('issueUser')) $('issueUser').style.display = "none";
    if ($('issueRecordType')) $('issueRecordType').style.display = "none";
    if ($('issueStatus')) $('issueStatus').style.display = "none";
    const button = document.querySelector("#issuanceForm button");
    if (button) button.textContent = "Request Asset";
    const h = document.querySelector(".issuance-action-header"); if (h) h.style.display = "none";
  }
  const items = await request("/issuance");
  $('issuanceTable').innerHTML = items.map(i => `<tr><td>${escapeHtml(i.assetName)}</td><td>${escapeHtml(i.issuedTo)}</td><td>${escapeHtml(i.date)}</td><td>${escapeHtml(i.recordType)}</td><td>${escapeHtml(i.status)}</td>${isAdmin() ? `<td><button class="danger" onclick="deleteItem('issuance','${i._id}',loadIssuance)">Delete</button></td>` : ""}</tr>`).join("");
}

async function addReturn() {
  try {
    const assetId = $('returnAsset').value;
    const assetText = $('returnAsset').selectedOptions[0]?.textContent || '';
    const userText = isAdmin() ? ($('returnUser').selectedOptions[0]?.textContent || '') : currentUser().name;
    await request("/returns", { method: "POST", body: JSON.stringify({ assetId, assetName: assetText, userId: isAdmin() ? $('returnUser').value : currentUser().email, returnedBy: userText, date: $('returnDate').value, condition: $('returnCondition').value }) });
    if (isAdmin()) await patchAssetStatus(assetId, 'Available');
    await loadReturns(); await loadOptions(); showMessage(isAdmin() ? "Return saved and asset marked Available." : "Return request sent to admin.");
  } catch (e) { showMessage(e.message, true); }
}
async function loadReturns() {
  if (!$('returnTable')) return;
  if (!isAdmin()) {
    if ($('returnUser')) $('returnUser').style.display = "none";
    const h = document.querySelector(".return-action-header"); if (h) h.style.display = "none";
  }
  const items = await request("/returns");
  $('returnTable').innerHTML = items.map(r => `<tr><td>${escapeHtml(r.assetName)}</td><td>${escapeHtml(r.returnedBy)}</td><td>${escapeHtml(r.date)}</td><td>${escapeHtml(r.condition)}</td>${isAdmin() ? `<td><button class="danger" onclick="deleteItem('returns','${r._id}',loadReturns)">Delete</button></td>` : ""}</tr>`).join("");
}

async function addMaintenance() {
  try {
    const assetId = $('maintenanceAsset').value;
    const assetText = $('maintenanceAsset').selectedOptions[0]?.textContent || '';
    await request("/maintenance", { method: "POST", body: JSON.stringify({ assetId, assetName: assetText, date: $('maintenanceDate').value, status: $('maintenanceStatus').value, notes: $('maintenanceNotes').value }) });
    await loadMaintenance(); await loadOptions(); showMessage("Maintenance saved.");
  } catch (e) { showMessage(e.message, true); }
}
async function loadMaintenance() {
  if (!$('maintenanceTable')) return;
  if (!isAdmin()) return;
  const items = await request("/maintenance");
  $('maintenanceTable').innerHTML = items.map(m => `<tr><td>${escapeHtml(m.assetName)}</td><td>${escapeHtml(m.date)}</td><td>${escapeHtml(m.status)}</td><td>${escapeHtml(m.notes)}</td><td><button class="danger" onclick="deleteItem('maintenance','${m._id}',loadMaintenance)">Delete</button></td></tr>`).join("");
}

async function loadDashboard() {
  if (!$('dashboardAssets')) return;
  const d = await request("/dashboard");
  $('dashboardAssets').textContent = d.totalAssets;
  $('dashboardIssued').textContent = d.issuedAssets;
  $('dashboardMaintenance').textContent = d.maintenanceCount;
  $('dashboardUsers').textContent = d.totalUsers;
  if (!isAdmin()) {
    document.querySelector("#dashboardUsers")?.closest(".card")?.querySelector("h3") && (document.querySelector("#dashboardUsers").closest(".card").querySelector("h3").textContent = "My Returns");
    $('dashboardUsers').textContent = d.returnCount;
    document.querySelector("#dashboardIssued")?.closest(".card")?.querySelector("h3") && (document.querySelector("#dashboardIssued").closest(".card").querySelector("h3").textContent = "My Requests");
    document.querySelector("#dashboardMaintenance")?.closest(".card")?.style.setProperty("display", "none");
  }
  if ($('notificationList')) $('notificationList').innerHTML = d.notifications.map(n => `<li>${escapeHtml(n.message)}</li>`).join("") || "<li>No notifications yet.</li>";
}
async function generateReports() {
  if (!$('totalUsers')) return;
  if (!isAdmin()) return;
  const r = await request("/reports");
  $('totalUsers').textContent = r.users; $('totalDepartments').textContent = r.departments; $('totalAssets').textContent = r.assets; $('totalIssuance').textContent = r.issuance; $('totalReturns').textContent = r.returns; $('totalMaintenance').textContent = r.maintenance;
  if ($('statusReport')) $('statusReport').innerHTML = r.statusSummary.map(s => `<tr><td>${escapeHtml(s._id || 'No Status')}</td><td>${s.count}</td></tr>`).join("");
}
async function loadAudit() {
  if (!$('auditTable')) return;
  if (!isAdmin()) return;
  const logs = await request("/audit");
  $('auditTable').innerHTML = logs.map(l => `<tr><td>${new Date(l.createdAt).toLocaleString()}</td><td>${escapeHtml(l.userName)}</td><td>${escapeHtml(l.role)}</td><td>${escapeHtml(l.module)}</td><td>${escapeHtml(l.action)}</td></tr>`).join("");
}
async function deleteItem(route, id, callback) {
  if (!isAdmin()) return showMessage("Only Admin can delete records.", true);
  if (!confirm("Delete this record?")) return;
  try { await request(`/${route}/${id}`, { method: "DELETE" }); await callback(); showMessage("Record deleted."); } catch (e) { showMessage(e.message, true); }
}

window.addEventListener("DOMContentLoaded", async () => {
  requireLogin();
  applyRoleAccess();
  try {
    await loadOptions();
    await Promise.all([loadProfile(), loadUsers(), loadDepartments(), loadAssets(), loadIssuance(), loadReturns(), loadMaintenance(), loadDashboard(), generateReports(), loadAudit()]);
  } catch (e) {
    if (!location.pathname.endsWith("index.html") && location.pathname !== "/") showMessage(e.message, true);
  }
});
