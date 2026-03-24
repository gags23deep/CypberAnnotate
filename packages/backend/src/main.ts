import { NestFactory } from '@nestjs/core';
import { ValidationPipe } from '@nestjs/common';
import { SwaggerModule, DocumentBuilder } from '@nestjs/swagger';
import helmet from 'helmet';
import cookieParser from 'cookie-parser';
import { AppModule } from './app.module';
import { SanitizePipe } from './security/sanitize.pipe';
import { AuditInterceptor } from './audit/audit.interceptor';
import { AuditService } from './audit/audit.service';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);

  // ── Helmet — HTTP security headers (PRD 10.6) ─────────────────────────
  app.use(
    helmet({
      // Content Security Policy (PRD 10.6)
      contentSecurityPolicy: {
        directives: {
          defaultSrc: ["'self'"],
          scriptSrc: ["'self'", "'unsafe-inline'", "'unsafe-eval'"],
          styleSrc: ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'],
          imgSrc: ["'self'", 'data:', 'blob:', 'https://*.amazonaws.com'],
          fontSrc: ["'self'", 'https://fonts.gstatic.com'],
          connectSrc: [
            "'self'",
            'wss:',
            'ws:',
            'https://*.instructure.com',
            'https://canvas.uw.edu',
          ],
          frameSrc: ["'self'", 'https://*.instructure.com', 'https://canvas.uw.edu'],
          frameAncestors: [
            "'self'",
            'https://*.instructure.com',
            'https://canvas.uw.edu',
          ],
          objectSrc: ["'none'"],
          baseUri: ["'self'"],
          formAction: ["'self'", 'https://*.instructure.com'],
        },
      },
      // Clickjacking protection — allow Canvas iframe embedding (PRD 10.6)
      // X-Frame-Options is set via frameAncestors above; disable the
      // default DENY header so Canvas can embed us.
      xFrameOptions: false,
      // Strict-Transport-Security — TLS 1.3 (PRD 10.5)
      strictTransportSecurity: {
        maxAge: 63072000, // 2 years
        includeSubDomains: true,
        preload: true,
      },
      // Disable powered-by header
      hidePoweredBy: true,
      // Prevent MIME sniffing
      noSniff: undefined,
      // Referrer policy
      referrerPolicy: { policy: 'strict-origin-when-cross-origin' },
    }),
  );

  // ── Cookie parser (PRD 10.6: secure cookies) ──────────────────────────
  app.use(cookieParser(process.env.COOKIE_SECRET || process.env.JWT_SECRET || 'dev-cookie-secret'));

  // ── CSRF protection — double-submit cookie (PRD 10.6) ────────────────
  const { CsrfMiddleware } = require('./security/csrf.middleware');
  const csrfMiddleware = new CsrfMiddleware();
  app.use((req: any, res: any, next: any) => csrfMiddleware.use(req, res, next));

  // ── CORS — Canvas domains only (PRD 10.6) ────────────────────────────
  app.enableCors({
    origin: (origin: string | undefined, callback: Function) => {
      const allowed = (process.env.CORS_ORIGINS || 'http://localhost:5173')
        .split(',')
        .map((s) => s.trim());

      // Allow requests with no origin (server-to-server, curl, etc.)
      if (!origin) return callback(null, true);

      // Exact match or wildcard subdomain match
      const isAllowed = allowed.some((pattern) => {
        if (pattern.includes('*')) {
          const regex = new RegExp('^' + pattern.replace(/\*/g, '[a-z0-9-]+') + '$');
          return regex.test(origin);
        }
        return pattern === origin;
      });

      if (isAllowed) {
        callback(null, true);
      } else {
        callback(new Error(`Origin ${origin} not allowed by CORS`));
      }
    },
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'DELETE', 'PATCH', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization', 'X-CSRF-Token', 'X-Requested-With'],
    exposedHeaders: ['X-RateLimit-Remaining', 'X-RateLimit-Reset'],
    maxAge: 86400, // Preflight cache 24h
  });

  // ── Global pipes ─────────────────────────────────────────────────────
  app.useGlobalPipes(
    // Input sanitisation — DOMPurify for rich text (PRD 10.6)
    new SanitizePipe(),
    // Validation — class-validator (PRD 10.6)
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    }),
  );

  // ── Global audit interceptor (PRD 10.8) ───────────────────────────────
  const auditService = app.get(AuditService);
  app.useGlobalInterceptors(new AuditInterceptor(auditService));

  // ── Swagger — API docs (PRD 13.1) ────────────────────────────────────
  if (process.env.NODE_ENV !== 'production') {
    const swaggerConfig = new DocumentBuilder()
      .setTitle('CyberAnnotate API')
      .setDescription('Social Annotation Platform API — PRD Section 13')
      .setVersion('1.0')
      .addBearerAuth()
      .build();
    const document = SwaggerModule.createDocument(app, swaggerConfig);
    SwaggerModule.setup('api/docs', app, document);
  }

  // ── Secure cookie defaults (PRD 10.6) ─────────────────────────────────
  // Cookie settings are enforced per-cookie in ltijs config and auth
  // module.  Here we document the expected flags:
  //   HttpOnly: true   — prevents JS access
  //   Secure: true     — HTTPS only (in production)
  //   SameSite: 'Lax'  — CSRF protection (PRD 10.6)

  const port = process.env.PORT || 3000;
  await app.listen(port);
  console.log(`CyberAnnotate API running on port ${port}`);
  console.log(`Environment: ${process.env.NODE_ENV || 'development'}`);
}
bootstrap();
