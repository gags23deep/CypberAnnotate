import { ForbiddenException } from '@nestjs/common';
import { CsrfMiddleware } from './csrf.middleware';

/**
 * Tests for CSRF protection middleware.
 *
 * PRD Section 10.6:
 *  - "CSRF protection via SameSite cookies + CSRF tokens"
 */
describe('CsrfMiddleware', () => {
  let middleware: CsrfMiddleware;

  beforeEach(() => {
    middleware = new CsrfMiddleware();
  });

  function createMocks(overrides: {
    method?: string;
    path?: string;
    signedCookies?: Record<string, string>;
    headers?: Record<string, string>;
  }) {
    const req = {
      method: overrides.method || 'GET',
      path: overrides.path || '/api/v1/annotations',
      signedCookies: overrides.signedCookies || {},
      headers: overrides.headers || {},
    } as any;

    const cookies: Record<string, any> = {};
    const res = {
      cookie: jest.fn((name: string, value: any, opts: any) => {
        cookies[name] = value;
      }),
    } as any;

    const next = jest.fn();
    return { req, res, next, cookies };
  }

  it('should pass GET requests without validation', () => {
    const { req, res, next } = createMocks({ method: 'GET' });
    middleware.use(req, res, next);
    expect(next).toHaveBeenCalled();
  });

  it('should pass HEAD requests without validation', () => {
    const { req, res, next } = createMocks({ method: 'HEAD' });
    middleware.use(req, res, next);
    expect(next).toHaveBeenCalled();
  });

  it('should pass OPTIONS requests without validation', () => {
    const { req, res, next } = createMocks({ method: 'OPTIONS' });
    middleware.use(req, res, next);
    expect(next).toHaveBeenCalled();
  });

  it('should exempt LTI endpoints from CSRF', () => {
    const { req, res, next } = createMocks({
      method: 'POST',
      path: '/lti/callback',
    });
    middleware.use(req, res, next);
    expect(next).toHaveBeenCalled();
  });

  it('should set CSRF cookie on first request', () => {
    const { req, res, next } = createMocks({ method: 'GET' });
    middleware.use(req, res, next);
    expect(res.cookie).toHaveBeenCalledWith(
      '_csrf',
      expect.any(String),
      expect.objectContaining({
        httpOnly: false,
        signed: true,
        sameSite: 'lax',
      }),
    );
  });

  it('should pass Bearer token POST without CSRF header', () => {
    const { req, res, next } = createMocks({
      method: 'POST',
      headers: { authorization: 'Bearer jwt-token-here' },
    });
    middleware.use(req, res, next);
    expect(next).toHaveBeenCalled();
  });

  it('should reject Bearer POST with mismatching CSRF token', () => {
    const { req, res, next } = createMocks({
      method: 'POST',
      signedCookies: { _csrf: 'token-A' },
      headers: {
        authorization: 'Bearer jwt-token',
        'x-csrf-token': 'token-B',
      },
    });
    expect(() => middleware.use(req, res, next)).toThrow(ForbiddenException);
  });

  it('should reject cookie-auth POST without CSRF header', () => {
    const { req, res, next } = createMocks({
      method: 'POST',
      signedCookies: { _csrf: 'valid-token' },
    });
    expect(() => middleware.use(req, res, next)).toThrow(ForbiddenException);
  });

  it('should pass cookie-auth POST with matching CSRF token', () => {
    const { req, res, next } = createMocks({
      method: 'POST',
      signedCookies: { _csrf: 'valid-token' },
      headers: { 'x-csrf-token': 'valid-token' },
    });
    middleware.use(req, res, next);
    expect(next).toHaveBeenCalled();
  });
});
