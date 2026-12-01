import type { Request, Response, NextFunction } from 'express'
import type { Pool } from 'pg'
import { registerProfessional } from '../services/registration.js'

export function registrationController(pool: Pool) {
  return async (req: Request, res: Response, next: NextFunction) => {
    try {
      const result = await registerProfessional(pool, req.body)
      const rawUsername =
        typeof req.body === 'object' &&
        req.body !== null &&
        'username' in req.body &&
        typeof req.body.username === 'string'
          ? req.body.username.trim().toLowerCase()
          : ''
      if (/^[a-z0-9._]{3,30}$/.test(rawUsername)) {
        res.locals.actor = {
          id: result.account.id,
          username: rawUsername,
          role: 'professional',
        }
      }
      res.status(201).json(result)
    } catch (error) {
      next(error)
    }
  }
}
