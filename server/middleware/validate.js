import { HttpError } from "../utils/httpError.js";

export function validateBody(schema) {
  return function validateRequestBody(request, _response, next) {
    const result = schema.safeParse(request.body);
    if (!result.success) {
      return next(
        new HttpError(
          400,
          result.error.issues.map((issue) => issue.message).join("; "),
        ),
      );
    }

    request.validatedBody = result.data;
    return next();
  };
}
