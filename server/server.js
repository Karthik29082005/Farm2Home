import "dotenv/config";
import app from "./app.js";
import { connectDatabase } from "./config/database.js";

const port = Number(process.env.PORT ?? 5000);

try {
  await connectDatabase();
  app.listen(port, () => {
    console.log(`Farm2Home API listening on port ${port}`);
  });
} catch (error) {
  console.error("Farm2Home API could not start:", error.message);
  process.exitCode = 1;
}
