function redactDiagnostic(value) {
  return String(value ?? "")
    .replace(/mongodb(?:\+srv)?:\/\/[^\s"'<>]+/gi, "[REDACTED_MONGODB_URI]")
    .replace(/\bfarm2home_(?:access|refresh|csrf)=([^\s;]+)/gi, "farm2home_[REDACTED]=[REDACTED]")
    .replace(/\b(password(?:Hash)?|token|secret|cookie|authorization|credential|api[_-]?key|signature)\b(\s*[:=]\s*)(?:"[^"]*"|'[^']*'|`[^`]*`|[^\s,;}\]]+)/gi, "$1$2[REDACTED]")
    .replace(/\beyJ[A-Za-z0-9_-]*\.[A-Za-z0-9_-]*\.[A-Za-z0-9_-]+\b/g, "[REDACTED_JWT]")
    .replace(/\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi, "[REDACTED_EMAIL]");
}

export function errorHandler(error, _request, response, next) {
  if (response.headersSent) {
    return next(error);
  }

  const status =
    error.status ??
    (error.name === "ValidationError" ? 400 : error.code === 11000 ? 409 : 500);
  if (status >= 500) {
    if (process.env.NODE_ENV === "development") {
      const name = redactDiagnostic(error.name || "Error");
      const message = redactDiagnostic(error.message || "");
      const stackLines = typeof error.stack === "string" ? error.stack.split("\n") : [];
      const safeStack = [
        `${name}: ${message}`,
        ...stackLines.slice(1).map(redactDiagnostic),
      ].join("\n");
      console.error("Request failed:", name, message);
      console.error(safeStack);
    } else {
      console.error("Request failed:", error.name);
    }
  }

  const message =
    error.status !== undefined
      ? error.message
      : error.code === 11000
        ? "A record with these details already exists"
        : error.name === "ValidationError"
          ? "Submitted data is invalid"
          : "An unexpected error occurred";
  response.status(status).json({
    error: {
      message,
    },
  });
}
