const fs = require("node:fs");
const envPath = require("node:path").join(__dirname, ".env");
const direct = process.env.DIRECT_URL;
const database = process.env.DIRECT_URL;
if (!direct || !database) throw new Error("Supply both the target database URL and DIRECT_URL");
const content = fs.readFileSync(envPath, "utf8");
const updated = content.replace(/^(DATABASE_URL|DIRECT_URL|POSTGRES_PRISMA_URL|POSTGRES_URL)=.*$/gm,
  (_, key) => key + "=" + JSON.stringify(["DIRECT_URL", "POSTGRES_URL"].includes(key) ? direct : database));
fs.writeFileSync(envPath, updated);
