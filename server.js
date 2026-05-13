const express = require("express");
const cors = require("cors");
const path = require("path");
const { MongoClient, ObjectId } = require("mongodb");
require("dotenv").config();

const app = express();
const PORT = process.env.PORT || 5000;
const DB_NAME = process.env.DB_NAME || "AIMS";
const MONGO_URI = process.env.MONGO_URI;

if (!MONGO_URI) {
  console.error("Missing MONGO_URI. Create a .env file and add your MongoDB Atlas connection string.");
  process.exit(1);
}

app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname, "public")));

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

function now() { return new Date().toISOString(); }
function cleanDoc(data) { const copy = { ...data }; delete copy._id; return copy; }
function normalizeRole(role) {
  const value = String(role || "").toLowerCase();
  if (value === "admin") return "Admin";
  return "User";
}
function getUserFromRequest(req) {
  return {
    name: req.headers["x-user-name"] || "Guest",
    email: String(req.headers["x-user-email"] || "guest@aims.local").toLowerCase(),
    role: normalizeRole(req.headers["x-user-role"] || "User")
  };
}
function isAdmin(req) { return getUserFromRequest(req).role === "Admin"; }
function requireAdmin(req, res) {
  if (!isAdmin(req)) {
    res.status(403).json({ message: "Admin access required" });
    return false;
  }
  return true;
}

async function logAction(user, module, action) {
  try {
    await db.collection(collections.audit).insertOne({
      userName: user?.name || "System",
      userEmail: user?.email || "system@aims.local",
      role: normalizeRole(user?.role || "System"),
      module,
      action,
      createdAt: now()
    });
  } catch (error) { console.error("Audit log error:", error.message); }
}
async function addNotification(message, type = "Info") {
  await db.collection(collections.notifications).insertOne({ message, type, read: false, createdAt: now() });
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

app.post("/api/auth/login", async (req, res) => {
  try {
    const email = String(req.body.email || "").trim().toLowerCase();
    const password = String(req.body.password || "");
    const user = await db.collection(collections.users).findOne({ email });
    if (!user || user.password !== password) return res.status(401).json({ message: "Invalid email or password" });
    const safeUser = { _id: user._id, name: user.name, email: user.email, role: normalizeRole(user.role), department: user.department };
    await logAction(safeUser, "Authentication", "Logged in");
    res.json({ token: `aims-token-${user._id}`, user: safeUser });
  } catch (error) { res.status(500).json({ message: error.message }); }
});

app.post("/api/auth/register", async (req, res) => {
  try {
    const name = String(req.body.name || "").trim();
    const email = String(req.body.email || "").trim().toLowerCase();
    const password = String(req.body.password || "").trim();
    const department = String(req.body.department || "").trim();
    if (!name || !email || !password) return res.status(400).json({ message: "Name, email, and password are required" });
    if (password.length < 6) return res.status(400).json({ message: "Password must be at least 6 characters" });
    const existing = await db.collection(collections.users).findOne({ email });
    if (existing) return res.status(409).json({ message: "Email is already registered" });
    const userDoc = { name, email, password, role: "User", department, createdAt: now(), updatedAt: now() };
    const result = await db.collection(collections.users).insertOne(userDoc);
    const safeUser = { _id: result.insertedId, name, email, role: "User", department };
    await logAction(safeUser, "Authentication", "Registered new user account");
    await addNotification(`New user registered: ${safeUser.name}`, "User");
    res.status(201).json({ token: `aims-token-${result.insertedId}`, user: safeUser });
  } catch (error) { res.status(500).json({ message: error.message }); }
});

app.post("/api/auth/logout", async (req, res) => {
  await logAction(getUserFromRequest(req), "Authentication", "Logged out");
  res.json({ message: "Logged out" });
});

app.get("/api/profile", async (req, res) => {
  try {
    const requestUser = getUserFromRequest(req);
    const user = await db.collection(collections.users).findOne(
      { email: requestUser.email },
      { projection: { password: 0 } }
    );
    if (!user) return res.status(404).json({ message: "User account not found" });
    res.json({ _id: user._id, name: user.name, email: user.email, role: normalizeRole(user.role), department: user.department || "" });
  } catch (error) { res.status(500).json({ message: error.message }); }
});

app.put("/api/profile", async (req, res) => {
  try {
    const requestUser = getUserFromRequest(req);
    const user = await db.collection(collections.users).findOne({ email: requestUser.email });
    if (!user) return res.status(404).json({ message: "User account not found" });

    const name = String(req.body.name || "").trim();
    const department = String(req.body.department || "").trim();
    const currentPassword = String(req.body.currentPassword || "");
    const newPassword = String(req.body.newPassword || "").trim();

    if (!name) return res.status(400).json({ message: "Name is required" });

    const update = { name, department, updatedAt: now() };

    if (newPassword) {
      if (newPassword.length < 6) return res.status(400).json({ message: "New password must be at least 6 characters" });
      if (!currentPassword) return res.status(400).json({ message: "Current password is required to change password" });
      if (user.password !== currentPassword) return res.status(401).json({ message: "Current password is incorrect" });
      update.password = newPassword;
    }

    await db.collection(collections.users).updateOne({ _id: user._id }, { $set: update });
    const updated = await db.collection(collections.users).findOne({ _id: user._id }, { projection: { password: 0 } });
    const safeUser = { _id: updated._id, name: updated.name, email: updated.email, role: normalizeRole(updated.role), department: updated.department || "" };
    await logAction(safeUser, "Profile", newPassword ? "Updated name and password" : "Updated name/profile");
    res.json({ message: "Profile updated successfully", user: safeUser });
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
    const doc = { ...req.body, email: String(req.body.email || "").trim().toLowerCase(), role: normalizeRole(req.body.role), createdAt: now(), updatedAt: now() };
    if (!doc.name || !doc.email || !doc.password) return res.status(400).json({ message: "Name, email, and password are required" });
    const existing = await db.collection(collections.users).findOne({ email: doc.email });
    if (existing) return res.status(409).json({ message: "Email is already registered" });
    const result = await db.collection(collections.users).insertOne(doc);
    const inserted = await db.collection(collections.users).findOne({ _id: result.insertedId }, { projection: { password: 0 } });
    await logAction(getUserFromRequest(req), "User Management", `Created ${doc.role} account for ${doc.name}`);
    res.status(201).json(inserted);
  } catch (error) { res.status(500).json({ message: error.message }); }
});
app.put("/api/users/:id", async (req, res) => {
  try {
    if (!requireAdmin(req, res)) return;
    const updated = { ...cleanDoc(req.body), role: normalizeRole(req.body.role), updatedAt: now() };
    if (!updated.password) delete updated.password;
    await db.collection(collections.users).updateOne({ _id: new ObjectId(req.params.id) }, { $set: updated });
    const item = await db.collection(collections.users).findOne({ _id: new ObjectId(req.params.id) }, { projection: { password: 0 } });
    await logAction(getUserFromRequest(req), "User Management", "Updated user account");
    res.json(item);
  } catch (error) { res.status(500).json({ message: error.message }); }
});
app.delete("/api/users/:id", async (req, res) => {
  try {
    if (!requireAdmin(req, res)) return;
    await db.collection(collections.users).deleteOne({ _id: new ObjectId(req.params.id) });
    await logAction(getUserFromRequest(req), "User Management", "Deleted user account");
    res.json({ message: "Deleted successfully" });
  } catch (error) { res.status(500).json({ message: error.message }); }
});

// DEPARTMENTS - Admin only
app.get("/api/departments", async (req, res) => {
  try {
    if (!requireAdmin(req, res)) return;
    res.json(await db.collection(collections.departments).find().sort({ createdAt: -1 }).toArray());
  } catch (error) { res.status(500).json({ message: error.message }); }
});
app.post("/api/departments", async (req, res) => {
  try {
    if (!requireAdmin(req, res)) return;
    const doc = { ...req.body, createdAt: now(), updatedAt: now() };
    const result = await db.collection(collections.departments).insertOne(doc);
    await logAction(getUserFromRequest(req), "Department Management", "Created department");
    res.status(201).json(await db.collection(collections.departments).findOne({ _id: result.insertedId }));
  } catch (error) { res.status(500).json({ message: error.message }); }
});
app.delete("/api/departments/:id", async (req, res) => {
  try {
    if (!requireAdmin(req, res)) return;
    await db.collection(collections.departments).deleteOne({ _id: new ObjectId(req.params.id) });
    await logAction(getUserFromRequest(req), "Department Management", "Deleted department");
    res.json({ message: "Deleted successfully" });
  } catch (error) { res.status(500).json({ message: error.message }); }
});

// ASSETS - Admin can manage; User can view/search only.
app.get("/api/assets", async (req, res) => {
  try {
    const query = searchQuery(req);
    const filter = String(req.query.filter || "").trim();
    if (filter) query.status = filter;
    res.json(await db.collection(collections.assets).find(query).sort({ createdAt: -1 }).toArray());
  } catch (error) { res.status(500).json({ message: error.message }); }
});
app.post("/api/assets", async (req, res) => {
  try {
    if (!requireAdmin(req, res)) return;
    const doc = { ...req.body, createdAt: now(), updatedAt: now() };
    const result = await db.collection(collections.assets).insertOne(doc);
    await logAction(getUserFromRequest(req), "Asset Management", "Created asset");
    res.status(201).json(await db.collection(collections.assets).findOne({ _id: result.insertedId }));
  } catch (error) { res.status(500).json({ message: error.message }); }
});
app.put("/api/assets/:id", async (req, res) => {
  try {
    if (!requireAdmin(req, res)) return;
    await db.collection(collections.assets).updateOne({ _id: new ObjectId(req.params.id) }, { $set: { ...cleanDoc(req.body), updatedAt: now() } });
    await logAction(getUserFromRequest(req), "Asset Management", "Updated asset");
    res.json(await db.collection(collections.assets).findOne({ _id: new ObjectId(req.params.id) }));
  } catch (error) { res.status(500).json({ message: error.message }); }
});
app.delete("/api/assets/:id", async (req, res) => {
  try {
    if (!requireAdmin(req, res)) return;
    await db.collection(collections.assets).deleteOne({ _id: new ObjectId(req.params.id) });
    await logAction(getUserFromRequest(req), "Asset Management", "Deleted asset");
    res.json({ message: "Deleted successfully" });
  } catch (error) { res.status(500).json({ message: error.message }); }
});
app.patch("/api/assets/:id/status", async (req, res) => {
  try {
    if (!requireAdmin(req, res)) return;
    const { status } = req.body;
    await db.collection(collections.assets).updateOne({ _id: new ObjectId(req.params.id) }, { $set: { status, updatedAt: now() } });
    await logAction(getUserFromRequest(req), "Asset Management", `Updated asset status to ${status}`);
    res.json(await db.collection(collections.assets).findOne({ _id: new ObjectId(req.params.id) }));
  } catch (error) { res.status(500).json({ message: error.message }); }
});

// ISSUANCE - Admin sees/manages all; User can request and view own requests.
app.get("/api/issuance", async (req, res) => {
  try {
    const user = getUserFromRequest(req);
    const query = isAdmin(req) ? {} : { requesterEmail: user.email };
    res.json(await db.collection(collections.issuance).find(query).sort({ createdAt: -1 }).toArray());
  } catch (error) { res.status(500).json({ message: error.message }); }
});
app.post("/api/issuance", async (req, res) => {
  try {
    const user = getUserFromRequest(req);
    const doc = { ...req.body, requesterName: user.name, requesterEmail: user.email, createdAt: now(), updatedAt: now() };
    if (!isAdmin(req)) {
      doc.issuedTo = user.name;
      doc.userEmail = user.email;
      doc.recordType = "Request";
      doc.status = "Pending";
    }
    const result = await db.collection(collections.issuance).insertOne(doc);
    await logAction(user, "Asset Issuance", isAdmin(req) ? "Created issuance record" : "Requested asset issuance");
    await addNotification(`${user.name} requested asset: ${doc.assetName || "Asset"}`, "Issuance");
    res.status(201).json(await db.collection(collections.issuance).findOne({ _id: result.insertedId }));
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

// RETURNS - Admin sees all; User can submit and view own returns.
app.get("/api/returns", async (req, res) => {
  try {
    const user = getUserFromRequest(req);
    const query = isAdmin(req) ? {} : { requesterEmail: user.email };
    res.json(await db.collection(collections.returns).find(query).sort({ createdAt: -1 }).toArray());
  } catch (error) { res.status(500).json({ message: error.message }); }
});
app.post("/api/returns", async (req, res) => {
  try {
    const user = getUserFromRequest(req);
    const doc = { ...req.body, requesterName: user.name, requesterEmail: user.email, createdAt: now(), updatedAt: now() };
    if (!isAdmin(req)) {
      doc.returnedBy = user.name;
      doc.userEmail = user.email;
      doc.condition = doc.condition || "For inspection";
    }
    const result = await db.collection(collections.returns).insertOne(doc);
    if (isAdmin(req) && doc.assetId) {
      await db.collection(collections.assets).updateOne({ _id: new ObjectId(doc.assetId) }, { $set: { status: "Available", updatedAt: now() } });
    }
    await logAction(user, "Asset Return", isAdmin(req) ? "Created return record" : "Submitted asset return request");
    await addNotification(`${user.name} submitted return: ${doc.assetName || "Asset"}`, "Return");
    res.status(201).json(await db.collection(collections.returns).findOne({ _id: result.insertedId }));
  } catch (error) { res.status(500).json({ message: error.message }); }
});
app.delete("/api/returns/:id", async (req, res) => {
  try {
    if (!requireAdmin(req, res)) return;
    await db.collection(collections.returns).deleteOne({ _id: new ObjectId(req.params.id) });
    await logAction(getUserFromRequest(req), "Asset Return", "Deleted return record");
    res.json({ message: "Deleted successfully" });
  } catch (error) { res.status(500).json({ message: error.message }); }
});

// MAINTENANCE - Admin only
app.get("/api/maintenance", async (req, res) => {
  try {
    if (!requireAdmin(req, res)) return;
    res.json(await db.collection(collections.maintenance).find().sort({ createdAt: -1 }).toArray());
  } catch (error) { res.status(500).json({ message: error.message }); }
});
app.post("/api/maintenance", async (req, res) => {
  try {
    if (!requireAdmin(req, res)) return;
    const doc = { ...req.body, createdAt: now(), updatedAt: now() };
    const result = await db.collection(collections.maintenance).insertOne(doc);
    if (doc.status !== "Completed" && doc.assetId) {
      await db.collection(collections.assets).updateOne({ _id: new ObjectId(doc.assetId) }, { $set: { status: "Maintenance", updatedAt: now() } });
    }
    await logAction(getUserFromRequest(req), "Maintenance", "Created maintenance record");
    await addNotification(`Maintenance ${doc.status || "scheduled"}: ${doc.assetName || "Asset"}`, "Maintenance");
    res.status(201).json(await db.collection(collections.maintenance).findOne({ _id: result.insertedId }));
  } catch (error) { res.status(500).json({ message: error.message }); }
});
app.delete("/api/maintenance/:id", async (req, res) => {
  try {
    if (!requireAdmin(req, res)) return;
    await db.collection(collections.maintenance).deleteOne({ _id: new ObjectId(req.params.id) });
    await logAction(getUserFromRequest(req), "Maintenance", "Deleted maintenance record");
    res.json({ message: "Deleted successfully" });
  } catch (error) { res.status(500).json({ message: error.message }); }
});

app.get("/api/audit", async (req, res) => {
  try {
    if (!requireAdmin(req, res)) return;
    const logs = await db.collection(collections.audit).find().sort({ createdAt: -1 }).limit(200).toArray();
    res.json(logs);
  } catch (error) { res.status(500).json({ message: error.message }); }
});
app.get("/api/notifications", async (req, res) => {
  try {
    const notes = await db.collection(collections.notifications).find().sort({ createdAt: -1 }).limit(20).toArray();
    res.json(notes);
  } catch (error) { res.status(500).json({ message: error.message }); }
});
app.get("/api/dashboard", async (req, res) => {
  try {
    const user = getUserFromRequest(req);
    const userFilter = isAdmin(req) ? {} : { requesterEmail: user.email };
    const [totalUsers, totalDepartments, totalAssets, issuedAssets, maintenanceCount, returnCount, notifications] = await Promise.all([
      isAdmin(req) ? db.collection(collections.users).countDocuments() : Promise.resolve(0),
      isAdmin(req) ? db.collection(collections.departments).countDocuments() : Promise.resolve(0),
      db.collection(collections.assets).countDocuments(),
      isAdmin(req) ? db.collection(collections.assets).countDocuments({ status: "Issued" }) : db.collection(collections.issuance).countDocuments(userFilter),
      isAdmin(req) ? db.collection(collections.maintenance).countDocuments() : Promise.resolve(0),
      db.collection(collections.returns).countDocuments(userFilter),
      db.collection(collections.notifications).find().sort({ createdAt: -1 }).limit(5).toArray()
    ]);
    res.json({ totalUsers, totalDepartments, totalAssets, issuedAssets, maintenanceCount, returnCount, notifications, role: user.role });
  } catch (error) { res.status(500).json({ message: error.message }); }
});
app.get("/api/reports", async (req, res) => {
  try {
    if (!requireAdmin(req, res)) return;
    const [users, departments, assets, issuance, returns, maintenance] = await Promise.all([
      db.collection(collections.users).countDocuments(),
      db.collection(collections.departments).countDocuments(),
      db.collection(collections.assets).countDocuments(),
      db.collection(collections.issuance).countDocuments(),
      db.collection(collections.returns).countDocuments(),
      db.collection(collections.maintenance).countDocuments()
    ]);
    const statusSummary = await db.collection(collections.assets).aggregate([{ $group: { _id: "$status", count: { $sum: 1 } } }]).toArray();
    res.json({ users, departments, assets, issuance, returns, maintenance, statusSummary });
  } catch (error) { res.status(500).json({ message: error.message }); }
});

async function seedDefaults() {
  const userCount = await db.collection(collections.users).countDocuments();
  if (userCount === 0) {
    await db.collection(collections.users).insertOne({
      name: "System Administrator",
      email: "admin@aims.com",
      password: "admin123",
      role: "Admin",
      department: "IT Department",
      createdAt: now(),
      updatedAt: now()
    });
    await addNotification("Default admin account created: admin@aims.com / admin123", "Authentication");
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
