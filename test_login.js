// Node 24 supports native fetch!
async function run() {
  try {
    const res = await fetch("http://localhost:5000/api/auth/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: "admin@aims.com", password: "admin123" })
    });
    console.log("Status:", res.status);
    console.log("Headers:", Object.fromEntries(res.headers.entries()));
    const body = await res.json();
    console.log("Body:", body);
  } catch (e) {
    console.error(e);
  }
}
run();
