import "dotenv/config";
import bcrypt from "bcrypt";
import { connectDatabase, disconnectDatabase } from "../config/database.js";
import { User } from "../models/index.js";

const { ADMIN_EMAIL, ADMIN_NAME, ADMIN_PASSWORD } = process.env;

if (!ADMIN_EMAIL || !ADMIN_NAME || !ADMIN_PASSWORD || ADMIN_PASSWORD.length < 12) {
  throw new Error(
    "Set ADMIN_EMAIL, ADMIN_NAME, and an ADMIN_PASSWORD of at least 12 characters before provisioning",
  );
}

try {
  await connectDatabase();
  const email = ADMIN_EMAIL.trim().toLowerCase();
  if (await User.exists({ email })) {
    throw new Error("An account with this email already exists; refusing to change its role");
  }

  await User.create({
    name: ADMIN_NAME.trim(),
    email,
    passwordHash: await bcrypt.hash(ADMIN_PASSWORD, 12),
    role: "admin",
  });
  console.log("Admin account provisioned.");
} finally {
  await disconnectDatabase();
}
