const { MongoClient } = require("mongodb");
const bcrypt = require("bcryptjs");
require("dotenv").config();

async function reset() {
  const client = new MongoClient(process.env.MONGO_URI);
  try {
    await client.connect();
    const db = client.db(process.env.DB_NAME || "AIMS");
    const hashedPassword = await bcrypt.hash("admin123", 10);
    const res = await db.collection("users").updateOne(
      { email: "admin@aims.com" },
      { $set: { password: hashedPassword, role: "Admin" } }
    );
    console.log("Updated admin with hashed password:", res.modifiedCount);
  } catch (err) {
    console.error(err);
  } finally {
    await client.close();
  }
}
reset();
