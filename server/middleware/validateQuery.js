import { HttpError } from "../utils/httpError.js";

export function validateQuery(schema) {
  return function validateRequestQuery(request, _response, next) {
    const result = schema.safeParse(request.query);
    if (!result.success) {
      return next(
        new HttpError(
          400,
          result.error.issues.map((issue) => issue.message).join("; "),
        ),
      );
    }

    request.validatedQuery = result.data;
    return next();
  };
}
