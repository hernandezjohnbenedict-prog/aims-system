const { MongoClient } = require("mongodb");
const bcrypt = require("bcryptjs");
require("dotenv").config();

async function run() {
  const client = new MongoClient(process.env.MONGO_URI);
  try {
    // 1. Check current password state in DB
    await client.connect();
    const db = client.db(process.env.DB_NAME || "AIMS");
    let user = await db.collection("users").findOne({ email: "jbnh3734@gmail.com" });
    if (!user) {
      console.log("User jbnh3734@gmail.com not found. Seeding first.");
      await db.collection("users").insertOne({
        email: "jbnh3734@gmail.com",
        password: "Benedict22",
        role: "User",
        name: "Test User",
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString()
      });
      user = await db.collection("users").findOne({ email: "jbnh3734@gmail.com" });
    }
    console.log("Before login - Password stored in DB:", user.password);

    // 2. Perform Login Request via HTTP fetch
    const loginRes = await fetch("http://localhost:5000/api/auth/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: "jbnh3734@gmail.com", password: "Benedict22" })
    });
    console.log("Login HTTP Status:", loginRes.status);
    const body = await loginRes.json();
    console.log("Login Response Body:", body);

    // 3. Check password state in DB after login
    const updatedUser = await db.collection("users").findOne({ email: "jbnh3734@gmail.com" });
    console.log("After login - Password stored in DB:", updatedUser.password);
    const isHashedNow = updatedUser.password.startsWith("$2a$") || updatedUser.password.startsWith("$2b$") || updatedUser.password.startsWith("$2y$");
    console.log("Is password hashed now?", isHashedNow);
    const matchesHashed = await bcrypt.compare("Benedict22", updatedUser.password);
    console.log("Does bcrypt.compare match?", matchesHashed);
  } catch (e) {
    console.error(e);
  } finally {
    await client.close();
  }
}
run();
