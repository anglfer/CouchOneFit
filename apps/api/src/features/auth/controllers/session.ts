import type { RequestHandler } from 'express'
import type { Pool } from 'pg'
import {
  bearerToken,
  clearSessionCookies,
  cookies,
  setSessionCookies,
} from '../middleware/session-http.js'
import { publicAccount } from '../services/account.js'
import {
  loginAccount,
  logoutAccount,
  refreshAccount,
} from '../services/session.js'
import { AuthError, invalidSession } from '../types/errors.js'
import { logger } from '../../../shared/utils/logger.js'
import {
  formatCustomLog,
  formatMexicoTimestamp,
  type LogActor,
} from '../../../shared/utils/activity-log.js'
import {
  validateLogoutPayload,
  validateRefreshPayload,
} from '../validators/login.js'

function authActionLabel(event: string, audience: 'web' | 'client'): string {
  switch (event) {
    case 'auth.login_succeeded':
      return audience === 'client'
        ? 'Inició sesión en la app móvil'
        : 'Inició sesión en la Web'
    case 'auth.refresh_succeeded':
      return audience === 'client'
        ? 'Renovó su sesión móvil'
        : 'Renovó su sesión web'
    case 'auth.logout':
      return audience === 'client'
        ? 'Cerró sesión en la app móvil'
        : 'Cerró sesión en la Web'
    default:
      return event
  }
}

function logAuth(
  event: string,
  res: { locals: { requestId?: unknown; synthetic?: unknown; actor?: unknown } },
  audience: 'web' | 'client',
  account?: { id: string; username?: string; role: string },
) {
  const localTime = formatMexicoTimestamp()
  const actionLabel = authActionLabel(event, audience)
  const synthetic = res.locals.synthetic === true
  const actor =
    account?.username !== undefined
      ? { username: account.username, role: account.role as LogActor['role'] }
      : undefined
  logger.info(event, {
    requestId: res.locals.requestId,
    audience,
    ...(account ? { accountId: account.id, role: account.role } : {}),
    ...(actor ? { actor: actor.username, actorRole: actor.role } : {}),
    localTime,
    actionLabel,
    customLog: formatCustomLog({
      localTime,
      actor,
      synthetic,
      actionLabel,
      operation: event,
    }),
    ...(synthetic ? { synthetic: true } : {}),
  })
}

export function loginController(
  pool: Pool,
  now?: () => Date,
): RequestHandler {
  return async (req, res, next) => {
    try {
      const session = await loginAccount(pool, req.body, 'web', now?.())
      setSessionCookies(res, session)
      res.locals.actor = {
        id: session.account.id,
        username: session.account.username,
        role: session.account.role,
      }
      logAuth('auth.login_succeeded', res, 'web', session.account)
      res.json({ account: session.account })
    } catch (error) {
      next(error)
    }
  }
}

export function clientLoginController(
  pool: Pool,
  now?: () => Date,
): RequestHandler {
  return async (req, res, next) => {
    try {
      const session = await loginAccount(pool, req.body, 'client', now?.())
      res.locals.actor = {
        id: session.account.id,
        username: session.account.username,
        role: session.account.role,
      }
      logAuth('auth.login_succeeded', res, 'client', session.account)
      res.json({
        account: session.account,
        session: {
          accessToken: session.access,
          refreshToken: session.refresh,
          expiresAt: session.expiresAt.toISOString(),
        },
      })
    } catch (error) {
      next(error)
    }
  }
}

export function refreshController(
  pool: Pool,
  now?: () => Date,
): RequestHandler {
  return async (req, res, next) => {
    try {
      const session = await refreshAccount(
        pool,
        cookies(req).cof_refresh,
        'web',
        now?.(),
      )
      if (!session) {
        clearSessionCookies(res)
        throw invalidSession()
      }
      setSessionCookies(res, session)
      res.locals.actor = {
        id: session.account.id,
        username: session.account.username,
        role: session.account.role,
      }
      logAuth('auth.refresh_succeeded', res, 'web', session.account)
      res.json({ account: session.account })
    } catch (error) {
      if (error instanceof AuthError && error.status === 401) {
        clearSessionCookies(res)
      }
      next(error)
    }
  }
}

export function clientRefreshController(
  pool: Pool,
  now?: () => Date,
): RequestHandler {
  return async (req, res, next) => {
    try {
      const refreshToken = validateRefreshPayload(req.body)
      const session = await refreshAccount(pool, refreshToken, 'client', now?.())
      if (!session) throw invalidSession()
      res.locals.actor = {
        id: session.account.id,
        username: session.account.username,
        role: session.account.role,
      }
      logAuth('auth.refresh_succeeded', res, 'client', session.account)
      res.json({
        account: session.account,
        session: {
          accessToken: session.access,
          refreshToken: session.refresh,
          expiresAt: session.expiresAt.toISOString(),
        },
      })
    } catch (error) {
      next(error)
    }
  }
}

export function logoutController(
  pool: Pool,
  now?: () => Date,
): RequestHandler {
  return async (req, res, next) => {
    try {
      const jar = cookies(req)
      const actor = await logoutAccount(pool, jar.cof_refresh, jar.cof_access, now?.())
      clearSessionCookies(res)
      if (actor) res.locals.actor = actor
      logAuth('auth.logout', res, 'web', actor ?? undefined)
      res.status(204).end()
    } catch (error) {
      next(error)
    }
  }
}

export function clientLogoutController(
  pool: Pool,
  now?: () => Date,
): RequestHandler {
  return async (req, res, next) => {
    try {
      const refreshToken = validateLogoutPayload(req.body)
      const actor = await logoutAccount(pool, refreshToken, bearerToken(req), now?.())
      if (actor) res.locals.actor = actor
      logAuth('auth.logout', res, 'client', actor ?? undefined)
      res.status(204).end()
    } catch (error) {
      next(error)
    }
  }
}

export const sessionController: RequestHandler = (req, res) => {
  res.json({ account: publicAccount(req.identity!) })
}
