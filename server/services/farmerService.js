import { Farm, User } from "../models/index.js";
import { HttpError } from "../utils/httpError.js";

export async function getFarmerOverview(userId) {
  const [user, farm] = await Promise.all([
    User.findById(userId).select("name email phone role status"),
    Farm.findOne({ farmer: userId }),
  ]);
  if (!user || user.role !== "farmer") {
    throw new HttpError(404, "Farmer profile was not found");
  }
  return { user, farm };
}

export async function updateFarmerProfile(userId, fields) {
  const user = await User.findOneAndUpdate(
    { _id: userId, role: "farmer" },
    { $set: fields },
    { new: true, runValidators: true, select: "name email phone role status" },
  );
  if (!user) {
    throw new HttpError(404, "Farmer profile was not found");
  }
  return user;
}

export async function getOwnFarm(farmerId) {
  return Farm.findOne({ farmer: farmerId });
}

export async function saveOwnFarm(farmerId, fields) {
  const farmer = await User.exists({ _id: farmerId, role: "farmer", status: "active" });
  if (!farmer) {
    throw new HttpError(404, "Active farmer account was not found");
  }

  const farm = await Farm.findOneAndUpdate(
    { farmer: farmerId },
    {
      $set: {
        ...fields,
        verificationStatus: "pending",
      },
      $unset: { reviewedBy: 1, reviewedAt: 1, reviewNote: 1 },
    },
    { new: true, upsert: true, runValidators: true, setDefaultsOnInsert: true },
  );
  return farm;
}
