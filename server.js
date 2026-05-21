const express = require("express");
const cors = require("cors");
const path = require("path");
const { MongoClient, ObjectId } = require("mongodb");
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const helmet = require("helmet");
const rateLimit = require("express-rate-limit");
const cookieParser = require("cookie-parser");
require("dotenv").config();

const app = express();
const PORT = process.env.PORT || 5000;
const DB_NAME = process.env.DB_NAME || "AIMS";
const MONGO_URI = process.env.MONGO_URI;
const JWT_SECRET = process.env.JWT_SECRET || "aims-super-secret-key-2026";

if (!MONGO_URI) {
  console.error("Missing MONGO_URI. Create a .env file and add your MongoDB Atlas connection string.");
  process.exit(1);
}

// Security & Middleware Configuration
app.use(helmet({
  contentSecurityPolicy: {
    directives: {
      defaultSrc: ["'self'"],
      scriptSrc: ["'self'", "'unsafe-inline'", "https://cdn.jsdelivr.net", "https://cdnjs.cloudflare.com"],
      scriptSrcAttr: ["'unsafe-inline'"],
      styleSrc: ["'self'", "'unsafe-inline'", "https://fonts.googleapis.com"],
      fontSrc: ["'self'", "https://fonts.gstatic.com"],
      imgSrc: ["'self'", "data:", "https://images.unsplash.com"],
      connectSrc: ["'self'"]
    }
  }
}));

app.use(cors({
  origin: true,
  credentials: true
}));

app.use(cookieParser());
app.use(express.json());
app.use(express.static(path.join(__dirname, "public")));

// Rate Limiters
const globalLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 100, // Limit each IP to 100 requests per windowMs
  message: { message: "Too many requests from this IP. Please try again later." }
});

const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 100, // Limit each IP to 100 attempts per windowMs
  message: { message: "Too many failed login attempts. Please try again after 15 minutes." }
});

app.use("/api/", globalLimiter);

app.use((req, res, next) => {
  console.log(`[${new Date().toISOString()}] ${req.method} ${req.url}`);
  next();
});

app.param("id", (req, res, next, id) => {
  if (!ObjectId.isValid(id)) {
    return res.status(400).json({ message: "Invalid ID format" });
  }
  next();
});

const client = new MongoClient(MONGO_URI);
let db;

const collections = {
  users: "users",
  departments: "departments",
  assets: "assets",
  issuance: "issuance",
  returns: "returns",
  maintenance: "maintenance",
  audit: "auditLogs",
  notifications: "notifications"
};

const ROLE_LEVELS = { "User": 1, "Staff": 2, "Supervisor": 3, "Manager": 4, "Admin": 5 };

function now() { return new Date().toISOString(); }
function cleanDoc(data) { const copy = { ...data }; delete copy._id; return copy; }
function getLevel(role) { return ROLE_LEVELS[role] || 1; }
function requireLevel(minLevel) {
  return (req, res) => {
    const token = req.cookies.aimsToken;
    if (!token) {
      res.status(401).json({ message: "Access denied. No authentication token provided." });
      return false;
    }
    try {
      const decoded = jwt.verify(token, JWT_SECRET);
      req.user = decoded; // Attach verified user to request
      if (getLevel(req.user.role) < minLevel) {
        const minRole = Object.keys(ROLE_LEVELS).find(k => ROLE_LEVELS[k] === minLevel);
        res.status(403).json({ message: `Access denied. Requires Level ${minLevel} (${minRole} or higher).` });
        return false;
      }
      return true;
    } catch (err) {
      res.status(403).json({ message: "Invalid or expired authentication token. Please log in again." });
      return false;
    }
  };
}

function getUserFromRequest(req) {
  if (req.user) return req.user;
  const token = req.cookies.aimsToken;
  if (token) {
    try { return jwt.verify(token, JWT_SECRET); } catch (e) {}
  }
  return { name: "Guest", email: "guest@aims.local", role: "User" };
}

function requireAdmin(req, res) { return requireLevel(5)(req, res); }

function isAdmin(req) {
  const user = getUserFromRequest(req);
  return user && user.role === "Admin";
}

function normalizeRole(role) {
  const normalized = String(role || "").trim();
  const validRoles = Object.keys(ROLE_LEVELS);
  const found = validRoles.find(r => r.toLowerCase() === normalized.toLowerCase());
  return found || "User";
}

function isPasswordStrong(password) {
  if (password.length < 8) return false;
  const hasUppercase = /[A-Z]/.test(password);
  const hasLowercase = /[a-z]/.test(password);
  const hasNumber = /[0-9]/.test(password);
  return hasUppercase && hasLowercase && hasNumber;
}

function generateStrongPassword() {
  const upper = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";
  const lower = "abcdefghijklmnopqrstuvwxyz";
  const digits = "0123456789";
  const all = upper + lower + digits;
  let pass = "";
  // Ensure at least one of each to guarantee strength
  pass += upper[Math.floor(Math.random() * upper.length)];
  pass += lower[Math.floor(Math.random() * lower.length)];
  pass += digits[Math.floor(Math.random() * digits.length)];
  // Add remaining 5 characters
  for (let i = 0; i < 5; i++) {
    pass += all[Math.floor(Math.random() * all.length)];
  }
  // Shuffle
  return pass.split("").sort(() => 0.5 - Math.random()).join("");
}

async function logAction(user, module, action) {
  try {
    await db.collection(collections.audit).insertOne({
      userName: user?.name || "System",
      userEmail: user?.email || "system@aims.local",
      role: user?.role || "System",
      module,
      action,
      createdAt: now()
    });
  } catch (error) { console.error("Audit log error:", error.message); }
}
async function addNotification(message, type = "Info", targetEmail = null, minRole = null) {
  await db.collection(collections.notifications).insertOne({ message, type, targetEmail, minRole, read: false, createdAt: now() });
}
function searchQuery(req) {
  const query = {};
  const search = String(req.query.search || "").trim();
  if (search) {
    query.$or = [
      { name: { $regex: search, $options: "i" } },
      { assetName: { $regex: search, $options: "i" } },
      { category: { $regex: search, $options: "i" } },
      { status: { $regex: search, $options: "i" } },
      { department: { $regex: search, $options: "i" } },
      { officer: { $regex: search, $options: "i" } },
      { issuedTo: { $regex: search, $options: "i" } },
      { returnedBy: { $regex: search, $options: "i" } }
    ];
  }
  return query;
}

app.get("/api/health", (req, res) => res.json({ ok: true, message: "AIMS Backend Running", db: DB_NAME }));

app.post("/api/auth/login", loginLimiter, async (req, res) => {
  try {
    const email = String(req.body.email || "").trim().toLowerCase();
    const password = String(req.body.password || "");
    const user = await db.collection(collections.users).findOne({ email });
    if (!user) {
      await logAction({ name: "Guest", email, role: "Guest" }, "Authentication", `Failed login attempt (email not found: ${email})`);
      return res.status(401).json({ message: "Invalid email or password" });
    }

    let isMatch = false;
    const isBcrypt = user.password && (user.password.startsWith("$2a$") || user.password.startsWith("$2b$") || user.password.startsWith("$2y$"));
    
    if (isBcrypt) {
      isMatch = await bcrypt.compare(password, user.password);
    } else {
      isMatch = (password === user.password);
      if (isMatch) {
        // Auto-migrate to bcrypt hash
        try {
          const hashedPassword = await bcrypt.hash(password, 10);
          await db.collection(collections.users).updateOne({ _id: user._id }, { $set: { password: hashedPassword } });
          console.log(`Auto-migrated plain-text password for user ${email} to bcrypt hash.`);
        } catch (e) {
          console.error(`Failed to auto-migrate password for ${email}:`, e.message);
        }
      }
    }

    if (!isMatch) {
      await logAction({ name: user.name, email: user.email, role: user.role }, "Authentication", `Failed login attempt (incorrect password for user ${email})`);
      return res.status(401).json({ message: "Invalid email or password" });
    }

    const safeUser = { _id: user._id, name: user.name, email: user.email, role: user.role, department: user.department };
    await logAction(safeUser, "Authentication", "Logged in");
    const token = jwt.sign(safeUser, JWT_SECRET, { expiresIn: '12h' });
    
    res.cookie("aimsToken", token, {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "strict",
      maxAge: 12 * 60 * 60 * 1000
    });
    
    res.json({ user: safeUser });
  } catch (error) { res.status(500).json({ message: error.message }); }
});

app.post("/api/auth/register", async (req, res) => {
  try {
    const name = String(req.body.name || "").trim();
    const email = String(req.body.email || "").trim().toLowerCase();
    const password = String(req.body.password || "").trim();
    const department = String(req.body.department || "").trim();
    if (!name || !email || !password) return res.status(400).json({ message: "Name, email, and password are required" });
    if (!isPasswordStrong(password)) {
      return res.status(400).json({ message: "Password must be at least 8 characters long and contain at least one uppercase letter, one lowercase letter, and one number." });
    }
    const existing = await db.collection(collections.users).findOne({ email });
    if (existing) return res.status(409).json({ message: "Email is already registered" });
    const hashedPassword = await bcrypt.hash(password, 10);
    const userDoc = { name, email, password: hashedPassword, role: "User", department, createdAt: now(), updatedAt: now() };
    const result = await db.collection(collections.users).insertOne(userDoc);
    const safeUser = { _id: result.insertedId, name, email, role: "User", department };
    await logAction(safeUser, "Authentication", "Registered new user account");
    await addNotification(`New user registered: ${safeUser.name}`, "User", null, "Admin");
    const token = jwt.sign(safeUser, JWT_SECRET, { expiresIn: '12h' });
    
    res.cookie("aimsToken", token, {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "strict",
      maxAge: 12 * 60 * 60 * 1000
    });
    
    res.status(201).json({ user: safeUser });
  } catch (error) { res.status(500).json({ message: error.message }); }
});

app.post("/api/auth/logout", async (req, res) => {
  await logAction(getUserFromRequest(req), "Authentication", "Logged out");
  res.clearCookie("aimsToken");
  res.json({ message: "Logged out" });
});

app.get("/api/auth/status", async (req, res) => {
  try {
    const token = req.cookies.aimsToken;
    if (!token) {
      return res.status(401).json({ message: "No active session." });
    }
    const decoded = jwt.verify(token, JWT_SECRET);
    const user = await db.collection(collections.users).findOne(
      { _id: new ObjectId(decoded._id) },
      { projection: { password: 0, verificationCode: 0 } }
    );
    if (!user) {
      return res.status(404).json({ message: "User account not found." });
    }
    res.json({ user });
  } catch (err) {
    res.status(401).json({ message: "Session expired or invalid." });
  }
});

app.get("/api/profile", async (req, res) => {
  try {
    if (!requireLevel(1)(req, res)) return;
    const requestUser = getUserFromRequest(req);
    const user = await db.collection(collections.users).findOne(
      { email: requestUser.email },
      { projection: { password: 0, verificationCode: 0 } }
    );
    if (!user) return res.status(404).json({ message: "User account not found" });
    res.json(user);
  } catch (error) { res.status(500).json({ message: error.message }); }
});

app.post("/api/profile/request-code", async (req, res) => {
  try {
    if (!requireLevel(1)(req, res)) return;
    const user = getUserFromRequest(req);
    const code = Math.floor(100000 + Math.random() * 900000).toString();
    await db.collection(collections.users).updateOne({ email: user.email }, { $set: { verificationCode: code, codeExpires: now() } });
    console.log(`[SECURITY CODE] ${user.email}: ${code}`);
    res.json({ message: "Verification code sent to your email", code }); // Returning for demo
  } catch (e) { res.status(500).json({ message: e.message }); }
});

app.get("/api/profile/activity", async (req, res) => {
  try {
    if (!requireLevel(1)(req, res)) return;
    const user = getUserFromRequest(req);
    const logs = await db.collection(collections.audit).find({ userEmail: user.email }).sort({ createdAt: -1 }).limit(10).toArray();
    res.json(logs);
  } catch (e) { res.status(500).json({ message: e.message }); }
});

app.put("/api/profile", async (req, res) => {
  try {
    if (!requireLevel(1)(req, res)) return;
    const requestUser = getUserFromRequest(req);
    const { name, currentPassword, newPassword, verificationCode } = req.body;
    
    const user = await db.collection(collections.users).findOne({ email: requestUser.email });
    if (!user) return res.status(404).json({ message: "User account not found" });

    // Validate 2FA Code
    if (user.verificationCode !== verificationCode) {
      return res.status(401).json({ message: "Invalid or expired verification code" });
    }

    // Validate Current Password
    const match = await bcrypt.compare(currentPassword, user.password);
    if (!match) return res.status(401).json({ message: "Invalid current password" });

    const update = { name, updatedAt: now(), verificationCode: null };
    if (newPassword && newPassword.trim()) {
      if (!isPasswordStrong(newPassword)) {
        return res.status(400).json({ message: "New password must be at least 8 characters long and contain at least one uppercase letter, one lowercase letter, and one number." });
      }
      update.password = await bcrypt.hash(newPassword, 10);
    }

    await db.collection(collections.users).updateOne({ _id: user._id }, { $set: update });
    const updated = await db.collection(collections.users).findOne({ _id: user._id }, { projection: { password: 0, verificationCode: 0 } });
    await logAction(updated, "Profile", "Updated account security settings");
    res.json({ message: "Profile updated successfully", user: updated });
  } catch (error) { res.status(500).json({ message: error.message }); }
});

// USERS - Admin only
app.get("/api/users", async (req, res) => {
  try {
    if (!requireAdmin(req, res)) return;
    const users = await db.collection(collections.users).find({}, { projection: { password: 0 } }).sort({ createdAt: -1 }).toArray();
    res.json(users);
  } catch (error) { res.status(500).json({ message: error.message }); }
});

app.post("/api/users", async (req, res) => {
  try {
    if (!requireAdmin(req, res)) return;
    
    let { name, email, password, role, department } = req.body;
    name = String(name || "").trim();
    email = String(email || "").trim().toLowerCase();
    role = normalizeRole(role);
    department = String(department || "").trim();
    
    if (!name || !email) {
      return res.status(400).json({ message: "Name and email are required" });
    }
    
    let finalPassword = password ? String(password).trim() : "";
    let wasAutoGenerated = false;
    if (!finalPassword) {
      finalPassword = generateStrongPassword();
      wasAutoGenerated = true;
    } else {
      if (!isPasswordStrong(finalPassword)) {
        return res.status(400).json({ message: "Password must be at least 8 characters long and contain at least one uppercase letter, one lowercase letter, and one number." });
      }
    }
    
    const existing = await db.collection(collections.users).findOne({ email });
    if (existing) return res.status(409).json({ message: "Email is already registered" });
    
    const hashedPassword = await bcrypt.hash(finalPassword, 10);
    const doc = {
      name,
      email,
      password: hashedPassword,
      role,
      department,
      createdAt: now(),
      updatedAt: now()
    };
    
    const result = await db.collection(collections.users).insertOne(doc);
    const inserted = await db.collection(collections.users).findOne({ _id: result.insertedId }, { projection: { password: 0 } });
    
    await logAction(getUserFromRequest(req), "User Management", `Created ${role} account for ${name} (${email})`);
    res.status(201).json({
      user: inserted,
      generatedPassword: wasAutoGenerated ? finalPassword : null
    });
  } catch (error) { res.status(500).json({ message: error.message }); }
});

app.put("/api/users/:id", async (req, res) => {
  try {
    if (!requireAdmin(req, res)) return;
    
    const userId = req.params.id;
    const requestUser = getUserFromRequest(req);
    
    const userToUpdate = await db.collection(collections.users).findOne({ _id: new ObjectId(userId) });
    if (!userToUpdate) {
      return res.status(404).json({ message: "User not found" });
    }
    
    let { name, email, password, role, department } = req.body;
    name = String(name !== undefined ? name : userToUpdate.name).trim();
    email = String(email !== undefined ? email : userToUpdate.email).trim().toLowerCase();
    department = String(department !== undefined ? department : userToUpdate.department).trim();
    role = role !== undefined ? normalizeRole(role) : userToUpdate.role;
    
    if (!name || !email) {
      return res.status(400).json({ message: "Name and email cannot be empty" });
    }
    
    // Prevent self-demotion
    if (String(requestUser._id) === String(userId) && role !== "Admin") {
      return res.status(400).json({ message: "You cannot demote yourself from Admin." });
    }
    
    // Prevent duplicate emails
    if (email !== userToUpdate.email) {
      const emailConflict = await db.collection(collections.users).findOne({ email });
      if (emailConflict) {
        return res.status(409).json({ message: "Email is already registered to another user" });
      }
    }
    
    const updatedFields = {
      name,
      email,
      role,
      department,
      updatedAt: now()
    };
    
    // Password updates
    if (password && String(password).trim()) {
      const trimmedPass = String(password).trim();
      if (!isPasswordStrong(trimmedPass)) {
        return res.status(400).json({ message: "Password must be at least 8 characters long and contain at least one uppercase letter, one lowercase letter, and one number." });
      }
      updatedFields.password = await bcrypt.hash(trimmedPass, 10);
    }
    
    await db.collection(collections.users).updateOne({ _id: new ObjectId(userId) }, { $set: updatedFields });
    const item = await db.collection(collections.users).findOne({ _id: new ObjectId(userId) }, { projection: { password: 0 } });
    await logAction(getUserFromRequest(req), "User Management", `Updated user account for ${name} (${email})`);
    res.json(item);
  } catch (error) { res.status(500).json({ message: error.message }); }
});

app.delete("/api/users/:id", async (req, res) => {
  try {
    if (!requireAdmin(req, res)) return;
    
    const userId = req.params.id;
    const requestUser = getUserFromRequest(req);
    
    // Prevent self-deletion
    if (String(requestUser._id) === String(userId)) {
      return res.status(400).json({ message: "You cannot delete your own account." });
    }
    
    const userToDelete = await db.collection(collections.users).findOne({ _id: new ObjectId(userId) });
    if (!userToDelete) {
      return res.status(404).json({ message: "User not found" });
    }
    
    await db.collection(collections.users).deleteOne({ _id: new ObjectId(userId) });
    await logAction(getUserFromRequest(req), "User Management", `Deleted user account for ${userToDelete.name} (${userToDelete.email})`);
    res.json({ message: "Deleted successfully" });
  } catch (error) { res.status(500).json({ message: error.message }); }
});

// DEPARTMENTS - Admin only
app.get("/api/departments", async (req, res) => {
  try {
    if (!requireLevel(2)(req, res)) return;
    res.json(await db.collection(collections.departments).find().sort({ createdAt: -1 }).toArray());
  } catch (error) { res.status(500).json({ message: error.message }); }
});
app.post("/api/departments", async (req, res) => {
  try {
    if (!requireLevel(5)(req, res)) return;
    let { name, officer } = req.body;
    name = String(name || "").trim();
    officer = String(officer || "").trim();
    
    if (!name) {
      return res.status(400).json({ message: "Department name is required" });
    }
    
    const existing = await db.collection(collections.departments).findOne({
      name: { $regex: new RegExp("^" + name.replace(/[-\/\\^$*+?.()|[\]{}]/g, '\\$&') + "$", "i") }
    });
    if (existing) {
      return res.status(409).json({ message: "Department with this name already exists" });
    }
    
    const doc = {
      name,
      officer,
      createdAt: now(),
      updatedAt: now()
    };
    
    const result = await db.collection(collections.departments).insertOne(doc);
    await logAction(getUserFromRequest(req), "Department Management", `Created department "${name}" (Officer: "${officer}")`);
    res.status(201).json(await db.collection(collections.departments).findOne({ _id: result.insertedId }));
  } catch (error) { res.status(500).json({ message: error.message }); }
});

app.put("/api/departments/:id", async (req, res) => {
  try {
    if (!requireAdmin(req, res)) return;
    
    const deptId = req.params.id;
    const existingDept = await db.collection(collections.departments).findOne({ _id: new ObjectId(deptId) });
    if (!existingDept) {
      return res.status(404).json({ message: "Department not found" });
    }
    
    let { name, officer } = req.body;
    name = name !== undefined ? String(name).trim() : existingDept.name;
    officer = officer !== undefined ? String(officer).trim() : existingDept.officer;
    
    if (!name) {
      return res.status(400).json({ message: "Department name cannot be empty" });
    }
    
    // Check name collision
    if (name.toLowerCase() !== existingDept.name.toLowerCase()) {
      const collision = await db.collection(collections.departments).findOne({
        _id: { $ne: existingDept._id },
        name: { $regex: new RegExp("^" + name.replace(/[-\/\\^$*+?.()|[\]{}]/g, '\\$&') + "$", "i") }
      });
      if (collision) {
        return res.status(409).json({ message: "Department with this name already exists" });
      }
    }
    
    const oldName = existingDept.name;
    if (name !== oldName) {
      // Cascading updates
      await db.collection(collections.users).updateMany({ department: oldName }, { $set: { department: name } });
      await db.collection(collections.assets).updateMany({ department: oldName }, { $set: { department: name } });
    }
    
    await db.collection(collections.departments).updateOne(
      { _id: new ObjectId(deptId) },
      { $set: { name, officer, updatedAt: now() } }
    );
    
    const updated = await db.collection(collections.departments).findOne({ _id: new ObjectId(deptId) });
    await logAction(getUserFromRequest(req), "Department Management", `Updated department "${oldName}" to "${name}" (Officer: "${officer}")`);
    res.json(updated);
  } catch (error) { res.status(500).json({ message: error.message }); }
});

app.delete("/api/departments/:id", async (req, res) => {
  try {
    if (!requireAdmin(req, res)) return;
    
    const deptId = req.params.id;
    const dept = await db.collection(collections.departments).findOne({ _id: new ObjectId(deptId) });
    if (!dept) {
      return res.status(404).json({ message: "Department not found" });
    }
    
    // Safety check: check users and assets referencing this department name
    const userCount = await db.collection(collections.users).countDocuments({ department: dept.name });
    const assetCount = await db.collection(collections.assets).countDocuments({ department: dept.name });
    
    if (userCount > 0 || assetCount > 0) {
      return res.status(400).json({
        message: `Cannot delete department. ${userCount} users and ${assetCount} assets are currently assigned to it.`
      });
    }
    
    await db.collection(collections.departments).deleteOne({ _id: new ObjectId(deptId) });
    await logAction(getUserFromRequest(req), "Department Management", `Deleted department "${dept.name}"`);
    res.json({ message: "Deleted successfully" });
  } catch (error) { res.status(500).json({ message: error.message }); }
});

// ASSETS - Admin can manage; User can view/search only.
app.get("/api/assets", async (req, res) => {
  try {
    if (!requireLevel(1)(req, res)) return;
    const query = searchQuery(req);
    const filter = String(req.query.filter || "").trim();
    const dept = String(req.query.dept || "").trim();
    const category = String(req.query.category || "").trim();
    
    if (filter) query.status = filter;
    if (dept) query.department = dept;
    if (category) query.category = { $regex: category, $options: "i" };
    
    res.json(await db.collection(collections.assets).find(query).sort({ createdAt: -1 }).toArray());
  } catch (error) { res.status(500).json({ message: error.message }); }
});
app.post("/api/assets", async (req, res) => {
  try {
    if (!requireAdmin(req, res)) return;
    let { serial } = req.body;
    serial = String(serial || "").trim();
    if (!serial) {
      return res.status(400).json({ message: "Serial number is required" });
    }
    const existing = await db.collection(collections.assets).findOne({
      serial: { $regex: new RegExp("^" + serial.replace(/[-\/\\^$*+?.()|[\]{}]/g, '\\$&') + "$", "i") }
    });
    if (existing) {
      return res.status(409).json({ message: "Asset with this serial number already exists" });
    }
    const doc = { ...cleanDoc(req.body), serial, createdAt: now(), updatedAt: now() };
    const result = await db.collection(collections.assets).insertOne(doc);
    await logAction(getUserFromRequest(req), "Asset Management", `Created asset: ${doc.name}`);
    res.status(201).json(await db.collection(collections.assets).findOne({ _id: result.insertedId }));
  } catch (error) { res.status(500).json({ message: error.message }); }
});

app.put("/api/assets/:id", async (req, res) => {
  try {
    if (!requireAdmin(req, res)) return;
    const assetId = req.params.id;
    const existingAsset = await db.collection(collections.assets).findOne({ _id: new ObjectId(assetId) });
    if (!existingAsset) {
      return res.status(404).json({ message: "Asset not found" });
    }

    let { name, serial } = req.body;
    name = name !== undefined ? String(name).trim() : existingAsset.name;
    serial = serial !== undefined ? String(serial).trim() : existingAsset.serial;

    if (!name) {
      return res.status(400).json({ message: "Asset name cannot be empty" });
    }
    if (!serial) {
      return res.status(400).json({ message: "Asset serial number cannot be empty" });
    }

    // Check serial collision
    if (serial.toLowerCase() !== existingAsset.serial.toLowerCase()) {
      const collision = await db.collection(collections.assets).findOne({
        _id: { $ne: existingAsset._id },
        serial: { $regex: new RegExp("^" + serial.replace(/[-\/\\^$*+?.()|[\]{}]/g, '\\$&') + "$", "i") }
      });
      if (collision) {
        return res.status(409).json({ message: "Asset with this serial number already exists" });
      }
    }

    // Prepare update doc
    const updateData = { ...cleanDoc(req.body), name, serial, updatedAt: now() };
    await db.collection(collections.assets).updateOne({ _id: new ObjectId(assetId) }, { $set: updateData });

    // Cascading updates
    const nameChanged = name !== existingAsset.name;
    const serialChanged = serial !== existingAsset.serial;

    if (nameChanged || serialChanged) {
      const updateFields = {};
      if (nameChanged) updateFields.assetName = name;
      if (serialChanged) updateFields.serial = serial;

      // Update in issuance
      await db.collection(collections.issuance).updateMany(
        { assetId: assetId },
        { $set: updateFields }
      );
      // Update in returns
      await db.collection(collections.returns).updateMany(
        { assetId: assetId },
        { $set: updateFields }
      );
      // Update in maintenance
      await db.collection(collections.maintenance).updateMany(
        { assetId: assetId },
        { $set: updateFields }
      );
    }

    await logAction(getUserFromRequest(req), "Asset Management", `Updated asset: ${name}`);
    res.json(await db.collection(collections.assets).findOne({ _id: new ObjectId(assetId) }));
  } catch (error) { res.status(500).json({ message: error.message }); }
});

app.delete("/api/assets/:id", async (req, res) => {
  try {
    if (!requireAdmin(req, res)) return;
    const assetId = req.params.id;
    const asset = await db.collection(collections.assets).findOne({ _id: new ObjectId(assetId) });
    if (!asset) {
      return res.status(404).json({ message: "Asset not found" });
    }

    if (asset.status === "Issued") {
      return res.status(400).json({ message: "Cannot delete asset: it is currently issued to a user." });
    }

    const pendingIssuance = await db.collection(collections.issuance).findOne({
      assetId: assetId,
      status: "Pending"
    });
    if (pendingIssuance) {
      return res.status(400).json({ message: "Cannot delete asset: there is a pending issuance request for it." });
    }

    await db.collection(collections.assets).deleteOne({ _id: new ObjectId(assetId) });
    await logAction(getUserFromRequest(req), "Asset Management", `Deleted asset: ${asset.name}`);
    res.json({ message: "Deleted successfully" });
  } catch (error) { res.status(500).json({ message: error.message }); }
});
app.patch("/api/assets/:id/status", async (req, res) => {
  try {
    if (!requireLevel(3)(req, res)) return;
    const { status } = req.body;
    await db.collection(collections.assets).updateOne({ _id: new ObjectId(req.params.id) }, { $set: { status, updatedAt: now() } });
    await logAction(getUserFromRequest(req), "Asset Management", `Updated asset status to ${status}`);
    res.json(await db.collection(collections.assets).findOne({ _id: new ObjectId(req.params.id) }));
  } catch (error) { res.status(500).json({ message: error.message }); }
});

// ISSUANCE - Supervisor+ sees all; User/Staff can request and view own requests.
app.get("/api/issuance", async (req, res) => {
  try {
    if (!requireLevel(1)(req, res)) return;
    const user = getUserFromRequest(req);
    const query = getLevel(user.role) >= 3 ? {} : { requesterEmail: user.email };
    res.json(await db.collection(collections.issuance).find(query).sort({ createdAt: -1 }).toArray());
  } catch (error) { res.status(500).json({ message: error.message }); }
});
app.post("/api/issuance", async (req, res) => {
  try {
    if (!requireLevel(1)(req, res)) return;
    const user = getUserFromRequest(req);
    const doc = { ...cleanDoc(req.body), requesterName: user.name, requesterEmail: user.email, createdAt: now(), updatedAt: now() };
    if (!isAdmin(req)) {
      doc.issuedTo = user.name;
      doc.userEmail = user.email;
      doc.recordType = "Request";
      doc.status = "Pending";
    }
    
    // Automatically retrieve the asset's serial number
    if (doc.assetId && ObjectId.isValid(doc.assetId)) {
      const asset = await db.collection(collections.assets).findOne({ _id: new ObjectId(doc.assetId) });
      if (asset) {
        doc.serial = asset.serial || "";
      }
    }

    const result = await db.collection(collections.issuance).insertOne(doc);
    await logAction(user, "Asset Issuance", isAdmin(req) ? "Created issuance record" : "Requested asset issuance");
    await addNotification(`${user.name} requested asset: ${doc.assetName || "Asset"}`, "Issuance", null, "Supervisor");
    res.status(201).json(await db.collection(collections.issuance).findOne({ _id: result.insertedId }));
  } catch (error) { res.status(500).json({ message: error.message }); }
});

app.patch("/api/issuance/:id/status", async (req, res) => {
  try {
    if (!requireAdmin(req, res)) return;
    const { status, recordType } = req.body;
    const issuanceId = new ObjectId(req.params.id);
    
    const updateData = { status, updatedAt: now() };
    if (recordType) updateData.recordType = recordType;
    
    await db.collection(collections.issuance).updateOne({ _id: issuanceId }, { $set: updateData });
    const issuance = await db.collection(collections.issuance).findOne({ _id: issuanceId });
    if (issuance && issuance.assetId && status === "Approved") {
      await db.collection(collections.assets).updateOne(
        { _id: new ObjectId(issuance.assetId) },
        { $set: { status: "Issued", updatedAt: now() } }
      );
      await logAction(getUserFromRequest(req), "Asset Issuance", `Approved asset request for ${issuance.issuedTo}: ${issuance.assetName}`);
      await addNotification(`Asset request approved for ${issuance.issuedTo}: ${issuance.assetName}`, "Issuance", issuance.requesterEmail, null);
    }
    res.json({ message: "Issuance status updated successfully", status });
  } catch (error) { res.status(500).json({ message: error.message }); }
});
app.delete("/api/issuance/:id", async (req, res) => {
  try {
    if (!requireAdmin(req, res)) return;
    await db.collection(collections.issuance).deleteOne({ _id: new ObjectId(req.params.id) });
    await logAction(getUserFromRequest(req), "Asset Issuance", "Deleted issuance record");
    res.json({ message: "Deleted successfully" });
  } catch (error) { res.status(500).json({ message: error.message }); }
});

// RETURNS - Supervisor+ sees all; User/Staff can submit and view own returns.
app.get("/api/returns", async (req, res) => {
  try {
    if (!requireLevel(1)(req, res)) return;
    const user = getUserFromRequest(req);
    const query = getLevel(user.role) >= 3 ? {} : { requesterEmail: user.email };
    res.json(await db.collection(collections.returns).find(query).sort({ createdAt: -1 }).toArray());
  } catch (error) { res.status(500).json({ message: error.message }); }
});
app.post("/api/returns", async (req, res) => {
  try {
    if (!requireLevel(1)(req, res)) return;
    const { assetId, date } = req.body;
    if (!assetId || !ObjectId.isValid(assetId)) {
      return res.status(400).json({ message: "A valid asset selection is required" });
    }
    if (!date) {
      return res.status(400).json({ message: "Return date is required" });
    }

    const user = getUserFromRequest(req);
    const doc = { ...cleanDoc(req.body), requesterName: user.name, requesterEmail: user.email, createdAt: now(), updatedAt: now() };
    
    if (!isAdmin(req)) {
      doc.returnedBy = user.name;
      doc.userEmail = user.email;
      doc.condition = doc.condition || "For inspection";
      doc.status = "Pending";
    } else {
      doc.status = "Approved";
      doc.condition = doc.condition || "Good";
    }

    const result = await db.collection(collections.returns).insertOne(doc);

    if (isAdmin(req) && doc.assetId) {
      const condition = doc.condition;
      const isDamaged = condition === "Damaged" || condition === "Needs Repair";
      const nextStatus = isDamaged ? "Maintenance" : "Available";
      
      await db.collection(collections.assets).updateOne(
        { _id: new ObjectId(doc.assetId) },
        { $set: { status: nextStatus, updatedAt: now() } }
      );

      if (isDamaged) {
        let serial = doc.serial;
        if (!serial) {
          const asset = await db.collection(collections.assets).findOne({ _id: new ObjectId(doc.assetId) });
          if (asset) serial = asset.serial;
        }
        // Automatically insert maintenance record
        await db.collection(collections.maintenance).insertOne({
          assetId: doc.assetId,
          assetName: doc.assetName || "Unknown Asset",
          serial: serial || "",
          date: new Date().toISOString().split("T")[0],
          status: "Scheduled",
          notes: `Auto-routed from Return. Condition reported: ${condition}.`,
          createdAt: now(),
          updatedAt: now()
        });
        await addNotification(`Asset ${doc.assetName || "Asset"} routed to Maintenance from Return`, "Maintenance", null, "Supervisor");
      }
    }

    await logAction(user, "Asset Return", isAdmin(req) ? "Created return record" : "Submitted asset return request");
    await addNotification(`${user.name} submitted return: ${doc.assetName || "Asset"}`, "Return", null, "Supervisor");
    res.status(201).json(await db.collection(collections.returns).findOne({ _id: result.insertedId }));
  } catch (error) { res.status(500).json({ message: error.message }); }
});

app.patch("/api/returns/:id/status", async (req, res) => {
  try {
    if (!requireAdmin(req, res)) return;
    const returnId = new ObjectId(req.params.id);
    const { status, condition, notes } = req.body;
    
    const returnRecord = await db.collection(collections.returns).findOne({ _id: returnId });
    if (!returnRecord) {
      return res.status(404).json({ message: "Return record not found" });
    }

    const updateFields = {
      status,
      condition: condition || returnRecord.condition || "Good",
      updatedAt: now()
    };
    if (notes !== undefined) {
      updateFields.notes = notes;
    }

    await db.collection(collections.returns).updateOne({ _id: returnId }, { $set: updateFields });

    if (status === "Approved" && returnRecord.assetId) {
      const isDamaged = condition === "Damaged" || condition === "Needs Repair";
      const nextStatus = isDamaged ? "Maintenance" : "Available";

      await db.collection(collections.assets).updateOne(
        { _id: new ObjectId(returnRecord.assetId) },
        { $set: { status: nextStatus, updatedAt: now() } }
      );

      if (isDamaged) {
        let serial = returnRecord.serial;
        if (!serial) {
          const asset = await db.collection(collections.assets).findOne({ _id: new ObjectId(returnRecord.assetId) });
          if (asset) serial = asset.serial;
        }
        await db.collection(collections.maintenance).insertOne({
          assetId: returnRecord.assetId,
          assetName: returnRecord.assetName || "Unknown Asset",
          serial: serial || "",
          date: new Date().toISOString().split("T")[0],
          status: "Scheduled",
          notes: `Auto-routed from Return Inspection. Condition reported: ${condition}. Notes: ${notes || "None"}`,
          createdAt: now(),
          updatedAt: now()
        });
        await addNotification(`Asset ${returnRecord.assetName || "Asset"} routed to Maintenance from Return`, "Maintenance", null, "Supervisor");
      }
      await logAction(getUserFromRequest(req), "Asset Return", `Approved return request for ${returnRecord.returnedBy}: ${returnRecord.assetName}`);
      await addNotification(`Return request approved for ${returnRecord.returnedBy}: ${returnRecord.assetName}`, "Return", returnRecord.requesterEmail, null);
    } else if (status === "Rejected" && returnRecord.assetId) {
      await db.collection(collections.assets).updateOne(
        { _id: new ObjectId(returnRecord.assetId) },
        { $set: { status: "Issued", updatedAt: now() } }
      );
      await logAction(getUserFromRequest(req), "Asset Return", `Rejected return request for ${returnRecord.returnedBy}: ${returnRecord.assetName}`);
      await addNotification(`Return request rejected for ${returnRecord.returnedBy}: ${returnRecord.assetName}`, "Return", returnRecord.requesterEmail, null);
    }

    res.json({ message: "Return status updated successfully", status });
  } catch (error) { res.status(500).json({ message: error.message }); }
});

app.delete("/api/returns/:id", async (req, res) => {
  try {
    if (!requireLevel(1)(req, res)) return;
    const user = getUserFromRequest(req);
    const returnId = new ObjectId(req.params.id);
    const returnRecord = await db.collection(collections.returns).findOne({ _id: returnId });
    if (!returnRecord) {
      return res.status(404).json({ message: "Return record not found" });
    }
    
    if (!isAdmin(req)) {
      if (returnRecord.status !== "Pending") {
        return res.status(400).json({ message: "Only pending return requests can be cancelled." });
      }
      if (returnRecord.requesterEmail !== user.email) {
        return res.status(403).json({ message: "Access denied. You can only cancel your own return requests." });
      }
    }
    
    await db.collection(collections.returns).deleteOne({ _id: returnId });
    await logAction(user, "Asset Return", `Deleted return record (ID: ${req.params.id})`);
    res.json({ message: "Deleted successfully" });
  } catch (error) { res.status(500).json({ message: error.message }); }
});

// MAINTENANCE - Level 1+ can view
app.get("/api/maintenance", async (req, res) => {
  try {
    if (!requireLevel(1)(req, res)) return;
    res.json(await db.collection(collections.maintenance).find().sort({ createdAt: -1 }).toArray());
  } catch (error) { res.status(500).json({ message: error.message }); }
});

app.post("/api/maintenance", async (req, res) => {
  try {
    if (!requireAdmin(req, res)) return;
    const { assetId, assetName, serial, date, status, notes, technician, resolution } = req.body;
    let cost = req.body.cost !== undefined ? Number(req.body.cost) : 0;
    if (isNaN(cost)) cost = 0;
    
    const doc = {
      assetId,
      assetName,
      serial,
      date,
      status: status || "Scheduled",
      notes: notes || "",
      technician: technician || "",
      cost,
      resolution: resolution || "",
      createdAt: now(),
      updatedAt: now()
    };
    const result = await db.collection(collections.maintenance).insertOne(doc);
    if (doc.status !== "Completed" && doc.assetId) {
      await db.collection(collections.assets).updateOne({ _id: new ObjectId(doc.assetId) }, { $set: { status: "Maintenance", updatedAt: now() } });
    }
    await logAction(getUserFromRequest(req), "Maintenance", `Created maintenance record for ${doc.assetName}`);
    await addNotification(`Maintenance ${doc.status}: ${doc.assetName}`, "Maintenance", null, "Supervisor");
    res.status(201).json(await db.collection(collections.maintenance).findOne({ _id: result.insertedId }));
  } catch (error) { res.status(500).json({ message: error.message }); }
});

app.put("/api/maintenance/:id", async (req, res) => {
  try {
    if (!requireAdmin(req, res)) return;
    const maintenanceId = new ObjectId(req.params.id);
    const mRecord = await db.collection(collections.maintenance).findOne({ _id: maintenanceId });
    if (!mRecord) return res.status(404).json({ message: "Maintenance record not found" });

    const { date, status, notes, technician, resolution } = req.body;
    let cost = req.body.cost !== undefined ? Number(req.body.cost) : mRecord.cost || 0;
    if (isNaN(cost)) cost = 0;

    const updateData = {
      date: date !== undefined ? date : mRecord.date,
      status: status !== undefined ? status : mRecord.status,
      notes: notes !== undefined ? notes : mRecord.notes,
      technician: technician !== undefined ? technician : mRecord.technician,
      cost: cost,
      resolution: resolution !== undefined ? resolution : mRecord.resolution,
      updatedAt: now()
    };

    await db.collection(collections.maintenance).updateOne({ _id: maintenanceId }, { $set: updateData });
    
    const assetId = mRecord.assetId;
    if (assetId) {
      const nextStatus = (status === "Completed") ? "Available" : "Maintenance";
      await db.collection(collections.assets).updateOne(
        { _id: new ObjectId(assetId) },
        { $set: { status: nextStatus, updatedAt: now() } }
      );
    }

    await logAction(getUserFromRequest(req), "Maintenance", `Updated maintenance record for asset: ${mRecord.assetName}`);
    res.json({ message: "Maintenance record updated successfully" });
  } catch (error) { res.status(500).json({ message: error.message }); }
});

app.delete("/api/maintenance/:id", async (req, res) => {
  try {
    if (!requireAdmin(req, res)) return;
    const maintenanceId = new ObjectId(req.params.id);
    const mRecord = await db.collection(collections.maintenance).findOne({ _id: maintenanceId });
    if (!mRecord) return res.status(404).json({ message: "Maintenance record not found" });

    await db.collection(collections.maintenance).deleteOne({ _id: maintenanceId });

    if (mRecord.assetId && ObjectId.isValid(mRecord.assetId)) {
      const asset = await db.collection(collections.assets).findOne({ _id: new ObjectId(mRecord.assetId) });
      if (asset && asset.status === "Maintenance") {
        await db.collection(collections.assets).updateOne(
          { _id: new ObjectId(mRecord.assetId) },
          { $set: { status: "Available", updatedAt: now() } }
        );
      }
    }

    await logAction(getUserFromRequest(req), "Maintenance", `Deleted maintenance record for asset: ${mRecord.assetName}`);
    res.json({ message: "Deleted successfully" });
  } catch (error) { res.status(500).json({ message: error.message }); }
});

app.patch("/api/maintenance/:id/status", async (req, res) => {
  try {
    if (!requireAdmin(req, res)) return;
    const { status } = req.body;
    const maintenanceId = new ObjectId(req.params.id);
    
    const mRecord = await db.collection(collections.maintenance).findOne({ _id: maintenanceId });
    if (!mRecord) return res.status(404).json({ message: "Maintenance record not found" });

    await db.collection(collections.maintenance).updateOne({ _id: maintenanceId }, { $set: { status, updatedAt: now() } });
    if (mRecord.assetId) {
      if (status === "Completed") {
        await db.collection(collections.assets).updateOne(
          { _id: new ObjectId(mRecord.assetId) },
          { $set: { status: "Available", updatedAt: now() } }
        );
        await logAction(getUserFromRequest(req), "Maintenance", `Completed maintenance for asset: ${mRecord.assetName}`);
        await addNotification(`Maintenance completed for ${mRecord.assetName}`, "Maintenance", null, "Supervisor");
      } else {
        await db.collection(collections.assets).updateOne(
          { _id: new ObjectId(mRecord.assetId) },
          { $set: { status: "Maintenance", updatedAt: now() } }
        );
      }
    }
    res.json({ message: "Maintenance status updated successfully", status });
  } catch (error) { res.status(500).json({ message: error.message }); }
});

app.get("/api/audit", async (req, res) => {
  try {
    if (!requireAdmin(req, res)) return;
    const { module, userName, startDate, endDate } = req.query;
    const query = {};
    if (module) {
      query.module = module;
    }
    if (userName) {
      const searchRegex = { $regex: userName, $options: "i" };
      query.$or = [
        { userName: searchRegex },
        { userEmail: searchRegex },
        { action: searchRegex }
      ];
    }
    if (startDate || endDate) {
      const dateFilter = {};
      if (startDate) dateFilter.$gte = new Date(startDate + "T00:00:00.000Z").toISOString();
      if (endDate) dateFilter.$lte = new Date(endDate + "T23:59:59.999Z").toISOString();
      query.createdAt = dateFilter;
    }
    const logs = await db.collection(collections.audit).find(query).sort({ createdAt: -1 }).limit(500).toArray();
    res.json(logs);
  } catch (error) { res.status(500).json({ message: error.message }); }
});
app.get("/api/notifications", async (req, res) => {
  try {
    if (!requireLevel(1)(req, res)) return;
    const user = getUserFromRequest(req);
    const userLevel = getLevel(user.role);
    const allowedRoles = Object.keys(ROLE_LEVELS).filter(r => getLevel(r) <= userLevel);
    const filter = {
      $or: [
        { targetEmail: user.email },
        { minRole: { $in: allowedRoles } },
        { targetEmail: { $in: [null, ""] }, minRole: { $in: [null, ""] } }
      ]
    };
    const notes = await db.collection(collections.notifications).find(filter).sort({ createdAt: -1 }).limit(20).toArray();
    res.json(notes);
  } catch (error) { res.status(500).json({ message: error.message }); }
});

app.delete("/api/notifications/:id", async (req, res) => {
  try {
    if (!requireLevel(1)(req, res)) return;
    const user = getUserFromRequest(req);
    const noteId = new ObjectId(req.params.id);
    const note = await db.collection(collections.notifications).findOne({ _id: noteId });
    if (!note) return res.status(404).json({ message: "Notification not found" });
    
    const userLevel = getLevel(user.role);
    const hasRoleAccess = note.minRole ? (getLevel(note.minRole) <= userLevel) : false;
    const isTargetUser = note.targetEmail === user.email;
    const isGlobal = !note.targetEmail && !note.minRole;

    if (!isTargetUser && !hasRoleAccess && !isGlobal) {
      return res.status(403).json({ message: "Access denied. You cannot dismiss this notification." });
    }

    await db.collection(collections.notifications).deleteOne({ _id: noteId });
    res.json({ message: "Notification dismissed successfully" });
  } catch (error) { res.status(500).json({ message: error.message }); }
});

app.patch("/api/notifications/:id/read", async (req, res) => {
  try {
    if (!requireLevel(1)(req, res)) return;
    const noteId = new ObjectId(req.params.id);
    const { read } = req.body;
    await db.collection(collections.notifications).updateOne({ _id: noteId }, { $set: { read: read !== false, updatedAt: now() } });
    res.json({ message: "Notification read state updated successfully" });
  } catch (error) { res.status(500).json({ message: error.message }); }
});

app.get("/api/dashboard", async (req, res) => {
  try {
    if (!requireLevel(1)(req, res)) return;
    const user = getUserFromRequest(req);
    const userLevel = getLevel(user.role);
    const isSupervisorPlus = userLevel >= 3;
    const userFilter = { requesterEmail: user.email };
    const allowedRoles = Object.keys(ROLE_LEVELS).filter(r => getLevel(r) <= userLevel);
    const notesFilter = {
      $or: [
        { targetEmail: user.email },
        { minRole: { $in: allowedRoles } },
        { targetEmail: { $in: [null, ""] }, minRole: { $in: [null, ""] } }
      ]
    };

    // Time-based greeting
    const hour = new Date().getHours();
    let greeting = "Good evening";
    if (hour < 12) greeting = "Good morning";
    else if (hour < 17) greeting = "Good afternoon";

    const queries = [
      db.collection(collections.assets).countDocuments(),                             // 0: totalAssets
      db.collection(collections.assets).countDocuments({ status: "Available" }),      // 1: availableAssets
      db.collection(collections.assets).countDocuments({ status: "Issued" }),         // 2: issuedAssets (system-wide)
      db.collection(collections.assets).countDocuments({ status: "Maintenance" }),    // 3: maintenanceCount
      db.collection(collections.notifications).find(notesFilter).sort({ createdAt: -1 }).limit(20).toArray(), // 4: notifications
      db.collection(collections.issuance).countDocuments(userFilter),                 // 5: myIssuance
      db.collection(collections.returns).countDocuments(userFilter),                  // 6: myReturns
    ];

    // Supervisor+ gets pending approval counts and user/dept counts
    if (isSupervisorPlus) {
      queries.push(
        db.collection(collections.issuance).countDocuments({ status: "Pending" }),     // 7: pendingIssuance
        db.collection(collections.returns).countDocuments({ status: "Pending" }),      // 8: pendingReturns
        db.collection(collections.users).countDocuments(),                             // 9: totalUsers
        db.collection(collections.departments).countDocuments()                        // 10: totalDepartments
      );
    }

    const results = await Promise.all(queries);

    const response = {
      greeting: `${greeting}, ${user.name}`,
      role: user.role,
      roleLevel: userLevel,
      totalAssets: results[0],
      availableAssets: results[1],
      issuedAssets: results[2],
      maintenanceCount: results[3],
      notifications: results[4],
      myIssuance: results[5],
      myReturns: results[6],
    };

    if (isSupervisorPlus) {
      response.pendingIssuance = results[7];
      response.pendingReturns = results[8];
      response.totalUsers = results[9];
      response.totalDepartments = results[10];
      response.pendingTotal = results[7] + results[8];
    }

    res.json(response);
  } catch (error) { res.status(500).json({ message: error.message }); }
});

// Recent activity feed for dashboard (latest transactions across modules)
app.get("/api/dashboard/activity", async (req, res) => {
  try {
    if (!requireLevel(1)(req, res)) return;
    const user = getUserFromRequest(req);
    const userLevel = getLevel(user.role);
    const isSupervisorPlus = userLevel >= 3;
    const userFilter = isSupervisorPlus ? {} : { requesterEmail: user.email };

    const [recentIssuance, recentReturns, recentMaintenance] = await Promise.all([
      db.collection(collections.issuance).find(userFilter).sort({ createdAt: -1 }).limit(5).toArray(),
      db.collection(collections.returns).find(userFilter).sort({ createdAt: -1 }).limit(5).toArray(),
      isSupervisorPlus
        ? db.collection(collections.maintenance).find().sort({ createdAt: -1 }).limit(5).toArray()
        : Promise.resolve([])
    ]);

    // Merge, tag, and sort
    const activity = [
      ...recentIssuance.map(r => ({ ...r, _type: "Issuance" })),
      ...recentReturns.map(r => ({ ...r, _type: "Return" })),
      ...recentMaintenance.map(r => ({ ...r, _type: "Maintenance" }))
    ].sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt)).slice(0, 8);

    res.json(activity);
  } catch (error) { res.status(500).json({ message: error.message }); }
});
app.get("/api/reports/data", async (req, res) => {
  try {
    if (!requireLevel(4)(req, res)) return;
    const { type, department, status, startDate, endDate } = req.query;
    if (!type) {
      return res.status(400).json({ message: "Report type is required" });
    }
    const validTypes = ["assets", "issuance", "returns", "maintenance"];
    if (!validTypes.includes(type)) {
      return res.status(400).json({ message: "Invalid report type" });
    }
    const query = {};
    if (status) {
      query.status = status;
    }
    if (department) {
      if (type === "assets") {
        query.department = department;
      } else {
        const assets = await db.collection(collections.assets).find({ department }).toArray();
        const assetIds = assets.map(a => a._id.toString()).concat(assets.map(a => a._id));
        query.assetId = { $in: assetIds };
      }
    }
    if (startDate || endDate) {
      if (type === "assets") {
        const dateFilter = {};
        if (startDate) dateFilter.$gte = new Date(startDate + "T00:00:00.000Z").toISOString();
        if (endDate) dateFilter.$lte = new Date(endDate + "T23:59:59.999Z").toISOString();
        query.createdAt = dateFilter;
      } else {
        const dateQueries = [];
        const dQuery = {};
        const caQuery = {};
        if (startDate) {
          dQuery.$gte = startDate;
          caQuery.$gte = new Date(startDate + "T00:00:00.000Z").toISOString();
        }
        if (endDate) {
          dQuery.$lte = endDate;
          caQuery.$lte = new Date(endDate + "T23:59:59.999Z").toISOString();
        }
        dateQueries.push({ date: dQuery });
        dateQueries.push({ createdAt: caQuery });
        query.$or = dateQueries;
      }
    }
    const data = await db.collection(collections[type]).find(query).sort({ createdAt: -1 }).toArray();
    res.json(data);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

app.get("/api/reports", async (req, res) => {
  try {
    if (!requireLevel(4)(req, res)) return;
    const [users, departments, assets, issuance, returns, maintenance] = await Promise.all([
      db.collection(collections.users).countDocuments(),
      db.collection(collections.departments).countDocuments(),
      db.collection(collections.assets).countDocuments(),
      db.collection(collections.issuance).countDocuments(),
      db.collection(collections.returns).countDocuments(),
      db.collection(collections.maintenance).countDocuments()
    ]);
    const statusSummary = await db.collection(collections.assets).aggregate([{ $group: { _id: "$status", count: { $sum: 1 } } }]).toArray();
    
    const costStats = await db.collection(collections.maintenance).aggregate([
      {
        $group: {
          _id: null,
          total: { $sum: "$cost" },
          avg: { $avg: "$cost" }
        }
      }
    ]).toArray();
    const totalMaintenanceCost = costStats.length > 0 ? (costStats[0].total || 0) : 0;
    const averageMaintenanceCost = costStats.length > 0 ? (costStats[0].avg || 0) : 0;

    res.json({
      users,
      departments,
      assets,
      issuance,
      returns,
      maintenance,
      statusSummary,
      totalMaintenanceCost,
      averageMaintenanceCost
    });
  } catch (error) { res.status(500).json({ message: error.message }); }
});

// Public stats endpoint for login page (no auth required, only counts)
app.get("/api/stats", async (req, res) => {
  try {
    const [totalAssets, totalDepartments, totalUsers] = await Promise.all([
      db.collection(collections.assets).countDocuments(),
      db.collection(collections.departments).countDocuments(),
      db.collection(collections.users).countDocuments()
    ]);
    res.json({ totalAssets, totalDepartments, totalUsers });
  } catch (error) { res.status(500).json({ message: error.message }); }
});

// Chart data endpoint for dashboard & reports (requires auth)
app.get("/api/dashboard/charts", async (req, res) => {
  try {
    if (!requireLevel(1)(req, res)) return;
    const [statusDistribution, departmentAssets] = await Promise.all([
      db.collection(collections.assets).aggregate([
        { $group: { _id: "$status", count: { $sum: 1 } } },
        { $sort: { _id: 1 } }
      ]).toArray(),
      db.collection(collections.assets).aggregate([
        { $group: { _id: "$department", count: { $sum: 1 } } },
        { $sort: { count: -1 } }
      ]).toArray()
    ]);
    res.json({
      statusDistribution: statusDistribution.map(s => ({ status: s._id || 'Unassigned', count: s.count })),
      departmentAssets: departmentAssets.map(d => ({ department: d._id || 'Unassigned', count: d.count }))
    });
  } catch (error) { res.status(500).json({ message: error.message }); }
});

async function seedDefaults() {
  // 1. Seed Users
  const adminPassword = await bcrypt.hash("admin123", 10);
  const managerPassword = await bcrypt.hash("manager123", 10);
  const supervisorPassword = await bcrypt.hash("supervisor123", 10);
  const staffPassword = await bcrypt.hash("staff123", 10);
  const userPassword = await bcrypt.hash("user123", 10);

  const dummyUsers = [
    {
      name: "System Administrator",
      email: "admin@aims.com",
      password: adminPassword,
      role: "Admin",
      department: "IT Department"
    },
    {
      name: "Elena Rostova",
      email: "manager@aims.com",
      password: managerPassword,
      role: "Manager",
      department: "Finance"
    },
    {
      name: "Marcus Vance",
      email: "supervisor@aims.com",
      password: supervisorPassword,
      role: "Supervisor",
      department: "Operations"
    },
    {
      name: "Sarah Jenkins",
      email: "staff@aims.com",
      password: staffPassword,
      role: "Staff",
      department: "IT Department"
    },
    {
      name: "David Kim",
      email: "user@aims.com",
      password: userPassword,
      role: "User",
      department: "Human Resources"
    }
  ];

  for (const u of dummyUsers) {
    const exists = await db.collection(collections.users).findOne({ email: u.email });
    if (!exists) {
      await db.collection(collections.users).insertOne({
        ...u,
        createdAt: now(),
        updatedAt: now()
      });
      await addNotification(`Seeded account: ${u.email} (${u.role})`, "Authentication", null, "Admin");
    }
  }

  // 2. Seed Departments
  const dummyDepts = [
    { name: "IT Department", officer: "System Administrator" },
    { name: "Finance", officer: "Elena Rostova" },
    { name: "Operations", officer: "Marcus Vance" },
    { name: "Human Resources", officer: "David Kim" }
  ];
  for (const d of dummyDepts) {
    const exists = await db.collection(collections.departments).findOne({ name: d.name });
    if (!exists) {
      await db.collection(collections.departments).insertOne({ ...d, createdAt: now(), updatedAt: now() });
    }
  }

  // 3. Seed Assets
  const dummyAssets = [
    { name: "MacBook Pro 16\"", category: "Laptops", serial: "SN-IT-MBP16", department: "IT Department", status: "Available" },
    { name: "Dell XPS 15", category: "Laptops", serial: "SN-IT-DELL15", department: "IT Department", status: "Issued" },
    { name: "iPhone 15 Pro", category: "Phones", serial: "SN-OPS-IP15", department: "Operations", status: "Maintenance" },
    { name: "Ergonomic Desk Chair", category: "Furniture", serial: "SN-HR-CHAIR", department: "Human Resources", status: "Available" },
    { name: "Office Desk", category: "Furniture", serial: "SN-FIN-DESK", department: "Finance", status: "Available" }
  ];
  for (const a of dummyAssets) {
    const exists = await db.collection(collections.assets).findOne({ serial: a.serial });
    if (!exists) {
      await db.collection(collections.assets).insertOne({ ...a, createdAt: now(), updatedAt: now() });
    }
  }

  // 4. Seed Issuances
  const seededAssets = await db.collection(collections.assets).find().toArray();
  const dellAsset = seededAssets.find(a => a.serial === "SN-IT-DELL15");
  const mbpAsset = seededAssets.find(a => a.serial === "SN-IT-MBP16");

  if (dellAsset) {
    const exists = await db.collection(collections.issuance).findOne({ assetId: dellAsset._id.toString() });
    if (!exists) {
      await db.collection(collections.issuance).insertOne({
        assetId: dellAsset._id.toString(),
        assetName: "Dell XPS 15",
        serial: "SN-IT-DELL15",
        userId: "staff@aims.com",
        issuedTo: "Sarah Jenkins",
        date: "2026-05-15",
        recordType: "PAR",
        status: "Approved",
        requesterName: "Sarah Jenkins",
        requesterEmail: "staff@aims.com",
        createdAt: now(),
        updatedAt: now()
      });
    }
  }
  if (mbpAsset) {
    const exists = await db.collection(collections.issuance).findOne({ assetId: mbpAsset._id.toString(), requesterEmail: "user@aims.com" });
    if (!exists) {
      await db.collection(collections.issuance).insertOne({
        assetId: mbpAsset._id.toString(),
        assetName: "MacBook Pro 16\"",
        serial: "SN-IT-MBP16",
        userId: "user@aims.com",
        issuedTo: "David Kim",
        date: "2026-05-20",
        recordType: "Request",
        status: "Pending",
        requesterName: "David Kim",
        requesterEmail: "user@aims.com",
        createdAt: now(),
        updatedAt: now()
      });
    }
  }

  // 5. Seed Maintenance
  const iphoneAsset = seededAssets.find(a => a.serial === "SN-OPS-IP15");
  if (iphoneAsset) {
    const exists = await db.collection(collections.maintenance).findOne({ assetId: iphoneAsset._id.toString() });
    if (!exists) {
      await db.collection(collections.maintenance).insertOne({
        assetId: iphoneAsset._id.toString(),
        assetName: "iPhone 15 Pro",
        date: "2026-05-21",
        status: "In Progress",
        notes: "Battery health diagnostic and screen replacement",
        createdAt: now(),
        updatedAt: now()
      });
    }
  }

  // 6. Seed Returns
  const exists = await db.collection(collections.returns).findOne({ returnedBy: "Marcus Vance" });
  if (!exists) {
    await db.collection(collections.returns).insertOne({
      assetId: "",
      assetName: "iPad Pro 11\"",
      userId: "supervisor@aims.com",
      returnedBy: "Marcus Vance",
      date: "2026-05-18",
      condition: "Returned in original box. No scratches.",
      requesterName: "Marcus Vance",
      requesterEmail: "supervisor@aims.com",
      createdAt: now(),
      updatedAt: now()
    });
  }
}
async function startServer() {
  try {
    await client.connect();
    db = client.db(DB_NAME);
    await db.collection(collections.users).createIndex({ email: 1 }, { unique: true });
    await seedDefaults();
    app.listen(PORT, () => console.log(`AIMS running at http://localhost:${PORT}`));
  } catch (error) {
    console.error("MongoDB connection failed:", error.message);
    process.exit(1);
  }
}
startServer();
