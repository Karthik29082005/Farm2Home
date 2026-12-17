import { createHmac, randomBytes } from "node:crypto";
import bcrypt from "bcrypt";
import jwt from "jsonwebtoken";
import mongoose from "mongoose";
import { RefreshSession, User } from "../models/index.js";
import { HttpError } from "../utils/httpError.js";

const ACCESS_COOKIE = "farm2home_access";
const REFRESH_COOKIE = "farm2home_refresh";
const CSRF_COOKIE = "farm2home_csrf";
const ACCESS_TTL_MS = 15 * 60 * 1000;
const REFRESH_TTL_MS = 30 * 24 * 60 * 60 * 1000;
const BCRYPT_ROUNDS = 12;

function requiredSecret(name) {
  const secret = process.env[name];
  if (!secret || secret.startsWith("replace-with-") || secret.length < 32) {
    throw new Error(`${name} must be configured with at least 32 characters`);
  }
  return secret;
}

function cookieOptions(maxAge) {
  return {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge,
  };
}

function hashRefreshToken(token) {
  return createHmac("sha256", requiredSecret("JWT_REFRESH_SECRET"))
    .update(token)
    .digest("hex");
}

function publicUser(user) {
  return {
    id: user._id.toString(),
    name: user.name,
    email: user.email,
    phone: user.phone,
    role: user.role,
    status: user.status,
    addresses: user.addresses,
  };
}

async function createSession(user, session) {
  const refreshToken = randomBytes(48).toString("base64url");
  const refreshSession = await RefreshSession.create(
    [
      {
        user: user._id,
        tokenHash: hashRefreshToken(refreshToken),
        expiresAt: new Date(Date.now() + REFRESH_TTL_MS),
      },
    ],
    { session },
  );
  const accessToken = jwt.sign(
    { role: user.role, sid: refreshSession[0]._id.toString() },
    requiredSecret("JWT_ACCESS_SECRET"),
    {
      subject: user._id.toString(),
      expiresIn: "15m",
      issuer: "farm2home",
      audience: "farm2home-api",
      algorithm: "HS256",
    },
  );

  return { accessToken, refreshToken };
}

export function setSessionCookies(response, tokens) {
  response.cookie(ACCESS_COOKIE, tokens.accessToken, cookieOptions(ACCESS_TTL_MS));
  response.cookie(REFRESH_COOKIE, tokens.refreshToken, cookieOptions(REFRESH_TTL_MS));
  response.cookie(CSRF_COOKIE, randomBytes(24).toString("base64url"), {
    ...cookieOptions(REFRESH_TTL_MS),
    httpOnly: false,
  });
}

export function clearSessionCookies(response) {
  for (const name of [ACCESS_COOKIE, REFRESH_COOKIE, CSRF_COOKIE]) {
    response.clearCookie(name, cookieOptions(0));
  }
}

export async function registerUser({ name, email, password, role }) {
  if (!["customer", "farmer"].includes(role)) {
    throw new HttpError(400, "Public registration is limited to customers and farmers");
  }

  const passwordHash = await bcrypt.hash(password, BCRYPT_ROUNDS);
  const mongoSession = await mongoose.startSession();
  try {
    let result;
    await mongoSession.withTransaction(async () => {
      const [user] = await User.create(
        [{ name, email, passwordHash, role }],
        { session: mongoSession },
      );
      const tokens = await createSession(user, mongoSession);
      result = { user: publicUser(user), tokens };
    });
    return result;
  } finally {
    await mongoSession.endSession();
  }
}

export async function loginUser({ email, password }, requiredRole) {
  const user = await User.findOne({ email: email.toLowerCase() }).select("+passwordHash");
  const passwordMatches = user
    ? await bcrypt.compare(password, user.passwordHash)
    : (await bcrypt.hash(password, BCRYPT_ROUNDS), false);
  if (!user || !passwordMatches || user.status !== "active") {
    throw new HttpError(401, "Email or password is incorrect");
  }
  if (requiredRole && user.role !== requiredRole) {
    throw new HttpError(403, "You are not authorized to sign in here");
  }

  const mongoSession = await mongoose.startSession();
  try {
    let tokens;
    await mongoSession.withTransaction(async () => {
      tokens = await createSession(user, mongoSession);
    });
    return { user: publicUser(user), tokens };
  } finally {
    await mongoSession.endSession();
  }
}

export async function refreshUserSession(refreshToken) {
  if (!refreshToken) {
    throw new HttpError(401, "Refresh session is missing");
  }

  const tokenHash = hashRefreshToken(refreshToken);
  const mongoSession = await mongoose.startSession();
  try {
    let result;
    await mongoSession.withTransaction(async () => {
      const current = await RefreshSession.findOne({
        tokenHash,
        revokedAt: null,
        expiresAt: { $gt: new Date() },
      })
        .session(mongoSession)
        .select("+tokenHash");
      if (!current) {
        throw new HttpError(401, "Refresh session is invalid or expired");
      }

      const user = await User.findById(current.user).session(mongoSession);
      if (!user || user.status !== "active") {
        throw new HttpError(401, "Account is not active");
      }

      current.revokedAt = new Date();
      await current.save({ session: mongoSession });
      const tokens = await createSession(user, mongoSession);
      result = { user: publicUser(user), tokens };
    });
    return result;
  } finally {
    await mongoSession.endSession();
  }
}

export async function logoutUser(refreshToken) {
  if (!refreshToken) {
    return;
  }
  await RefreshSession.updateOne(
    { tokenHash: hashRefreshToken(refreshToken), revokedAt: null },
    { $set: { revokedAt: new Date() } },
  );
}

