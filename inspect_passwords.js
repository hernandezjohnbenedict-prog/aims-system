const { MongoClient } = require("mongodb");
const bcrypt = require("bcryptjs");
require("dotenv").config();

async function check() {
  const client = new MongoClient(process.env.MONGO_URI);
  try {
    await client.connect();
    const db = client.db(process.env.DB_NAME || "AIMS");
    const users = await db.collection("users").find({}).toArray();
    for (const u of users) {
      let isPlain = false;
      let matchesDefault = false;
      try {
        if (u.password) {
          matchesDefault = await bcrypt.compare("admin123", u.password);
        }
      } catch (e) {}
      if (u.password && (u.password === "admin123" || !u.password.startsWith("$2"))) {
        isPlain = true;
      }
      console.log(`Email: ${u.email}`);
      console.log(`  Role: ${u.role}`);
      console.log(`  Password field: ${u.password}`);
      console.log(`  Is plain text/unhashed? ${isPlain}`);
      console.log(`  Matches bcrypt("admin123")? ${matchesDefault}`);
    }
  } catch (err) {
    console.error(err);
  } finally {
    await client.close();
  }
}
check();
