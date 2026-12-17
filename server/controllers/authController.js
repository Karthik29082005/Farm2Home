import {
  clearSessionCookies,
  loginUser,
  logoutUser,
  refreshUserSession,
  registerUser,
  setSessionCookies,
} from "../services/authService.js";

export async function register(request, response) {
  const result = await registerUser(request.validatedBody);
  setSessionCookies(response, result.tokens);
  response.status(201).json({ user: result.user });
}

export async function login(request, response) {
  const result = await loginUser(request.validatedBody);
  setSessionCookies(response, result.tokens);
  response.status(200).json({ user: result.user });
}

export async function refresh(request, response) {
  const result = await refreshUserSession(request.cookies.farm2home_refresh);
  setSessionCookies(response, result.tokens);
  response.status(200).json({ user: result.user });
}

export async function logout(request, response) {
  await logoutUser(request.cookies.farm2home_refresh);
  clearSessionCookies(response);
  response.status(204).end();
}

export function currentUser(request, response) {
  response.status(200).json({ user: request.user });
}
