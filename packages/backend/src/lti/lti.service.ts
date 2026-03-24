import { Injectable, Inject, Logger, OnModuleDestroy, forwardRef } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from '../prisma/prisma.service';
import type { NrpsService } from './nrps.service';

// ltijs is a CommonJS module — Provider is the main export
// eslint-disable-next-line @typescript-eslint/no-var-requires
const lti = require('ltijs').Provider;

/**
 * LTI 1.3 service wrapping ltijs.
 *
 * Handles:
 *  - Provider initialisation (OIDC initiation + callback)
 *  - Platform (Canvas) registration
 *  - Token/context access for downstream services (NRPS, AGS)
 *
 * PRD Section 4.1 — Full LTI 1.3 Advantage compliance.
 */
@Injectable()
export class LtiService implements OnModuleDestroy {
  private readonly logger = new Logger(LtiService.name);
  private initialized = false;
  private nrpsService: NrpsService | null = null;

  constructor(
    private readonly config: ConfigService,
    private readonly prisma: PrismaService,
  ) {}

  /**
   * Set the NRPS service reference (called from LtiModule to avoid circular DI).
   * Enables automatic roster sync on every course launch.
   */
  setNrpsService(nrps: NrpsService): void {
    this.nrpsService = nrps;
  }

  /** Expose the ltijs provider so controllers can delegate. */
  get provider() {
    return lti;
  }

  /**
   * Boot ltijs once at application start.
   *
   * ltijs manages its own Express sub-app for the OIDC + launch routes.
   * We run it in "serverless" mode so NestJS remains the HTTP host and we
   * forward the relevant paths from our NestJS controller.
   */
  async initialize(): Promise<void> {
    if (this.initialized) return;

    try {
      await this.initializeLtijs();
    } catch (err) {
      this.logger.warn(
        'LTI 1.3 initialization failed — LTI features disabled. ' +
        'This is expected in local dev without MongoDB. ' +
        'Set LTI_DB_URL to a MongoDB connection string to enable LTI.',
      );
      this.logger.warn(`LTI init error: ${err}`);
    }
  }

  private async initializeLtijs(): Promise<void> {
    // ltijs requires MongoDB — skip if no MongoDB URL is configured
    const ltijsDbUrl = this.config.get<string>('LTI_DB_URL', '');
    if (!ltijsDbUrl || !ltijsDbUrl.startsWith('mongodb')) {
      this.logger.warn(
        'LTI_DB_URL not set or not a MongoDB URL — LTI 1.3 features disabled. ' +
        'Set LTI_DB_URL=mongodb://localhost:27017/ltijs to enable.',
      );
      return;
    }

    // Configure ltijs provider ------------------------------------------------
    lti.setup(
      this.config.get<string>('LTI_KEY', 'LTIKEY'), // encryption key
      {
        url: ltijsDbUrl,
      },
      {
        // Run as serverless — NestJS is the HTTP server
        serverAddon: undefined,
        cookies: {
          secure: this.config.get<string>('NODE_ENV') === 'production',
          sameSite: 'None', // Required for cross-origin iframe (Canvas → CyberAnnotate)
        },
        devMode: this.config.get<string>('NODE_ENV') !== 'production',
        dynRegRoute: '/lti/register', // Dynamic registration route (optional)
        tokenMaxAge: 60, // Token max age in seconds for launch validation
      },
    );

    // --- Launch callback -----------------------------------------------------
    // ltijs invokes this on a successful LTI 1.3 launch.  We upsert the
    // user + enrollment in our own database and redirect to the frontend.
    lti.onConnect(async (token: any, req: any, res: any) => {
      try {
        const user = await this.handleLaunch(token);
        const frontendUrl = this.config.get<string>('FRONTEND_URL', 'http://localhost:5173');

        // --- Auto-sync roster on every course launch (PRD 4.1.3) ---
        // Non-blocking: runs in background so it doesn't delay the redirect.
        if (user.internalCourseId && this.nrpsService) {
          this.nrpsService.syncOnLaunch(user.internalCourseId).catch((err) => {
            this.logger.error('Background roster sync failed', err);
          });
        }

        // Build redirect with the internal JWT for the SPA
        const jwt = await this.issueInternalJwt(user);
        const courseId = token.platformContext?.context?.id || '';
        const resourceLinkId = token.platformContext?.resource?.id || '';

        return res.redirect(
          `${frontendUrl}/lti/launch?token=${jwt}&courseId=${courseId}&resourceLinkId=${resourceLinkId}`,
        );
      } catch (err) {
        this.logger.error('LTI launch failed', err);
        return res.status(500).send('Launch failed');
      }
    });

    // --- Deep Linking callback -----------------------------------------------
    lti.onDeepLinking(async (token: any, req: any, res: any) => {
      try {
        const frontendUrl = this.config.get<string>('FRONTEND_URL', 'http://localhost:5173');
        const courseId = token.platformContext?.context?.id || '';

        // Redirect to frontend deep-linking picker UI
        const jwt = await this.issueInternalJwt(
          await this.handleLaunch(token),
        );
        return res.redirect(
          `${frontendUrl}/lti/deep-linking?token=${jwt}&courseId=${courseId}`,
        );
      } catch (err) {
        this.logger.error('Deep linking callback failed', err);
        return res.status(500).send('Deep linking failed');
      }
    });

    // --- Register Canvas platform -------------------------------------------
    await this.registerPlatform();

    // Deploy — creates internal DB tables for ltijs
    await lti.deploy({ serverless: true });

    this.initialized = true;
    this.logger.log('LTI 1.3 provider initialized (serverless mode)');
  }


  // ---------------------------------------------------------------------------
  // Platform registration
  // ---------------------------------------------------------------------------

  private async registerPlatform(): Promise<void> {
    const platformUrl = this.config.get<string>('LTI_PLATFORM_URL');
    const clientId = this.config.get<string>('LTI_CLIENT_ID');
    const deploymentId = this.config.get<string>('LTI_DEPLOYMENT_ID');
    const authEndpoint = this.config.get<string>('LTI_AUTH_ENDPOINT');
    const tokenEndpoint = this.config.get<string>('LTI_TOKEN_ENDPOINT');
    const keysetEndpoint = this.config.get<string>('LTI_KEYSET_ENDPOINT');

    if (!platformUrl || !clientId) {
      this.logger.warn(
        'LTI platform not configured (LTI_PLATFORM_URL / LTI_CLIENT_ID missing). Skipping registration.',
      );
      return;
    }

    try {
      const existing = await lti.getPlatform(platformUrl, clientId, deploymentId);
      if (existing) {
        this.logger.log(`Platform already registered: ${platformUrl}`);
        return;
      }
    } catch {
      // Platform not found — register it
    }

    await lti.registerPlatform({
      url: platformUrl,
      name: 'Canvas LMS',
      clientId,
      authenticationEndpoint: authEndpoint,
      accesstokenEndpoint: tokenEndpoint,
      authConfig: {
        method: 'JWK_SET',
        key: keysetEndpoint,
      },
    });

    this.logger.log(`Registered Canvas platform: ${platformUrl}`);
  }

  // ---------------------------------------------------------------------------
  // Launch handling — upsert user + enrollment
  // ---------------------------------------------------------------------------

  /**
   * Upsert user and enrollment from the LTI launch token.
   * PRD 4.2: Users authenticate solely through LTI — no separate accounts.
   */
  async handleLaunch(token: any): Promise<{
    id: string;
    canvasUserId: string;
    displayName: string;
    email: string | null;
    role: string;
    courseId: string | null;
    internalCourseId: string | null;
  }> {
    const userInfo = token.userInfo || {};
    const context = token.platformContext?.context || {};
    const roles: string[] = token.platformContext?.roles || [];

    const canvasUserId = token.user || '';
    const displayName =
      userInfo.name || `${userInfo.given_name || ''} ${userInfo.family_name || ''}`.trim() || 'Unknown';
    const email = userInfo.email || null;
    const canvasCourseId = context.id || null;
    const mappedRole = this.mapCanvasRole(roles);

    // Upsert user
    const user = await this.prisma.user.upsert({
      where: { canvasUserId },
      update: { displayName, email, updatedAt: new Date() },
      create: {
        canvasUserId,
        displayName,
        email,
      },
    });

    // Upsert course + enrollment if a course context exists
    let internalCourseId: string | null = null;
    if (canvasCourseId) {
      const course = await this.prisma.course.upsert({
        where: {
          // Composite lookup — find by canvas ID; create if missing
          id: (
            await this.prisma.course.findFirst({
              where: { canvasCourseId },
              select: { id: true },
            })
          )?.id || '00000000-0000-0000-0000-000000000000',
        },
        update: {
          title: context.title || context.label || 'Untitled Course',
        },
        create: {
          canvasCourseId,
          title: context.title || context.label || 'Untitled Course',
        },
      });
      internalCourseId = course.id;

      // Upsert enrollment
      await this.prisma.enrollment.upsert({
        where: {
          userId_courseId: { userId: user.id, courseId: course.id },
        },
        update: { role: mappedRole, active: true },
        create: {
          userId: user.id,
          courseId: course.id,
          role: mappedRole,
        },
      });
    }

    return {
      id: user.id,
      canvasUserId,
      displayName,
      email,
      role: mappedRole,
      courseId: canvasCourseId,
      internalCourseId,
    };
  }

  // ---------------------------------------------------------------------------
  // Canvas role → CyberAnnotate RBAC mapping  (PRD Section 10.7)
  // ---------------------------------------------------------------------------

  /**
   * Map LTI 1.3 role URIs to internal RBAC roles.
   *
   * Canvas sends role URIs like:
   *   http://purl.imsglobal.org/vocab/lis/v2/membership#Instructor
   *   http://purl.imsglobal.org/vocab/lis/v2/membership#Learner
   *   http://purl.imsglobal.org/vocab/lis/v2/institution/person#Administrator
   *   http://purl.imsglobal.org/vocab/lis/v2/membership/Instructor#TeachingAssistant
   */
  mapCanvasRole(roles: string[]): string {
    const joined = roles.join(' ').toLowerCase();

    // Order matters — check most privileged first
    if (
      joined.includes('administrator') ||
      joined.includes('sysadmin') ||
      joined.includes('institution/person#administrator')
    ) {
      return 'super_admin';
    }
    if (
      joined.includes('teachingassistant') ||
      joined.includes('ta') ||
      joined.includes('membership/instructor#teachingassistant')
    ) {
      return 'ta';
    }
    if (joined.includes('instructor') || joined.includes('faculty')) {
      return 'instructor';
    }
    if (joined.includes('mentor') || joined.includes('observer')) {
      return 'observer';
    }
    // Default: student / learner
    return 'student';
  }

  // ---------------------------------------------------------------------------
  // Internal JWT issuance (for SPA auth after LTI launch)
  // ---------------------------------------------------------------------------

  /**
   * Issue a short-lived JWT for the React SPA after a successful LTI launch.
   * PRD 10.5: JWT with RS256 (we use HS256 for internal tokens; RS256 is
   * for the LTI platform-to-tool JWT which ltijs handles).
   */
  async issueInternalJwt(user: {
    id: string;
    canvasUserId: string;
    displayName: string;
    role: string;
    courseId: string | null;
    internalCourseId: string | null;
  }): Promise<string> {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const jwt = require('jsonwebtoken');
    const secret = this.config.get<string>('JWT_SECRET', 'dev-secret-change-me');
    const expiry = this.config.get<string>('JWT_EXPIRY', '1h');

    return jwt.sign(
      {
        sub: user.id,
        canvasUserId: user.canvasUserId,
        name: user.displayName,
        role: user.role,
        courseId: user.courseId,
        internalCourseId: user.internalCourseId,
      },
      secret,
      { expiresIn: expiry },
    );
  }

  // ---------------------------------------------------------------------------
  // Helpers
  // ---------------------------------------------------------------------------

  /**
   * Convert a standard postgresql:// URL into the format ltijs expects.
   * ltijs uses its own MongoDB-like connection OR a Sequelize-compatible
   * connection string. For PostgreSQL via the ltijs-sequelize plugin we
   * pass the URL directly.
   *
   * If DATABASE_URL is not set we fall back to an in-memory/file approach
   * (dev convenience).
   */
  private buildLtijsDbConnection(dbUrl: string | undefined): string {
    if (!dbUrl) {
      this.logger.warn('DATABASE_URL not set — ltijs will use in-memory store');
      return 'mongodb://localhost/ltijs'; // ltijs default; won't persist
    }
    return dbUrl;
  }

  /**
   * Get a service access token for a given platform.
   * Used by NRPS / AGS to call Canvas APIs.
   */
  async getPlatformAccessToken(
    platformUrl: string,
    clientId: string,
    scopes: string[],
  ): Promise<string> {
    const platform = await lti.getPlatform(platformUrl, clientId);
    if (!platform) {
      throw new Error(`Platform not registered: ${platformUrl} / ${clientId}`);
    }
    const tokenResponse = await platform.platformAccessToken(scopes.join(' '));
    return tokenResponse?.access_token || tokenResponse;
  }

  async onModuleDestroy() {
    // ltijs cleanup if needed
  }
}
