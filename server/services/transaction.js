import mongoose from "mongoose";

export async function withTransaction(operation) {
  const session = await mongoose.startSession();

  try {
    return await session.withTransaction(() => operation(session));
  } finally {
    await session.endSession();
  }
}
