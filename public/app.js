const API = "/api";

function $(id) { return document.getElementById(id); }
function currentUser() { return JSON.parse(localStorage.getItem("aimsUser") || "null"); }
function role() { return currentUser()?.role === "Admin" ? "Admin" : "User"; }
function isAdmin() { return role() === "Admin"; }
function canManage() { return getRoleLevel(currentUser()?.role) >= 4; }
function isSupervisor() { return getRoleLevel(currentUser()?.role) >= 3; }
function getRoleLevel(r) {
  const map = { "User": 1, "Staff": 2, "Supervisor": 3, "Manager": 4, "Admin": 5 };
  return map[r] || 1;
}
function getRoleLevelDisplay(r) {
  const map = {
    "Admin": "Level 5 - Department Head",
    "Manager": "Level 4 - Manager",
    "Supervisor": "Level 3 - Supervisor",
    "Staff": "Level 2 - Staff",
    "User": "Level 1 - Probationary"
  };
  return map[r] || "Level 1 - Probationary";
}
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
  const res = await fetch(API + url, { ...options, credentials: "include", headers: { ...authHeaders(), ...(options.headers || {}) } });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    if (res.status === 401 || res.status === 403) {
      const publicPage = location.pathname.endsWith("/") || location.pathname.endsWith("index.html");
      if (!publicPage) {
        localStorage.removeItem("aimsUser");
        location.href = "index.html";
        return new Promise(() => {}); // Halt execution of caller
      }
    }
    throw new Error(data.message || "Request failed");
  }
  return data;
}
function escapeHtml(value) {
  return String(value ?? "").replace(/[&<>'"]/g, c => ({ "&":"&amp;", "<":"&lt;", ">":"&gt;", "'":"&#39;", '"':"&quot;" }[c]));
}
function emptyRow(cols, message = 'No records found.') {
  return `<tr><td colspan="${cols}" style="text-align:center;padding:40px 20px;color:#8c8c8c;font-style:italic;">${message}</td></tr>`;
}
function statusBadge(status) {
  const s = String(status || '').toLowerCase();
  let style = 'background:#f0f0f2;color:#1a1a1a;border-color:#e5e5e5';
  if (s === 'available') style = 'background:#ecfdf5;color:#059669;border-color:#a7f3d0';
  else if (s === 'issued' || s === 'approved') style = 'background:#eff6ff;color:#2563eb;border-color:#bfdbfe';
  else if (s === 'maintenance' || s === 'in progress' || s === 'scheduled') style = 'background:#fffbeb;color:#d97706;border-color:#fde68a';
  else if (s === 'retired' || s === 'completed') style = 'background:#f0f0f2;color:#555;border-color:#d4d4d4';
  else if (s === 'pending') style = 'background:#fef3c7;color:#b45309;border-color:#fde68a';
  return `<span class="badge" style="${style}">${escapeHtml(status)}</span>`;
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
  document.body.dataset.role = user.role || "User";
  if ($("currentUserInfo")) $("currentUserInfo").innerHTML = `<strong>${escapeHtml(user.name)}</strong><br>${escapeHtml(getRoleLevelDisplay(user.role))}`;

  const adminPages = ["users.html", "departments.html", "audit.html"];
  const managerPages = ["reports.html"];
  const page = location.pathname.split("/").pop() || "dashboard.html";
  
  // Highlight active sidebar navigation item
  document.querySelectorAll('.sidebar a').forEach(el => {
    const href = el.getAttribute('href');
    if (href === page || (page === "" && href === "dashboard.html")) {
      el.classList.add("active");
    } else {
      el.classList.remove("active");
    }
  });

  const level = getRoleLevel(user.role);
  if (adminPages.includes(page) && level < 5) {
    alert("This page is for Admin only.");
    location.href = "dashboard.html";
    return;
  }
  if (managerPages.includes(page) && level < 4) {
    alert("This page is for Managers and Admins only.");
    location.href = "dashboard.html";
    return;
  }

  // Adjust sidebar link visibility
  document.querySelectorAll('a[href="users.html"], a[href="departments.html"], a[href="audit.html"]').forEach(el => {
    if (level < 5) el.style.display = "none";
  });
  document.querySelectorAll('a[href="reports.html"]').forEach(el => {
    if (level < 4) el.style.display = "none";
  });
  if (level < 4) {
    document.querySelectorAll(".admin-only").forEach(el => el.style.display = "none");
  } else {
    document.querySelectorAll(".admin-only").forEach(el => el.style.display = "");
  }

  // Filter Quick Action items by data-min-level attribute
  document.querySelectorAll('#quickActionGrid .action-item[data-min-level]').forEach(el => {
    const minLevel = parseInt(el.dataset.minLevel, 10);
    el.style.display = level >= minLevel ? '' : 'none';
  });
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
    localStorage.setItem("aimsUser", JSON.stringify(data.user));
    location.href = "dashboard.html";
  } catch (error) { showMessage(error.message, true); }
}
async function login() {
  try {
    const email = $("loginEmail").value.trim();
    const password = $("loginPassword").value.trim();
    const data = await request("/auth/login", { method: "POST", body: JSON.stringify({ email, password }) });
    localStorage.setItem("aimsUser", JSON.stringify(data.user));
    location.href = "dashboard.html";
  } catch (error) { showMessage(error.message, true); }
}
async function logout() {
  try { await request("/auth/logout", { method: "POST" }); } catch {}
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
    if ($('profileLevelBadge')) $('profileLevelBadge').textContent = getRoleLevelDisplay(user.role);
  } catch (e) { showMessage(e.message, true); }
}

let pendingProfileUpdate = null;

async function requestProfileUpdate() {
  try {
    const name = $('profileName').value.trim();
    const department = $('profileDepartment').value.trim();
    const currentPassword = $('currentPassword').value;
    const newPassword = $('newPassword').value.trim();
    const confirmPassword = $('confirmPassword').value.trim();

    if (!name) return showMessage("Name is required", true);
    if (!currentPassword) return showMessage("Current password is required to save changes", true);
    if (newPassword && newPassword !== confirmPassword) {
      return showMessage("New password and confirm password do not match.", true);
    }

    pendingProfileUpdate = { name, department, currentPassword, newPassword };

    const data = await request("/profile/request-code", { method: "POST" });
    const modal = $('verifyModal');
    if (modal) {
      modal.style.display = "flex";
    }
    const demoCode = $('demoCodeDisplay');
    if (demoCode) {
      demoCode.textContent = data.code || "";
    }
    showMessage(data.message || "Verification code requested.");
  } catch (e) {
    showMessage(e.message, true);
  }
}

async function confirmProfileUpdate() {
  try {
    const verificationCode = $('verifyCode').value.trim();
    if (!verificationCode) return showMessage("Verification code is required", true);
    if (!pendingProfileUpdate) return showMessage("No update is pending", true);

    const payload = { ...pendingProfileUpdate, verificationCode };
    const data = await request("/profile", { method: "PUT", body: JSON.stringify(payload) });

    localStorage.setItem("aimsUser", JSON.stringify(data.user));
    $('currentPassword').value = "";
    $('newPassword').value = "";
    $('confirmPassword').value = "";
    $('verifyCode').value = "";
    pendingProfileUpdate = null;

    const modal = $('verifyModal');
    if (modal) {
      modal.style.display = "none";
    }

    applyRoleAccess();
    showMessage(data.message || "Profile updated.");
  } catch (e) {
    showMessage(e.message, true);
  }
}

async function updateProfile() {
  await requestProfileUpdate();
}

async function loadOptions() {
  const hasAssetSelects = ["issueAsset", "returnAsset", "maintenanceAsset"].some($);
  if (hasAssetSelects) {
    const assets = await request("/assets");
    
    // Populate category suggestions
    const categories = [...new Set(assets.map(a => a.category).filter(Boolean))];
    const catDatalist = $("categorySuggestions");
    if (catDatalist) {
      catDatalist.innerHTML = categories.map(cat => `<option value="${escapeHtml(cat)}">`).join("");
    }

    // Restrict #issueAsset dropdown to only display Available assets
    const issueAssetSel = $("issueAsset");
    if (issueAssetSel) {
      const availableAssets = assets.filter(a => a.status === "Available");
      issueAssetSel.innerHTML = `<option value="">Select Asset</option>` + availableAssets.map(a => `<option value="${a._id}">${escapeHtml(a.name)} (${escapeHtml(a.serial)})</option>`).join("");
    }

    // Restrict #returnAsset dropdown:
    // Admins: Show all assets with status "Issued"
    // Users: Show assets that have approved, active issuance records corresponding to their logged-in email
    const returnAssetSel = $("returnAsset");
    if (returnAssetSel) {
      if (isAdmin()) {
        const issuedAssets = assets.filter(a => a.status === "Issued");
        returnAssetSel.innerHTML = `<option value="">Select Asset</option>` + issuedAssets.map(a => `<option value="${a._id}">${escapeHtml(a.name)} (${escapeHtml(a.serial)})</option>`).join("");
      } else {
        const issuances = await request("/issuance");
        const approvedIssuances = issuances.filter(i => i.status === "Approved");
        const userIssuedAssets = approvedIssuances.map(i => {
          const asset = assets.find(a => a._id === i.assetId);
          return asset && asset.status === "Issued" ? asset : null;
        }).filter(Boolean);
        const uniqueUserAssets = [...new Map(userIssuedAssets.map(a => [a._id, a])).values()];
        returnAssetSel.innerHTML = `<option value="">Select Asset</option>` + uniqueUserAssets.map(a => `<option value="${a._id}">${escapeHtml(a.name)} (${escapeHtml(a.serial)})</option>`).join("");
      }
    }

    // Restrict #maintenanceAsset dropdown (Admins only)
    const maintenanceAssetSel = $("maintenanceAsset");
    if (maintenanceAssetSel) {
      maintenanceAssetSel.innerHTML = `<option value="">Select Asset</option>` + assets.map(a => `<option value="${a._id}">${escapeHtml(a.name)} (${escapeHtml(a.status || "Available")})</option>`).join("");
    }
  }

  const officerSelects = ["departmentOfficer", "editDepartmentOfficer"].map($).filter(Boolean);
  const userSelects = ["issueUser", "returnUser"].map($).filter(Boolean);
  if ((userSelects.length || officerSelects.length) && isAdmin()) {
    const users = await request("/users");
    if (userSelects.length) {
      userSelects.forEach(sel => sel.innerHTML = `<option value="">Select User</option>` + users.map(u => `<option value="${u._id}">${escapeHtml(u.name)}</option>`).join(""));
    }
    if (officerSelects.length) {
      officerSelects.forEach(sel => sel.innerHTML = `<option value="">Select Officer (Optional)</option>` + users.map(u => `<option value="${escapeHtml(u.name)}">${escapeHtml(u.name)} (${escapeHtml(u.role)})</option>`).join(""));
    }
  } else if (userSelects.length) {
    const user = currentUser();
    userSelects.forEach(sel => sel.innerHTML = `<option value="${escapeHtml(user.email)}">${escapeHtml(user.name)}</option>`);
  }

  const departmentSelects = ["userDepartment", "assetDepartment", "editUserDepartment", "editAssetDepartment"].map($).filter(Boolean);
  if (departmentSelects.length && isAdmin()) {
    const deps = await request("/departments");
    departmentSelects.forEach(sel => sel.innerHTML = `<option value="">Department</option>` + deps.map(d => `<option>${escapeHtml(d.name)}</option>`).join(""));
  }
}

async function addUser() {
  try {
    const res = await request("/users", { method: "POST", body: JSON.stringify({
      name: $("userName").value,
      email: $("userEmail").value,
      password: $("userPassword").value || "",
      role: $("userRole").value,
      department: $("userDepartment").value
    }) });
    
    // Clear inputs
    $("userName").value = "";
    $("userEmail").value = "";
    $("userPassword").value = "";
    const feedback = $("userPasswordStrengthFeedback");
    if (feedback) {
      feedback.textContent = "";
      feedback.style.display = "none";
    }
    
    await loadUsers();
    
    if (res.generatedPassword) {
      alert(`User added successfully.\n\nAn auto-generated secure password was created:\n${res.generatedPassword}\n\nPlease copy and share this password with the user.`);
    } else {
      showMessage("User added successfully.");
    }
  } catch (e) { showMessage(e.message, true); }
}

async function loadUsers() {
  if (!$('userTable')) return;
  if (!isAdmin()) return;
  const users = await request("/users");
  window.allUsers = users;
  const roles = ["User", "Staff", "Supervisor", "Manager", "Admin"];
  $('userTable').innerHTML = users.map(u => {
    const roleOptions = roles.map(r => `<option value="${r}" ${u.role === r ? 'selected' : ''}>${getRoleLevelDisplay(r)}</option>`).join("");
    return `<tr>
      <td>${escapeHtml(u.name)}</td>
      <td>${escapeHtml(u.email)}</td>
      <td>
        <select onchange="updateUserRole('${u._id}', this.value)" style="width: auto; padding: 6px 10px; font-weight: 500;">
          ${roleOptions}
        </select>
      </td>
      <td>${escapeHtml(u.department)}</td>
      <td>
        <button class="info" onclick="openEditUserModal('${u._id}')" style="margin-right: 6px;">Edit</button>
        <button class="danger" onclick="deleteItem('users','${u._id}',loadUsers)">Delete</button>
      </td>
    </tr>`;
  }).join("");
}

async function updateUserRole(id, role) {
  try {
    await request(`/users/${id}`, {
      method: "PUT",
      body: JSON.stringify({ role })
    });
    showMessage("User role updated successfully.");
    await loadUsers();
  } catch (e) {
    showMessage(e.message, true);
    await loadUsers();
  }
}

function openEditUserModal(userId) {
  if (!window.allUsers) return;
  const user = window.allUsers.find(u => u._id === userId);
  if (!user) return;
  
  $("editUserId").value = user._id;
  $("editUserName").value = user.name || "";
  $("editUserEmail").value = user.email || "";
  $("editUserRole").value = user.role || "User";
  $("editUserDepartment").value = user.department || "";
  $("editUserPassword").value = "";
  
  const feedback = $("editUserPasswordStrengthFeedback");
  if (feedback) {
    feedback.textContent = "";
    feedback.style.display = "none";
  }
  
  $("editUserModal").style.display = "flex";
}

function closeEditUserModal() {
  $("editUserModal").style.display = "none";
  $("editUserPassword").value = "";
  const feedback = $("editUserPasswordStrengthFeedback");
  if (feedback) {
    feedback.textContent = "";
    feedback.style.display = "none";
  }
}

async function saveUserUpdate() {
  const id = $("editUserId").value;
  const name = $("editUserName").value.trim();
  const email = $("editUserEmail").value.trim();
  const role = $("editUserRole").value;
  const department = $("editUserDepartment").value;
  const password = $("editUserPassword").value.trim();

  if (!name || !email) {
    return showMessage("Name and email are required", true);
  }

  const payload = { name, email, role, department };
  if (password) {
    const strength = checkPasswordStrength(password);
    if (strength.label.startsWith("Weak") || strength.label.startsWith("Too short")) {
      return showMessage(strength.label, true);
    }
    payload.password = password;
  }

  try {
    await request(`/users/${id}`, {
      method: "PUT",
      body: JSON.stringify(payload)
    });
    closeEditUserModal();
    showMessage("User updated successfully.");
    await loadUsers();
  } catch (e) {
    showMessage(e.message, true);
  }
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
  window.allDepartments = items;
  $('departmentTable').innerHTML = items.length ? items.map(d => `<tr><td>${escapeHtml(d.name)}</td><td>${escapeHtml(d.officer)}</td><td><button class="info" onclick="openEditDepartmentModal('${d._id}')" style="margin-right: 6px;">Edit</button><button class="danger" onclick="deleteItem('departments','${d._id}',loadDepartments)">Delete</button></td></tr>`).join("") : emptyRow(3, 'No departments created yet.');
}

function openEditDepartmentModal(id) {
  const dept = (window.allDepartments || []).find(d => d._id === id);
  if (!dept) return showMessage("Department not found", true);
  
  $("editDepartmentId").value = dept._id;
  $("editDepartmentName").value = dept.name || "";
  $("editDepartmentOfficer").value = dept.officer || "";
  $("editDepartmentModal").style.display = "flex";
}

function closeEditDepartmentModal() {
  $("editDepartmentModal").style.display = "none";
}

async function saveDepartmentUpdate() {
  const id = $("editDepartmentId").value;
  const name = $("editDepartmentName").value.trim();
  const officer = $("editDepartmentOfficer").value;

  if (!name) {
    return showMessage("Department name is required", true);
  }

  try {
    await request(`/departments/${id}`, {
      method: "PUT",
      body: JSON.stringify({ name, officer })
    });
    closeEditDepartmentModal();
    showMessage("Department updated successfully.");
    await loadDepartments();
    await loadOptions();
  } catch (e) {
    showMessage(e.message, true);
  }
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
  const deptFilter = $("assetDeptFilter");
  const categoryFilter = $("assetCategoryFilter");

  // Fetch all assets (unfiltered) to populate dropdowns and update metrics
  const allAssets = await request("/assets");

  // Dynamically populate category and department filters if they are not already populated
  if (categoryFilter && categoryFilter.options.length <= 1) {
    const categories = [...new Set(allAssets.map(a => a.category).filter(Boolean))];
    categoryFilter.innerHTML = `<option value="">All Categories</option>` + 
      categories.map(cat => `<option value="${escapeHtml(cat)}">${escapeHtml(cat)}</option>`).join("");
  }
  if (deptFilter && deptFilter.options.length <= 1) {
    const depts = [...new Set(allAssets.map(a => a.department).filter(Boolean))];
    deptFilter.innerHTML = `<option value="">All Departments</option>` + 
      depts.map(d => `<option value="${escapeHtml(d)}">${escapeHtml(d)}</option>`).join("");
  }

  const dept = deptFilter?.value || '';
  const category = categoryFilter?.value || '';

  // Fetch assets matching query
  const assets = await request(`/assets?search=${encodeURIComponent(search)}&filter=${encodeURIComponent(filter)}&dept=${encodeURIComponent(dept)}&category=${encodeURIComponent(category)}`);
  window.allAssets = assets;
  $('assetTable').innerHTML = assets.length ? assets.map(a => `<tr><td>${escapeHtml(a.name)}</td><td>${escapeHtml(a.category)}</td><td>${escapeHtml(a.serial)}</td><td>${escapeHtml(a.department)}</td><td>${statusBadge(a.status)}</td>${isAdmin() ? `<td><button class="info" onclick="openEditAssetModal('${a._id}')" style="margin-right: 6px;">Edit</button><button class="danger" onclick="deleteItem('assets','${a._id}',loadAssets)">Delete</button></td>` : ""}</tr>`).join("") : emptyRow(6, 'No assets registered yet.');

  // Update counters
  const total = allAssets.length;
  const available = allAssets.filter(a => a.status === "Available").length;
  const issued = allAssets.filter(a => a.status === "Issued").length;
  const maintenance = allAssets.filter(a => a.status === "Maintenance").length;

  if ($("totalAssetsCount")) $("totalAssetsCount").textContent = total;
  if ($("availableAssetsCount")) $("availableAssetsCount").textContent = available;
  if ($("issuedAssetsCount")) $("issuedAssetsCount").textContent = issued;
  if ($("maintenanceAssetsCount")) $("maintenanceAssetsCount").textContent = maintenance;
}

function clearAssetFilters() {
  if ($('assetSearch')) $('assetSearch').value = '';
  if ($('assetFilter')) $('assetFilter').value = '';
  if ($('assetDeptFilter')) $('assetDeptFilter').value = '';
  if ($('assetCategoryFilter')) $('assetCategoryFilter').value = '';
  loadAssets();
}
async function patchAssetStatus(id, status) {
  if (!id || !isAdmin()) return;
  await request(`/assets/${id}/status`, { method: "PATCH", body: JSON.stringify({ status }) });
}

function openEditAssetModal(assetId) {
  if (!window.allAssets) return;
  const asset = window.allAssets.find(a => a._id === assetId);
  if (!asset) return;

  $("editAssetId").value = asset._id;
  $("editAssetName").value = asset.name || "";
  $("editAssetCategory").value = asset.category || "";
  $("editAssetSerial").value = asset.serial || "";
  $("editAssetDepartment").value = asset.department || "";
  $("editAssetStatus").value = asset.status || "Available";

  $("editAssetModal").style.display = "flex";
}

function closeEditAssetModal() {
  $("editAssetModal").style.display = "none";
}

async function saveAssetUpdate() {
  const id = $("editAssetId").value;
  const name = $("editAssetName").value.trim();
  const category = $("editAssetCategory").value.trim();
  const serial = $("editAssetSerial").value.trim();
  const department = $("editAssetDepartment").value;
  const status = $("editAssetStatus").value;

  if (!name || !serial) {
    return showMessage("Name and Serial number are required", true);
  }

  try {
    await request(`/assets/${id}`, {
      method: "PUT",
      body: JSON.stringify({ name, category, serial, department, status })
    });
    closeEditAssetModal();
    showMessage("Asset updated successfully.");
    await loadAssets();
    await loadOptions();
  } catch (e) {
    showMessage(e.message, true);
  }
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
  }
  const items = await request("/issuance");
  if (!items.length) {
    $('issuanceTable').innerHTML = emptyRow(6, 'No issuance records yet.');
    return;
  }
  $('issuanceTable').innerHTML = items.map(i => {
    let actionButtons = "";
    if (isAdmin()) {
      actionButtons += `<button class="danger" onclick="deleteItem('issuance','${i._id}',loadIssuance)" style="padding: 8px 16px; font-size: 13px; margin-right: 8px;">Delete</button>`;
      if (i.status === "Pending") {
        actionButtons += `<button class="success" onclick="approveIssuance('${i._id}')" style="padding: 8px 16px; font-size: 13px;">Approve</button>`;
      } else if (i.status === "Approved") {
        actionButtons += `<button class="info" onclick="printReceipt('${escapeHtml(i.assetName)}', '${escapeHtml(i.serial || '')}', '${escapeHtml(i.date)}', '${escapeHtml(i.issuedTo)}', '${escapeHtml(i.recordType)}')" style="padding: 8px 16px; font-size: 13px;">Print Receipt</button>`;
      }
    } else {
      if (i.status === "Approved") {
        actionButtons += `<button class="info" onclick="printReceipt('${escapeHtml(i.assetName)}', '${escapeHtml(i.serial || '')}', '${escapeHtml(i.date)}', '${escapeHtml(i.issuedTo)}', '${escapeHtml(i.recordType)}')" style="padding: 8px 16px; font-size: 13px;">Print Receipt</button>`;
      }
    }
    return `<tr>
      <td>${escapeHtml(i.assetName)}</td>
      <td>${escapeHtml(i.issuedTo)}</td>
      <td>${escapeHtml(i.date)}</td>
      <td>${escapeHtml(i.recordType)}</td>
      <td>${statusBadge(i.status)}</td>
      <td>${actionButtons}</td>
    </tr>`;
  }).join("");
}

async function approveIssuance(id) {
  try {
    const recordType = confirm("Approve as Property Acknowledgement Receipt (PAR)? (Cancel to approve as Inventory Custodian Slip (ICS))") ? "PAR" : "ICS";
    await request(`/issuance/${id}/status`, {
      method: "PATCH",
      body: JSON.stringify({ status: "Approved", recordType })
    });
    showMessage("Issuance approved and asset marked as Issued.");
    await loadIssuance();
    await loadOptions();
  } catch (e) {
    showMessage(e.message, true);
  }
}

function printReceipt(asset, serial, date, user, type) {
  const params = new URLSearchParams({
    asset,
    serial,
    date,
    user,
    type
  });
  window.open(`receipt.html?${params.toString()}`, '_blank');
}

async function addReturn() {
  const assetId = $('returnAsset').value;
  const date = $('returnDate').value;
  if (!assetId) {
    return showMessage("Please select an asset to return", true);
  }
  if (!date) {
    return showMessage("Return date is required", true);
  }
  try {
    const assetText = $('returnAsset').selectedOptions[0]?.textContent || '';
    const userText = isAdmin() ? ($('returnUser').selectedOptions[0]?.textContent || '') : currentUser().name;
    await request("/returns", { method: "POST", body: JSON.stringify({ assetId, assetName: assetText, userId: isAdmin() ? $('returnUser').value : currentUser().email, returnedBy: userText, date, condition: $('returnCondition').value }) });
    $('returnDate').value = '';
    $('returnCondition').value = '';
    await loadReturns(); await loadOptions(); showMessage(isAdmin() ? "Return saved." : "Return request sent to admin.");
  } catch (e) { showMessage(e.message, true); }
}
async function loadReturns() {
  if (!$('returnTable')) return;
  const isUserAdmin = isAdmin();
  if (!isUserAdmin) {
    if ($('returnUser')) $('returnUser').style.display = "none";
  }
  const items = await request("/returns");
  window.allReturns = items;

  const hasActions = items.some(r => {
    if (isUserAdmin) return true;
    return r.status === "Pending" && r.requesterEmail === currentUser().email;
  });

  const header = document.querySelector(".return-action-header");
  if (header) {
    header.style.display = hasActions ? "" : "none";
  }

  $('returnTable').innerHTML = items.length ? items.map(r => {
    let actionButtons = "";
    if (isUserAdmin) {
      actionButtons += `<button class="danger" onclick="deleteItem('returns','${r._id}',loadReturns)" style="padding: 8px 16px; font-size: 13px;">Delete</button>`;
      if ((r.status || "Approved") === "Pending") {
        actionButtons = `<button class="success" onclick="openInspectReturnModal('${r._id}')" style="padding: 8px 16px; font-size: 13px; margin-right: 8px;">Complete Inspection</button>` + actionButtons;
      }
    } else {
      if (r.status === "Pending" && r.requesterEmail === currentUser().email) {
        actionButtons = `<button class="danger" onclick="deleteItem('returns','${r._id}',loadReturns)" style="padding: 8px 16px; font-size: 13px;">Cancel</button>`;
      }
    }
    return `<tr>
      <td>${escapeHtml(r.assetName)}</td>
      <td>${escapeHtml(r.returnedBy)}</td>
      <td>${escapeHtml(r.date)}</td>
      <td>${escapeHtml(r.condition)}</td>
      <td>${statusBadge(r.status || "Approved")}</td>
      <td>${escapeHtml(r.notes || "")}</td>
      ${hasActions ? `<td>${actionButtons}</td>` : ""}
    </tr>`;
  }).join("") : emptyRow(hasActions ? 7 : 6, 'No return records yet.');
}

function openInspectReturnModal(id) {
  const returnRecord = (window.allReturns || []).find(r => r._id === id);
  if (!returnRecord) return showMessage("Return record not found", true);

  $("inspectReturnId").value = returnRecord._id;
  $("inspectStatus").value = "Approved";
  $("inspectCondition").value = "Good";
  $("inspectNotes").value = "";
  $("inspectReturnModal").style.display = "flex";
}

function closeInspectReturnModal() {
  $("inspectReturnModal").style.display = "none";
}

async function submitReturnApproval() {
  const id = $("inspectReturnId").value;
  const status = $("inspectStatus").value;
  const condition = $("inspectCondition").value;
  const notes = $("inspectNotes").value.trim();

  try {
    await request(`/returns/${id}/status`, {
      method: "PATCH",
      body: JSON.stringify({ status, condition, notes })
    });
    closeInspectReturnModal();
    showMessage(status === "Approved" ? "Return inspected and approved." : "Return request rejected.");
    await loadReturns();
    await loadOptions();
  } catch (e) {
    showMessage(e.message, true);
  }
}

async function addMaintenance() {
  try {
    const assetId = $('maintenanceAsset').value;
    const assetText = $('maintenanceAsset').selectedOptions[0]?.textContent || '';
    const date = $('maintenanceDate').value;
    const status = $('maintenanceStatus').value;
    const notes = $('maintenanceNotes').value;
    const technician = $('maintenanceTechnician').value.trim();
    const cost = parseFloat($('maintenanceCost').value) || 0;
    const resolution = $('maintenanceResolution').value.trim();

    await request("/maintenance", {
      method: "POST",
      body: JSON.stringify({ assetId, assetName: assetText, date, status, notes, technician, cost, resolution })
    });
    
    $('maintenanceDate').value = '';
    $('maintenanceNotes').value = '';
    $('maintenanceTechnician').value = '';
    $('maintenanceCost').value = '';
    $('maintenanceResolution').value = '';
    
    await loadMaintenance(); await loadOptions(); showMessage("Maintenance saved.");
  } catch (e) { showMessage(e.message, true); }
}

async function loadMaintenance() {
  if (!$('maintenanceTable')) return;
  const isUserAdmin = isAdmin();
  const items = await request("/maintenance");
  window.allMaintenance = items;

  const header = document.querySelector(".maintenance-action-header");
  if (header) {
    header.style.display = isUserAdmin ? "" : "none";
  }

  if (!items.length) {
    $('maintenanceTable').innerHTML = emptyRow(isUserAdmin ? 8 : 7, 'No maintenance records yet.');
    return;
  }
  
  $('maintenanceTable').innerHTML = items.map(m => {
    let actionButtons = "";
    if (isUserAdmin) {
      actionButtons = `
        <button class="info" onclick="openUpdateMaintenanceModal('${m._id}')" style="padding: 8px 16px; font-size: 13px; margin-right: 8px;">Edit</button>
        <button class="danger" onclick="deleteItem('maintenance','${m._id}',loadMaintenance)" style="padding: 8px 16px; font-size: 13px;">Delete</button>
      `;
    }
    return `<tr>
      <td>${escapeHtml(m.assetName)}</td>
      <td>${escapeHtml(m.date)}</td>
      <td>${statusBadge(m.status)}</td>
      <td>${escapeHtml(m.notes || "")}</td>
      <td>${escapeHtml(m.technician || "")}</td>
      <td>${m.cost !== undefined && m.cost !== null ? '$' + parseFloat(m.cost).toFixed(2) : '-'}</td>
      <td>${escapeHtml(m.resolution || "")}</td>
      ${isUserAdmin ? `<td>${actionButtons}</td>` : ""}
    </tr>`;
  }).join("");
}

function openUpdateMaintenanceModal(id) {
  const m = (window.allMaintenance || []).find(x => x._id === id);
  if (!m) return showMessage("Maintenance record not found", true);

  $("editMaintenanceId").value = m._id;
  $("editMaintenanceDate").value = m.date || "";
  $("editMaintenanceStatus").value = m.status || "Scheduled";
  $("editMaintenanceTechnician").value = m.technician || "";
  $("editMaintenanceCost").value = m.cost !== undefined && m.cost !== null ? m.cost : "";
  $("editMaintenanceNotes").value = m.notes || "";
  $("editMaintenanceResolution").value = m.resolution || "";

  $("updateMaintenanceModal").style.display = "flex";
}

function closeUpdateMaintenanceModal() {
  $("updateMaintenanceModal").style.display = "none";
}

async function saveMaintenanceUpdate() {
  const id = $("editMaintenanceId").value;
  const date = $("editMaintenanceDate").value;
  const status = $("editMaintenanceStatus").value;
  const technician = $("editMaintenanceTechnician").value.trim();
  const cost = parseFloat($("editMaintenanceCost").value) || 0;
  const notes = $("editMaintenanceNotes").value.trim();
  const resolution = $("editMaintenanceResolution").value.trim();

  try {
    await request(`/maintenance/${id}`, {
      method: "PUT",
      body: JSON.stringify({ date, status, technician, cost, notes, resolution })
    });
    closeUpdateMaintenanceModal();
    showMessage("Maintenance record updated successfully.");
    await loadMaintenance();
    await loadOptions();
  } catch (e) {
    showMessage(e.message, true);
  }
}

// Track chart instances to prevent memory leaks
let statusChartInstance = null;
let deptChartInstance = null;

async function loadDashboard() {
  if (!$('dashboardAssets')) return;
  const d = await request("/dashboard");
  const level = d.roleLevel || getRoleLevel(d.role);
  const isSuperPlus = level >= 3;

  // Personalized greeting
  if ($('greetingMessage')) $('greetingMessage').textContent = d.greeting || 'Dashboard';
  if ($('roleBadgeLabel')) {
    const roleClass = `role-${(d.role || 'user').toLowerCase()}`;
    $('roleBadgeLabel').className = `role-badge ${roleClass}`;
    $('roleBadgeLabel').textContent = getRoleLevelDisplay(d.role);
  }

  // Stat cards — always visible
  $('dashboardAssets').textContent = d.totalAssets;
  if ($('dashboardAvailable')) $('dashboardAvailable').textContent = d.availableAssets;

  // Issued card: Supervisor+ sees system-wide, User/Staff sees own requests
  if (isSuperPlus) {
    $('dashboardIssued').textContent = d.issuedAssets;
  } else {
    const issuedH3 = $("cardIssued")?.querySelector("h3");
    if (issuedH3) issuedH3.textContent = "My Requests";
    $('dashboardIssued').textContent = d.myIssuance;
  }

  // Maintenance card: Supervisor+ sees maintenance count, User/Staff sees own returns
  if (isSuperPlus) {
    $('dashboardMaintenance').textContent = d.maintenanceCount;
  } else {
    const maintH3 = $("cardMaintenance")?.querySelector("h3");
    if (maintH3) maintH3.textContent = "My Returns";
    $('dashboardMaintenance').textContent = d.myReturns;
  }

  // Pending approvals card: only visible for Supervisor+
  if (isSuperPlus && $("cardPending")) {
    $("cardPending").style.display = '';
    $('dashboardPending').textContent = d.pendingTotal || 0;
  }

  // Notifications
  if ($('notificationList')) {
    if (d.notifications && d.notifications.length > 0) {
      $('notificationList').innerHTML = d.notifications.map(n => {
        const time = n.createdAt ? timeAgo(n.createdAt) : '';
        return `<div class="notification-item">
          <div class="notif-icon"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.73 21a2 2 0 0 1-3.46 0"/></svg></div>
          <div class="notif-text">${escapeHtml(n.message)}${time ? `<div class="notif-time">${time}</div>` : ''}</div>
          <button class="btn-dismiss" onclick="dismissNotification('${n._id}', event)">&times;</button>
        </div>`;
      }).join('');

      // Show View All button if more than 5 notifications
      if (d.notifications.length > 5) {
        $('notificationList').classList.add('collapsed');
        if ($('btnViewAllNotifs')) $('btnViewAllNotifs').style.display = '';
      }

      // Toast unread notifications and mark them as read
      const unread = d.notifications.filter(n => !n.read);
      unread.forEach(n => {
        showToast(n.message, mapNotifTypeToToastType(n.type));
        request(`/notifications/${n._id}/read`, { method: "PATCH", body: JSON.stringify({ read: true }) }).catch(e => console.error(e));
      });
    } else {
      $('notificationList').innerHTML = `<div class="empty-state">
        <svg viewBox="0 0 24 24" width="32" height="32" fill="none" stroke="#ccc" stroke-width="1.5"><path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.73 21a2 2 0 0 1-3.46 0"/></svg>
        <p>No notifications to show.</p>
      </div>`;
    }
  }

  // Charts — destroy previous instances to prevent memory leaks
  if ($('statusChart')) {
    try {
      const charts = await request("/dashboard/charts");
      if (statusChartInstance) { statusChartInstance.destroy(); statusChartInstance = null; }
      if (deptChartInstance) { deptChartInstance.destroy(); deptChartInstance = null; }
      statusChartInstance = renderStatusChart(charts.statusDistribution);
      deptChartInstance = renderDeptChart(charts.departmentAssets);
    } catch (e) { console.warn("Charts failed:", e); }
  }

  // Recent Activity table
  if ($('activityTable')) {
    try {
      const activity = await request("/dashboard/activity");
      if (activity.length > 0) {
        $('activityTable').innerHTML = activity.map(a => {
          const typeClass = `type-${(a._type || '').toLowerCase()}`;
          const userName = a.requesterName || a.issuedTo || a.returnedBy || a.technician || '—';
          const assetName = a.assetName || '—';
          const date = a.createdAt ? timeAgo(a.createdAt) : '—';
          return `<tr>
            <td><span class="type-badge ${typeClass}">${escapeHtml(a._type)}</span></td>
            <td>${escapeHtml(assetName)}</td>
            <td>${escapeHtml(userName)}</td>
            <td>${statusBadge(a.status)}</td>
            <td style="color:var(--text-muted);font-size:12px;">${date}</td>
          </tr>`;
        }).join('');
      } else {
        $('activityTable').innerHTML = emptyRow(5, 'No recent transactions.');
      }
    } catch (e) {
      $('activityTable').innerHTML = emptyRow(5, 'Unable to load activity.');
      console.warn("Activity load failed:", e);
    }
  }
}

async function dismissNotification(id, event) {
  if (event) event.stopPropagation();
  try {
    await request(`/notifications/${id}`, { method: "DELETE" });
    const item = event.target.closest('.notification-item');
    if (item) {
      item.style.opacity = '0';
      item.style.transform = 'translateX(20px)';
      setTimeout(() => {
        item.remove();
        const list = $('notificationList');
        if (list && list.querySelectorAll('.notification-item').length === 0) {
          list.innerHTML = `<div class="empty-state">
            <svg viewBox="0 0 24 24" width="32" height="32" fill="none" stroke="#ccc" stroke-width="1.5"><path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.73 21a2 2 0 0 1-3.46 0"/></svg>
            <p>No recent activity to show.</p>
          </div>`;
        }
      }, 350);
    }
  } catch (e) {
    showMessage(e.message, true);
  }
}

function toggleAllNotifications() {
  const list = $('notificationList');
  const btn = $('btnViewAllNotifs');
  if (!list || !btn) return;
  const isCollapsed = list.classList.contains('collapsed');
  if (isCollapsed) {
    list.classList.remove('collapsed');
    btn.textContent = 'Show Less';
  } else {
    list.classList.add('collapsed');
    btn.textContent = 'View All';
  }
}

function showToast(message, type = 'info') {
  const container = $('toastContainer');
  if (!container) return;
  const toast = document.createElement('div');
  toast.className = `toast ${type}`;
  toast.innerHTML = `
    <div class="toast-body">${escapeHtml(message)}</div>
    <button class="toast-close" onclick="this.parentElement.classList.add('hide'); setTimeout(() => this.parentElement.remove(), 300)">&times;</button>
  `;
  container.appendChild(toast);
  setTimeout(() => {
    toast.classList.add('hide');
    setTimeout(() => toast.remove(), 300);
  }, 4000);
}

function mapNotifTypeToToastType(type) {
  const t = String(type || '').toLowerCase();
  if (t === 'error' || t === 'danger') return 'error';
  if (t === 'warning') return 'warning';
  if (t === 'success' || t === 'issuance' || t === 'return' || t === 'maintenance') return 'success';
  return 'info';
}

function timeAgo(dateStr) {
  const now = Date.now();
  const then = new Date(dateStr).getTime();
  const seconds = Math.floor((now - then) / 1000);
  if (seconds < 60) return 'Just now';
  if (seconds < 3600) return `${Math.floor(seconds / 60)}m ago`;
  if (seconds < 86400) return `${Math.floor(seconds / 3600)}h ago`;
  if (seconds < 2592000) return `${Math.floor(seconds / 86400)}d ago`;
  return new Date(dateStr).toLocaleDateString();
}

const CHART_COLORS = {
  'Available': '#34d399',
  'Issued': '#60a5fa',
  'Maintenance': '#fbbf24',
  'Retired': '#a1a1aa',
  'In Progress': '#fb923c',
  'Pending': '#f59e0b',
  'Completed': '#94a3b8'
};
const DEPT_COLORS = ['#2563eb', '#7c3aed', '#ec4899', '#f59e0b', '#10b981', '#06b6d4', '#6366f1', '#f43f5e'];

function renderStatusChart(data) {
  if (!data || !data.length) return null;
  const ctx = $('statusChart').getContext('2d');
  return new Chart(ctx, {
    type: 'doughnut',
    data: {
      labels: data.map(d => d.status),
      datasets: [{
        data: data.map(d => d.count),
        backgroundColor: data.map(d => CHART_COLORS[d.status] || '#d4d4d8'),
        borderWidth: 0,
        hoverOffset: 6
      }]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      cutout: '65%',
      plugins: {
        legend: { position: 'bottom', labels: { padding: 16, usePointStyle: true, pointStyleWidth: 10, font: { size: 12, family: "'Inter', sans-serif" } } }
      }
    }
  });
}

function renderDeptChart(data) {
  if (!data || !data.length) return null;
  const ctx = $('deptChart').getContext('2d');
  return new Chart(ctx, {
    type: 'bar',
    data: {
      labels: data.map(d => d.department),
      datasets: [{
        label: 'Assets',
        data: data.map(d => d.count),
        backgroundColor: data.map((_, i) => DEPT_COLORS[i % DEPT_COLORS.length]),
        borderRadius: 6,
        borderSkipped: false,
        barPercentage: 0.6
      }]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: { legend: { display: false } },
      scales: {
        y: { beginAtZero: true, ticks: { stepSize: 1, font: { size: 11, family: "'Inter', sans-serif" } }, grid: { color: 'rgba(0,0,0,0.04)' } },
        x: { ticks: { font: { size: 11, family: "'Inter', sans-serif" } }, grid: { display: false } }
      }
    }
  });
}
async function generateReports() {
  if (!$('totalUsers')) return;
  const user = currentUser();
  if (!user || getRoleLevel(user.role) < 4) return;
  const r = await request("/reports");
  $('totalUsers').textContent = r.users;
  $('totalDepartments').textContent = r.departments;
  $('totalAssets').textContent = r.assets;
  $('totalIssuance').textContent = r.issuance;
  $('totalReturns').textContent = r.returns;
  $('totalMaintenance').textContent = r.maintenance;
  if ($('totalMaintenanceCost')) $('totalMaintenanceCost').textContent = '$' + parseFloat(r.totalMaintenanceCost || 0).toFixed(2);
  if ($('avgMaintenanceCost')) $('avgMaintenanceCost').textContent = '$' + parseFloat(r.averageMaintenanceCost || 0).toFixed(2);
  if ($('statusReport')) $('statusReport').innerHTML = r.statusSummary.map(s => `<tr><td>${statusBadge(s._id || 'No Status')}</td><td>${s.count}</td></tr>`).join("");

  // Render charts on reports page
  if ($('reportStatusChart')) {
    try {
      const charts = await request("/dashboard/charts");
      renderReportStatusChart(charts.statusDistribution);
      renderReportDeptChart(charts.departmentAssets);
    } catch (e) { console.warn("Report charts failed:", e); }
  }

  // Populate department filter once
  if ($('reportTypeFilter')) {
    if ($('reportDeptFilter').options.length <= 1) {
      try {
        const depts = await request("/departments");
        $('reportDeptFilter').innerHTML = '<option value="">All Departments</option>' + depts.map(d => `<option value="${escapeHtml(d.name)}">${escapeHtml(d.name)}</option>`).join("");
      } catch (e) { console.warn("Failed to load departments for report filter:", e); }
    }
    // Set initial view state
    onReportTypeChange();
  }
}

function onReportTypeChange() {
  const type = $('reportTypeFilter').value;
  const statusFilter = $('reportStatusFilter');
  
  if (type === 'summary') {
    $('summaryReportSection').classList.remove('hidden');
    $('reportPreviewSection').classList.add('hidden');
    statusFilter.disabled = true;
    $('reportDeptFilter').disabled = true;
    $('reportStartDateFilter').disabled = true;
    $('reportEndDateFilter').disabled = true;
  } else {
    $('summaryReportSection').classList.add('hidden');
    $('reportPreviewSection').classList.remove('hidden');
    statusFilter.disabled = false;
    $('reportDeptFilter').disabled = false;
    $('reportStartDateFilter').disabled = false;
    $('reportEndDateFilter').disabled = false;
    
    let options = '<option value="">All Statuses</option>';
    if (type === 'assets') {
      options += `
        <option value="Available">Available</option>
        <option value="Issued">Issued</option>
        <option value="Maintenance">Maintenance</option>
        <option value="Retired">Retired</option>
      `;
    } else if (type === 'issuance' || type === 'returns') {
      options += `
        <option value="Pending">Pending</option>
        <option value="Approved">Approved</option>
        <option value="Rejected">Rejected</option>
      `;
    } else if (type === 'maintenance') {
      options += `
        <option value="Scheduled">Scheduled</option>
        <option value="In Progress">In Progress</option>
        <option value="Completed">Completed</option>
      `;
    }
    statusFilter.innerHTML = options;
    loadReportPreview();
  }
}

async function loadReportPreview() {
  const type = $('reportTypeFilter').value;
  if (type === 'summary') return;
  
  const dept = $('reportDeptFilter').value;
  const status = $('reportStatusFilter').value;
  const startDate = $('reportStartDateFilter').value;
  const endDate = $('reportEndDateFilter').value;
  
  const typeTitles = {
    assets: "Inventory (Assets) Report Preview",
    issuance: "Asset Issuance Logs Preview",
    returns: "Asset Return Logs Preview",
    maintenance: "Asset Maintenance Logs Preview"
  };
  $('previewTitle').textContent = typeTitles[type] || "Report Preview";
  
  let url = `/reports/data?type=${type}`;
  if (dept) url += `&department=${encodeURIComponent(dept)}`;
  if (status) url += `&status=${encodeURIComponent(status)}`;
  if (startDate) url += `&startDate=${startDate}`;
  if (endDate) url += `&endDate=${endDate}`;
  
  try {
    const data = await request(url);
    $('previewCount').textContent = `${data.length} records`;
    
    const header = $('reportPreviewHeader');
    const body = $('reportPreviewBody');
    const banner = $('maintenanceMetricsBanner');
    
    if (type === 'maintenance') {
      banner.classList.remove('hidden');
      const totalCost = data.reduce((sum, item) => sum + (Number(item.cost) || 0), 0);
      const avgCost = data.length > 0 ? (totalCost / data.length) : 0;
      $('filteredTotalCost').textContent = '$' + totalCost.toFixed(2);
      $('filteredAvgCost').textContent = '$' + avgCost.toFixed(2);
    } else {
      banner.classList.add('hidden');
    }
    
    let headHtml = '';
    let bodyHtml = '';
    
    if (type === 'assets') {
      headHtml = '<tr><th>Asset Name</th><th>Category</th><th>Serial Number</th><th>Department</th><th>Status</th><th>Registered Date</th></tr>';
      bodyHtml = data.length ? data.map(item => `
        <tr>
          <td>${escapeHtml(item.name)}</td>
          <td>${escapeHtml(item.category)}</td>
          <td>${escapeHtml(item.serial)}</td>
          <td>${escapeHtml(item.department)}</td>
          <td>${statusBadge(item.status)}</td>
          <td>${item.createdAt ? new Date(item.createdAt).toLocaleDateString() : 'N/A'}</td>
        </tr>
      `).join('') : emptyRow(6);
    } else if (type === 'issuance') {
      headHtml = '<tr><th>Asset Name</th><th>Serial Number</th><th>Issued To</th><th>Requester</th><th>Record Type</th><th>Status</th><th>Date</th></tr>';
      bodyHtml = data.length ? data.map(item => `
        <tr>
          <td>${escapeHtml(item.assetName)}</td>
          <td>${escapeHtml(item.serial)}</td>
          <td>${escapeHtml(item.issuedTo)}</td>
          <td>${escapeHtml(item.requesterName)}</td>
          <td>${escapeHtml(item.recordType)}</td>
          <td>${statusBadge(item.status)}</td>
          <td>${escapeHtml(item.date || (item.createdAt ? new Date(item.createdAt).toLocaleDateString() : 'N/A'))}</td>
        </tr>
      `).join('') : emptyRow(7);
    } else if (type === 'returns') {
      headHtml = '<tr><th>Asset Name</th><th>Returned By</th><th>Requester</th><th>Condition</th><th>Status</th><th>Return Date</th></tr>';
      bodyHtml = data.length ? data.map(item => `
        <tr>
          <td>${escapeHtml(item.assetName)}</td>
          <td>${escapeHtml(item.returnedBy)}</td>
          <td>${escapeHtml(item.requesterName)}</td>
          <td>${escapeHtml(item.condition)}</td>
          <td>${statusBadge(item.status)}</td>
          <td>${escapeHtml(item.date || (item.createdAt ? new Date(item.createdAt).toLocaleDateString() : 'N/A'))}</td>
        </tr>
      `).join('') : emptyRow(6);
    } else if (type === 'maintenance') {
      headHtml = '<tr><th>Asset Name</th><th>Serial Number</th><th>Technician</th><th>Cost</th><th>Status</th><th>Date</th></tr>';
      bodyHtml = data.length ? data.map(item => `
        <tr>
          <td>${escapeHtml(item.assetName)}</td>
          <td>${escapeHtml(item.serial)}</td>
          <td>${escapeHtml(item.technician || 'N/A')}</td>
          <td>$${parseFloat(item.cost || 0).toFixed(2)}</td>
          <td>${statusBadge(item.status)}</td>
          <td>${escapeHtml(item.date || (item.createdAt ? new Date(item.createdAt).toLocaleDateString() : 'N/A'))}</td>
        </tr>
      `).join('') : emptyRow(6);
    }
    
    header.innerHTML = headHtml;
    body.innerHTML = bodyHtml;
    
    window.currentReportPreviewData = data;
  } catch (e) {
    showMessage('Failed to load report preview: ' + e.message, true);
  }
}

function clearReportFilters() {
  $('reportDeptFilter').value = '';
  $('reportStatusFilter').value = '';
  $('reportStartDateFilter').value = '';
  $('reportEndDateFilter').value = '';
  loadReportPreview();
}

let reportChartInstances = {};
function renderReportStatusChart(data) {
  if (!data || !data.length) return;
  if (reportChartInstances.status) reportChartInstances.status.destroy();
  const ctx = $('reportStatusChart').getContext('2d');
  reportChartInstances.status = new Chart(ctx, {
    type: 'doughnut',
    data: {
      labels: data.map(d => d.status),
      datasets: [{ data: data.map(d => d.count), backgroundColor: data.map(d => CHART_COLORS[d.status] || '#d4d4d8'), borderWidth: 0, hoverOffset: 6 }]
    },
    options: { responsive: true, maintainAspectRatio: false, cutout: '65%', plugins: { legend: { position: 'bottom', labels: { padding: 16, usePointStyle: true, font: { size: 12, family: "'Inter', sans-serif" } } } } }
  });
}
function renderReportDeptChart(data) {
  if (!data || !data.length) return;
  if (reportChartInstances.dept) reportChartInstances.dept.destroy();
  const ctx = $('reportDeptChart').getContext('2d');
  reportChartInstances.dept = new Chart(ctx, {
    type: 'bar',
    data: {
      labels: data.map(d => d.department),
      datasets: [{ label: 'Assets', data: data.map(d => d.count), backgroundColor: data.map((_, i) => DEPT_COLORS[i % DEPT_COLORS.length]), borderRadius: 6, borderSkipped: false, barPercentage: 0.6 }]
    },
    options: { responsive: true, maintainAspectRatio: false, plugins: { legend: { display: false } }, scales: { y: { beginAtZero: true, ticks: { stepSize: 1 }, grid: { color: 'rgba(0,0,0,0.04)' } }, x: { grid: { display: false } } } }
  });
}

async function downloadPdfReport() {
  try {
    const { jsPDF } = window.jspdf;
    const doc = new jsPDF();
    const now = new Date();
    const dateStr = now.toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' });
    const timeStr = now.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' });

    // Header
    doc.setFillColor(17, 17, 17);
    doc.rect(0, 0, 210, 32, 'F');
    doc.setTextColor(255, 255, 255);
    doc.setFontSize(18);
    doc.setFont('helvetica', 'bold');
    doc.text('AIMS', 14, 16);
    doc.setFontSize(9);
    doc.setFont('helvetica', 'normal');
    doc.text('Asset & Inventory Management System', 14, 24);
    doc.text(`Generated: ${dateStr} at ${timeStr}`, 196, 16, { align: 'right' });
    const user = currentUser();
    doc.text(`By: ${user?.name || 'Admin'}`, 196, 24, { align: 'right' });

    const reportType = $('reportTypeFilter')?.value || 'summary';

    if (reportType === 'summary') {
      doc.setTextColor(26, 26, 26);
      doc.setFontSize(14);
      doc.setFont('helvetica', 'bold');
      doc.text('System Summary', 14, 44);

      const summaryData = [
        ['Total Users', $('totalUsers')?.textContent || '0'],
        ['Departments', $('totalDepartments')?.textContent || '0'],
        ['Total Assets', $('totalAssets')?.textContent || '0'],
        ['Issuance Records', $('totalIssuance')?.textContent || '0'],
        ['Return Records', $('totalReturns')?.textContent || '0'],
        ['Maintenance Records', $('totalMaintenance')?.textContent || '0'],
        ['Total Maintenance Cost', $('totalMaintenanceCost')?.textContent || '$0.00'],
        ['Average Repair Cost', $('avgMaintenanceCost')?.textContent || '$0.00']
      ];

      doc.autoTable({
        startY: 48,
        head: [['Metric', 'Count']],
        body: summaryData,
        theme: 'grid',
        headStyles: { fillColor: [37, 99, 235], textColor: 255, fontSize: 10, fontStyle: 'bold' },
        bodyStyles: { fontSize: 10 },
        alternateRowStyles: { fillColor: [245, 245, 247] },
        margin: { left: 14, right: 14 }
      });

      const statusRows = [];
      document.querySelectorAll('#statusReport tr').forEach(row => {
        const cells = row.querySelectorAll('td');
        if (cells.length >= 2) {
          statusRows.push([cells[0].textContent.trim(), cells[1].textContent.trim()]);
        }
      });

      if (statusRows.length) {
        const afterSummary = doc.lastAutoTable.finalY + 12;
        doc.setFontSize(14);
        doc.setFont('helvetica', 'bold');
        doc.text('Asset Status Breakdown', 14, afterSummary);

        doc.autoTable({
          startY: afterSummary + 4,
          head: [['Status', 'Count']],
          body: statusRows,
          theme: 'grid',
          headStyles: { fillColor: [37, 99, 235], textColor: 255, fontSize: 10, fontStyle: 'bold' },
          bodyStyles: { fontSize: 10 },
          alternateRowStyles: { fillColor: [245, 245, 247] },
          margin: { left: 14, right: 14 }
        });
      }

      if (reportChartInstances.status) {
        const afterTable = doc.lastAutoTable.finalY + 12;
        if (afterTable > 200) doc.addPage();
        const chartY = afterTable > 200 ? 20 : afterTable;
        doc.setFontSize(14);
        doc.setFont('helvetica', 'bold');
        doc.text('Charts', 14, chartY);
        const statusImg = $('reportStatusChart').toDataURL('image/png');
        doc.addImage(statusImg, 'PNG', 14, chartY + 6, 85, 70);
        if (reportChartInstances.dept) {
          const deptImg = $('reportDeptChart').toDataURL('image/png');
          doc.addImage(deptImg, 'PNG', 108, chartY + 6, 85, 70);
        }
      }
    } else {
      const data = window.currentReportPreviewData || [];
      const dept = $('reportDeptFilter').value || 'All Departments';
      const status = $('reportStatusFilter').value || 'All Statuses';
      const startDate = $('reportStartDateFilter').value || '';
      const endDate = $('reportEndDateFilter').value || '';
      
      const typeTitles = {
        assets: "Inventory (Assets) Report",
        issuance: "Asset Issuance Logs",
        returns: "Asset Return Logs",
        maintenance: "Asset Maintenance Logs"
      };
      const titleText = typeTitles[reportType] || "Filtered Report";
      
      doc.setTextColor(26, 26, 26);
      doc.setFontSize(14);
      doc.setFont('helvetica', 'bold');
      doc.text(titleText, 14, 44);
      
      doc.setFontSize(9);
      doc.setFont('helvetica', 'normal');
      doc.setTextColor(100);
      
      let filterDesc = `Department: ${dept} | Status: ${status}`;
      if (startDate || endDate) {
        filterDesc += ` | Date Range: ${startDate || 'Start'} to ${endDate || 'End'}`;
      }
      doc.text(filterDesc, 14, 50);
      
      let head = [];
      let body = [];
      let foot = null;
      
      if (reportType === 'assets') {
        head = [['Asset Name', 'Category', 'Serial Number', 'Department', 'Status', 'Registered Date']];
        body = data.map(item => [
          item.name || '',
          item.category || '',
          item.serial || '',
          item.department || '',
          item.status || '',
          item.createdAt ? new Date(item.createdAt).toLocaleDateString() : 'N/A'
        ]);
      } else if (reportType === 'issuance') {
        head = [['Asset Name', 'Serial Number', 'Issued To', 'Requester', 'Type', 'Status', 'Date']];
        body = data.map(item => [
          item.assetName || '',
          item.serial || '',
          item.issuedTo || '',
          item.requesterName || '',
          item.recordType || '',
          item.status || '',
          item.date || (item.createdAt ? new Date(item.createdAt).toLocaleDateString() : 'N/A')
        ]);
      } else if (reportType === 'returns') {
        head = [['Asset Name', 'Returned By', 'Requester', 'Condition', 'Status', 'Return Date']];
        body = data.map(item => [
          item.assetName || '',
          item.returnedBy || '',
          item.requesterName || '',
          item.condition || '',
          item.status || '',
          item.date || (item.createdAt ? new Date(item.createdAt).toLocaleDateString() : 'N/A')
        ]);
      } else if (reportType === 'maintenance') {
        head = [['Asset Name', 'Serial Number', 'Technician', 'Cost', 'Status', 'Date']];
        body = data.map(item => [
          item.assetName || '',
          item.serial || '',
          item.technician || 'N/A',
          '$' + parseFloat(item.cost || 0).toFixed(2),
          item.status || '',
          item.date || (item.createdAt ? new Date(item.createdAt).toLocaleDateString() : 'N/A')
        ]);
        
        const totalCost = data.reduce((sum, item) => sum + (Number(item.cost) || 0), 0);
        const avgCost = data.length > 0 ? (totalCost / data.length) : 0;
        foot = [
          ['Total Cost', '', '', '$' + totalCost.toFixed(2), '', ''],
          ['Average Cost', '', '', '$' + avgCost.toFixed(2), '', '']
        ];
      }
      
      doc.autoTable({
        startY: 54,
        head: head,
        body: body,
        foot: foot,
        theme: 'grid',
        headStyles: { fillColor: [37, 99, 235], textColor: 255, fontSize: 9, fontStyle: 'bold' },
        bodyStyles: { fontSize: 9 },
        footStyles: { fillColor: [240, 240, 242], textColor: 26, fontSize: 9, fontStyle: 'bold' },
        alternateRowStyles: { fillColor: [245, 245, 247] },
        margin: { left: 14, right: 14 }
      });
    }

    const pageCount = doc.internal.getNumberOfPages();
    for (let i = 1; i <= pageCount; i++) {
      doc.setPage(i);
      doc.setFontSize(8);
      doc.setTextColor(150);
      doc.text(`AIMS Report — Page ${i} of ${pageCount}`, 105, 290, { align: 'center' });
    }

    doc.save(`AIMS_Report_${now.toISOString().slice(0,10)}.pdf`);
    showMessage('PDF report downloaded successfully.');
  } catch (e) {
    showMessage('Failed to generate PDF: ' + e.message, true);
  }
}

async function loadAudit() {
  if (!$('auditTable')) return;
  const user = currentUser();
  if (!user || getRoleLevel(user.role) < 5) return;
  
  const module = $('auditModuleFilter')?.value || '';
  const userName = $('auditSearchInput')?.value || '';
  const startDate = $('auditStartDateFilter')?.value || '';
  const endDate = $('auditEndDateFilter')?.value || '';
  
  let url = '/audit?';
  const params = [];
  if (module) params.push(`module=${encodeURIComponent(module)}`);
  if (userName) params.push(`userName=${encodeURIComponent(userName)}`);
  if (startDate) params.push(`startDate=${startDate}`);
  if (endDate) params.push(`endDate=${endDate}`);
  url += params.join('&');
  
  try {
    const logs = await request(url);
    $('auditTable').innerHTML = logs.length ? logs.map(l => `
      <tr>
        <td>${new Date(l.createdAt).toLocaleString()}</td>
        <td>
          <strong>${escapeHtml(l.userName)}</strong><br>
          <span style="font-size:11px;color:#888;">${escapeHtml(l.userEmail)}</span>
        </td>
        <td>${statusBadge(l.role)}</td>
        <td><span class="badge" style="background:#f1f5f9;color:#475569;border-color:#cbd5e1;">${escapeHtml(l.module)}</span></td>
        <td>${escapeHtml(l.action)}</td>
      </tr>
    `).join("") : emptyRow(5, 'No matching audit logs found.');
  } catch (e) {
    showMessage('Failed to load audit logs: ' + e.message, true);
  }
}

function clearAuditFilters() {
  if ($('auditModuleFilter')) $('auditModuleFilter').value = '';
  if ($('auditSearchInput')) $('auditSearchInput').value = '';
  if ($('auditStartDateFilter')) $('auditStartDateFilter').value = '';
  if ($('auditEndDateFilter')) $('auditEndDateFilter').value = '';
  loadAudit();
}
async function deleteItem(route, id, callback) {
  if (!isAdmin() && route !== 'returns') return showMessage("Only Admin can delete records.", true);
  if (!confirm(route === 'returns' && !isAdmin() ? "Cancel this return request?" : "Delete this record?")) return;
  try {
    await request(`/${route}/${id}`, { method: "DELETE" });
    await callback();
    showMessage(route === 'returns' && !isAdmin() ? "Return request cancelled." : "Record deleted.");
  } catch (e) {
    showMessage(e.message, true);
  }
}

async function verifySession() {
  const publicPage = location.pathname.endsWith("/") || location.pathname.endsWith("index.html");
  if (publicPage) return;
  
  try {
    const data = await request("/auth/status");
    localStorage.setItem("aimsUser", JSON.stringify(data.user));
  } catch (err) {
    localStorage.removeItem("aimsUser");
    location.href = "index.html";
  }
}

// ========== INACTIVITY AUTO-LOGOUT SERVICE ==========
let inactivityTimer;
let countdownTimer;
const INACTIVITY_LIMIT = 14 * 60 * 1000; // 14 minutes before warning
const COUNTDOWN_LIMIT = 60 * 1000; // 60 seconds warning countdown

function initInactivityTimer() {
  const publicPage = location.pathname.endsWith("/") || location.pathname.endsWith("index.html");
  if (publicPage || !currentUser()) return;

  resetInactivityTimer();

  const events = ['mousemove', 'keydown', 'mousedown', 'click', 'scroll', 'touchstart'];
  events.forEach(evt => {
    document.addEventListener(evt, resetInactivityTimer, { passive: true });
  });
}

function resetInactivityTimer() {
  clearTimeout(inactivityTimer);
  clearInterval(countdownTimer);
  
  const modal = $("inactivityWarningModal");
  if (modal) modal.style.display = "none";

  inactivityTimer = setTimeout(showInactivityWarning, INACTIVITY_LIMIT);
}

function showInactivityWarning() {
  let modal = $("inactivityWarningModal");
  if (!modal) {
    modal = document.createElement("div");
    modal.id = "inactivityWarningModal";
    modal.style.cssText = `
      position: fixed;
      inset: 0;
      z-index: 9999;
      background: rgba(0,0,0,0.5);
      backdrop-filter: blur(8px);
      display: flex;
      align-items: center;
      justify-content: center;
    `;
    modal.innerHTML = `
      <div style="background: rgba(255,255,255,0.95); backdrop-filter: blur(20px); border-radius: 16px; padding: 32px; max-width: 400px; width: 90%; text-align: center; box-shadow: 0 20px 60px rgba(0,0,0,0.15); border: 1px solid rgba(0,0,0,0.08);">
        <div style="width: 48px; height: 48px; background: #fffbeb; border-radius: 50%; display: flex; align-items: center; justify-content: center; margin: 0 auto 16px; border: 1px solid #fde68a;">
          <svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="#d97706" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
            <circle cx="12" cy="12" r="10"></circle>
            <line x1="12" y1="8" x2="12" y2="12"></line>
            <line x1="12" y1="16" x2="12.01" y2="16"></line>
          </svg>
        </div>
        <h3 style="font-size: 18px; font-weight: 700; margin: 0 0 8px; color: #1a1a1a; font-family: 'Inter', sans-serif;">Session Timeout Warning</h3>
        <p style="font-size: 14px; color: #666; margin: 0 0 24px; line-height: 1.5; font-family: 'Inter', sans-serif;">You have been inactive for a while. You will be logged out in <strong id="inactivityCountdown">60</strong> seconds.</p>
        <button id="extendSessionBtn" class="success" style="width: 100%; padding: 12px; font-weight: 600; border-radius: 10px; cursor: pointer;">Keep Me Signed In</button>
      </div>
    `;
    document.body.appendChild(modal);
    $("extendSessionBtn").addEventListener("click", () => {
      resetInactivityTimer();
    });
  }

  modal.style.display = "flex";

  let timeLeft = 60;
  $("inactivityCountdown").textContent = timeLeft;

  countdownTimer = setInterval(() => {
    timeLeft--;
    $("inactivityCountdown").textContent = timeLeft;
    if (timeLeft <= 0) {
      clearInterval(countdownTimer);
      triggerAutoLogout();
    }
  }, 1000);
}

async function triggerAutoLogout() {
  try {
    const modal = $("inactivityWarningModal");
    if (modal) modal.style.display = "none";
    await request("/auth/logout", { method: "POST" });
  } catch(e) {}
  
  localStorage.removeItem("aimsUser");
  location.href = "index.html?reason=inactivity";
}

// ========== PASSWORD STRENGTH FEEDBACK ==========
function checkPasswordStrength(password) {
  if (!password) return { label: "", color: "" };
  if (password.length < 8) return { label: "Too short (min 8 chars)", color: "#ef4444" };
  const hasUppercase = /[A-Z]/.test(password);
  const hasLowercase = /[a-z]/.test(password);
  const hasNumber = /[0-9]/.test(password);
  
  let score = 0;
  if (hasUppercase) score++;
  if (hasLowercase) score++;
  if (hasNumber) score++;
  
  if (score < 3) {
    return { label: "Weak (requires upper, lower, & number)", color: "#f59e0b" };
  }
  return { label: "Strong", color: "#10b981" };
}

function initPasswordStrengthListener() {
  const newPassInput = $('newPassword');
  const strengthDiv = $('passwordStrengthFeedback');
  if (newPassInput && strengthDiv) {
    newPassInput.addEventListener('input', () => {
      const val = newPassInput.value;
      if (!val) {
        strengthDiv.style.display = 'none';
        return;
      }
      const res = checkPasswordStrength(val);
      strengthDiv.style.display = 'block';
      strengthDiv.textContent = res.label;
      strengthDiv.style.color = res.color;
    });
  }

  const userPassInput = $('userPassword');
  const userStrengthDiv = $('userPasswordStrengthFeedback');
  if (userPassInput && userStrengthDiv) {
    userPassInput.addEventListener('input', () => {
      const val = userPassInput.value;
      if (!val) {
        userStrengthDiv.style.display = 'none';
        return;
      }
      const res = checkPasswordStrength(val);
      userStrengthDiv.style.display = 'block';
      userStrengthDiv.textContent = res.label;
      userStrengthDiv.style.color = res.color;
    });
  }

  const editPassInput = $('editUserPassword');
  const editStrengthDiv = $('editUserPasswordStrengthFeedback');
  if (editPassInput && editStrengthDiv) {
    editPassInput.addEventListener('input', () => {
      const val = editPassInput.value;
      if (!val) {
        editStrengthDiv.style.display = 'none';
        return;
      }
      const res = checkPasswordStrength(val);
      editStrengthDiv.style.display = 'block';
      editStrengthDiv.textContent = res.label;
      editStrengthDiv.style.color = res.color;
    });
  }
}

window.addEventListener("DOMContentLoaded", async () => {
  requireLogin();
  
  // Show inactivity logout message on index.html if redirected
  const urlParams = new URLSearchParams(window.location.search);
  if (urlParams.get("reason") === "inactivity") {
    showMessage("You have been logged out due to inactivity.", true);
  }
  
  await verifySession();
  applyRoleAccess();
  initInactivityTimer();
  initPasswordStrengthListener();
  
  try {
    await loadOptions();
    await Promise.all([loadProfile(), loadUsers(), loadDepartments(), loadAssets(), loadIssuance(), loadReturns(), loadMaintenance(), loadDashboard(), generateReports(), loadAudit()]);
  } catch (e) {
    if (!location.pathname.endsWith("index.html") && location.pathname !== "/") showMessage(e.message, true);
  }
});
