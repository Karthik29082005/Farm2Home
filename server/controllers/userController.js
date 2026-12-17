import bcrypt from "bcrypt";
import { User } from "../models/index.js";
import { HttpError } from "../utils/httpError.js";

export async function getProfile(request, response) {
  response.status(200).json({ user: request.user });
}

export async function updateProfile(request, response) {
  const { name, phone } = request.validatedBody;
  if (name !== undefined) request.user.name = name;
  if (phone !== undefined) request.user.phone = phone || undefined;
  await request.user.save();
  response.status(200).json({ user: request.user });
}

export async function addAddress(request, response) {
  request.user.addresses.push(request.validatedBody);
  await request.user.save();
  response.status(201).json({ addresses: request.user.addresses });
}

export async function updateAddress(request, response) {
  const address = request.user.addresses.id(request.params.addressId);
  if (!address) {
    throw new HttpError(404, "Address was not found");
  }
  Object.assign(address, request.validatedBody);
  await request.user.save();
  response.status(200).json({ addresses: request.user.addresses });
}

export async function deleteAddress(request, response) {
  const address = request.user.addresses.id(request.params.addressId);
  if (!address) {
    throw new HttpError(404, "Address was not found");
  }
  address.deleteOne();
  await request.user.save();
  response.status(200).json({ addresses: request.user.addresses });
}

export async function provisionDeliveryPartner(request, response) {
  const { name, email, password } = request.validatedBody;
  const passwordHash = await bcrypt.hash(password, 12);
  const partner = await User.create({
    name,
    email,
    passwordHash,
    role: "delivery",
  });
  response.status(201).json({
    user: {
      id: partner._id.toString(),
      name: partner.name,
      email: partner.email,
      role: partner.role,
      status: partner.status,
    },
  });
}
