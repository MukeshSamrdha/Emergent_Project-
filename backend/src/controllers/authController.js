import { env } from '../config/env.js';
import * as authService from '../services/authService.js';
import { getCurrentOrganization } from '../services/organizationService.js';
import { User } from '../models/User.js';

const REFRESH_COOKIE_NAME = 'sp_refresh_token';

function setRefreshCookie(res, refreshToken) {
  res.cookie(REFRESH_COOKIE_NAME, refreshToken, {
    httpOnly: true,
    secure: env.cookieSecure,
    sameSite: 'lax',
    path: '/api/v1/auth',
    maxAge: env.jwtRefreshExpiresDays * 24 * 60 * 60 * 1000,
  });
}

function clearRefreshCookie(res) {
  res.clearCookie(REFRESH_COOKIE_NAME, {
    httpOnly: true,
    secure: env.cookieSecure,
    sameSite: 'lax',
    path: '/api/v1/auth',
  });
}

function extractMeta(req) {
  return {
    requestId: req.requestId,
    userAgent: req.headers['user-agent'] || '',
    ipAddress: req.ip || '',
  };
}

export async function registerBusiness(req, res) {
  const result = await authService.registerBusiness(req.body, extractMeta(req));
  setRefreshCookie(res, result.refreshToken);
  res.status(201).json({
    success: true,
    data: {
      user: result.user,
      organization: result.organization,
      accessToken: result.accessToken,
      verificationTokenDevPreview: result.verificationTokenDevPreview,
    },
    requestId: req.requestId,
  });
}

export async function login(req, res) {
  const result = await authService.login(req.body, extractMeta(req));
  setRefreshCookie(res, result.refreshToken);
  res.status(200).json({
    success: true,
    data: {
      user: result.user,
      organization: result.organization,
      accessToken: result.accessToken,
    },
    requestId: req.requestId,
  });
}

export async function refresh(req, res) {
  const rawToken = req.cookies?.[REFRESH_COOKIE_NAME];
  const result = await authService.refreshSession(rawToken, extractMeta(req));
  setRefreshCookie(res, result.refreshToken);
  res.status(200).json({
    success: true,
    data: {
      accessToken: result.accessToken,
      user: result.user,
    },
    requestId: req.requestId,
  });
}

export async function logout(req, res) {
  const rawToken = req.cookies?.[REFRESH_COOKIE_NAME];
  await authService.logoutSession(rawToken, req.auth || null);
  clearRefreshCookie(res);
  res.status(200).json({
    success: true,
    data: { loggedOut: true },
    requestId: req.requestId,
  });
}

export async function verifyEmail(req, res) {
  const data = await authService.verifyEmailToken(req.body.token);
  res.status(200).json({ success: true, data, requestId: req.requestId });
}

export async function forgotPassword(req, res) {
  const data = await authService.requestPasswordReset(req.body.email);
  res.status(200).json({ success: true, data, requestId: req.requestId });
}

export async function resetPassword(req, res) {
  const data = await authService.resetPassword(req.body.token, req.body.newPassword);
  clearRefreshCookie(res);
  res.status(200).json({ success: true, data, requestId: req.requestId });
}

export async function getMe(req, res) {
  const user = await User.findById(req.auth.userId).lean();
  const organization = req.auth.organizationId
    ? await getCurrentOrganization(req.auth.organizationId)
    : null;
  res.status(200).json({
    success: true,
    data: {
      user: authService.sanitizeUser(user),
      organization,
    },
    requestId: req.requestId,
  });
}

export async function listSessions(req, res) {
  const sessions = await authService.listUserSessions(req.auth.userId);
  res.status(200).json({ success: true, data: sessions, requestId: req.requestId });
}

export async function revokeSession(req, res) {
  const data = await authService.revokeUserSession(req.auth.userId, req.params.sessionId);
  res.status(200).json({ success: true, data, requestId: req.requestId });
}
