import { timingSafeEqual } from "node:crypto";
import { HttpError } from "../utils/httpError.js";

const SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);

export function requireCsrf(request, _response, next) {
  if (
    SAFE_METHODS.has(request.method) ||
    (!request.cookies?.farm2home_access && !request.cookies?.farm2home_refresh)
  ) {
    return next();
  }

  const cookieToken = request.cookies.farm2home_csrf;
  const headerToken = request.get("x-csrf-token");
  if (
    !cookieToken ||
    !headerToken ||
    cookieToken.length !== headerToken.length ||
    !timingSafeEqual(Buffer.from(cookieToken), Buffer.from(headerToken))
  ) {
    return next(new HttpError(403, "CSRF token is missing or invalid"));
  }

  return next();
}
