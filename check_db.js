const { MongoClient } = require("mongodb");
require("dotenv").config();

async function check() {
  const client = new MongoClient(process.env.MONGO_URI);
  try {
    await client.connect();
    const db = client.db(process.env.DB_NAME || "AIMS");
    const users = await db.collection("users").find({}).toArray();
    console.log("Found users:", users.map(u => ({ email: u.email, role: u.role })));
  } catch (err) {
    console.error(err);
  } finally {
    await client.close();
  }
}
check();
