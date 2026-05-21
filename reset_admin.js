const { MongoClient } = require("mongodb");
require("dotenv").config();

async function reset() {
  const client = new MongoClient(process.env.MONGO_URI);
  try {
    await client.connect();
    const db = client.db(process.env.DB_NAME || "AIMS");
    const res = await db.collection("users").updateOne(
      { email: "admin@aims.com" },
      { $set: { password: "admin123", role: "Admin" } }
    );
    console.log("Updated admin:", res.modifiedCount);
  } catch (err) {
    console.error(err);
  } finally {
    await client.close();
  }
}
reset();
