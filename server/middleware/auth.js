import jwt from "jsonwebtoken";
import { RefreshSession, User } from "../models/index.js";
import { HttpError } from "../utils/httpError.js";

function accessSecret() {
  const secret = process.env.JWT_ACCESS_SECRET;
  if (!secret || secret.startsWith("replace-with-") || secret.length < 32) {
    throw new Error("JWT_ACCESS_SECRET must be configured with at least 32 characters");
  }
  return secret;
}

function getAccessToken(request) {
  const authorization = request.get("authorization");
  if (authorization?.startsWith("Bearer ")) {
    return authorization.slice(7);
  }
  return request.cookies?.farm2home_access;
}

export async function authenticate(request, _response, next) {
  try {
    const token = getAccessToken(request);
    if (!token) {
      throw new HttpError(401, "Authentication is required");
    }

    const secret = accessSecret();
    let payload;
    try {
      payload = jwt.verify(token, secret, {
        algorithms: ["HS256"],
        issuer: "farm2home",
        audience: "farm2home-api",
      });
    } catch {
      throw new HttpError(401, "Authentication token is invalid or expired");
    }

    const [user, activeSession] = await Promise.all([
      User.findById(payload.sub).select("name email phone role status addresses"),
      RefreshSession.exists({
        _id: payload.sid,
        user: payload.sub,
        revokedAt: null,
        expiresAt: { $gt: new Date() },
      }),
    ]);

    if (!user || user.status !== "active" || !activeSession || user.role !== payload.role) {
      throw new HttpError(401, "Authentication session is no longer active");
    }

    request.user = user;
    return next();
  } catch (error) {
    return next(error);
  }
}

export function requireRole(...roles) {
  return function authorizeRole(request, _response, next) {
    if (!request.user || !roles.includes(request.user.role)) {
      return next(new HttpError(403, "You are not authorized to perform this action"));
    }
    return next();
  };
}
