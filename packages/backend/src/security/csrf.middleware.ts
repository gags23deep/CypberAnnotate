import { Injectable, NestMiddleware, ForbiddenException } from '@nestjs/common';
import { Request, Response, NextFunction } from 'express';
import { randomBytes } from 'crypto';

/**
 * CSRF protection middleware — double-submit cookie pattern.
 *
 * PRD Section 10.6:
 *  - "CSRF protection via SameSite cookies + CSRF tokens"
 *
 * How it works:
 *  1. On every response, set a signed `_csrf` cookie with a random token.
 *  2. The frontend reads this cookie and sends it back as X-CSRF-Token header.
 *  3. On state-changing requests (POST/PUT/DELETE/PATCH), validate that the
 *     header matches the cookie.
 *
 * Safe methods (GET, HEAD, OPTIONS) are exempt.
 * LTI endpoints are exempt because Canvas POSTs to them before the SPA loads.
 * Bearer-token-only APIs are partially protected by SameSite, but the
 * double-submit adds defense-in-depth per PRD 10.6.
 */
@Injectable()
export class CsrfMiddleware implements NestMiddleware {
  /** Routes exempt from CSRF (LTI launch uses Canvas-originated POST). */
  private static readonly EXEMPT_PREFIXES = [
    '/lti/',
    '/api/docs',
    '/.well-known/',
  ];

  private static readonly SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

  use(req: Request, res: Response, next: NextFunction) {
    // Always set/refresh the CSRF cookie so the SPA can read it
    let csrfToken = req.signedCookies?.['_csrf'];
    if (!csrfToken) {
      csrfToken = randomBytes(32).toString('hex');
      res.cookie('_csrf', csrfToken, {
        httpOnly: false, // Must be readable by JS for double-submit
        secure: process.env.NODE_ENV === 'production',
        sameSite: 'lax',
        signed: true,
        maxAge: 24 * 60 * 60 * 1000, // 24 hours
        path: '/',
      });
    }

    // Safe methods and exempt routes skip validation
    if (CsrfMiddleware.SAFE_METHODS.has(req.method)) {
      return next();
    }
    if (CsrfMiddleware.EXEMPT_PREFIXES.some((p) => req.path.startsWith(p))) {
      return next();
    }

    // Bearer-token APIs: if the request uses an Authorization header with
    // a Bearer token, CSRF risk is minimal (the token isn't sent by the
    // browser automatically). Still validate if a CSRF cookie exists.
    const authHeader = req.headers.authorization;
    if (authHeader?.startsWith('Bearer ')) {
      // Bearer token present — CSRF risk is low, but still check if cookie exists
      const headerToken = req.headers['x-csrf-token'] as string;
      if (csrfToken && headerToken && headerToken !== csrfToken) {
        throw new ForbiddenException('CSRF token mismatch');
      }
      return next();
    }

    // Cookie-based auth: CSRF token is required
    const headerToken = req.headers['x-csrf-token'] as string;
    if (!headerToken || headerToken !== csrfToken) {
      throw new ForbiddenException('CSRF token missing or invalid');
    }

    next();
  }
}
