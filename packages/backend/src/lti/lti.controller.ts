import { Controller, Post, Get, Req, Res, Logger, Body, UseGuards } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';
import { Request, Response } from 'express';
import { LtiService } from './lti.service';
import { DeepLinkingService } from './deep-linking.service';
import { NrpsService } from './nrps.service';
import { AgsService } from './ags.service';

/**
 * LTI 1.3 controller.
 *
 * Exposes three routes consumed by Canvas:
 *   POST /lti/launch       — OIDC initiation  (PRD 4.1.1)
 *   POST /lti/callback     — LTI launch callback
 *   POST /lti/deep-linking — Deep Linking response (PRD 4.1.4)
 *
 * All three are forwarded to ltijs which performs JWT validation,
 * nonce checks, and state management internally.
 */
@ApiTags('lti')
@Controller('lti')
export class LtiController {
  private readonly logger = new Logger(LtiController.name);

  constructor(
    private readonly ltiService: LtiService,
    private readonly deepLinkingService: DeepLinkingService,
    private readonly nrpsService: NrpsService,
    private readonly agsService: AgsService,
  ) {}

  // ---------------------------------------------------------------------------
  // OIDC Initiation — Canvas sends the initial OIDC login request here
  // PRD 4.1.1 — Core LTI 1.3 Launch
  // ---------------------------------------------------------------------------

  @Post('launch')
  @ApiOperation({ summary: 'LTI 1.3 OIDC initiation endpoint' })
  async launch(@Req() req: Request, @Res() res: Response): Promise<void> {
    this.logger.log('LTI OIDC initiation received');
    // ltijs handles the entire OIDC flow; delegate to its Express handler
    await this.ltiService.provider.app(req, res);
  }

  @Get('launch')
  @ApiOperation({ summary: 'LTI 1.3 OIDC initiation (GET fallback)' })
  async launchGet(@Req() req: Request, @Res() res: Response): Promise<void> {
    await this.ltiService.provider.app(req, res);
  }

  // ---------------------------------------------------------------------------
  // LTI Launch Callback — Canvas POSTs the signed JWT here
  // PRD 4.1.1 — Validate JWT tokens signed by Canvas platform
  // ---------------------------------------------------------------------------

  @Post('callback')
  @ApiOperation({ summary: 'LTI 1.3 launch callback' })
  async callback(@Req() req: Request, @Res() res: Response): Promise<void> {
    this.logger.log('LTI launch callback received');
    await this.ltiService.provider.app(req, res);
  }

  @Get('callback')
  @ApiOperation({ summary: 'LTI 1.3 launch callback (GET fallback)' })
  async callbackGet(@Req() req: Request, @Res() res: Response): Promise<void> {
    await this.ltiService.provider.app(req, res);
  }

  // ---------------------------------------------------------------------------
  // Deep Linking — Instructor selects/creates content in CyberAnnotate
  // PRD 4.1.4
  // ---------------------------------------------------------------------------

  @Post('deep-linking')
  @ApiOperation({ summary: 'LTI Deep Linking request from Canvas' })
  async deepLinking(@Req() req: Request, @Res() res: Response): Promise<void> {
    this.logger.log('LTI Deep Linking request received');
    await this.ltiService.provider.app(req, res);
  }

  /**
   * Frontend calls this to submit the Deep Linking response back to Canvas.
   * The SPA posts selected resources; we build the signed DL response JWT
   * and return the auto-submit form.
   */
  @Post('deep-linking/submit')
  @ApiOperation({ summary: 'Submit deep linking response to Canvas' })
  async deepLinkingSubmit(
    @Req() req: Request,
    @Res() res: Response,
    @Body()
    body: {
      resources: Array<{
        title: string;
        url: string;
        assignmentId?: string;
        lineItem?: {
          scoreMaximum: number;
          label: string;
        };
      }>;
    },
  ): Promise<void> {
    this.logger.log(`Deep linking submit with ${body.resources?.length || 0} resource(s)`);
    try {
      const form = await this.deepLinkingService.createDeepLinkingResponse(
        req,
        body.resources,
      );
      res.send(form);
    } catch (err) {
      this.logger.error('Deep linking submit failed', err);
      res.status(500).json({ error: 'Deep linking submission failed' });
    }
  }

  // ---------------------------------------------------------------------------
  // JWKS endpoint — serves our public keys for Canvas to verify our JWTs
  // ---------------------------------------------------------------------------

  @Get('.well-known/jwks.json')
  @ApiOperation({ summary: 'JWKS public key endpoint' })
  async jwks(@Req() req: Request, @Res() res: Response): Promise<void> {
    await this.ltiService.provider.app(req, res);
  }

  // ---------------------------------------------------------------------------
  // NRPS — Roster Sync  (PRD 4.1.3)
  // Triggered internally on course launch; also callable via API
  // ---------------------------------------------------------------------------

  @Post('roster-sync')
  @ApiOperation({ summary: 'Trigger NRPS roster sync for a course' })
  async rosterSync(
    @Body() body: { courseId: string },
    @Res() res: Response,
  ): Promise<void> {
    try {
      const result = await this.nrpsService.syncRoster(body.courseId);
      res.json(result);
    } catch (err) {
      this.logger.error('Roster sync failed', err);
      res.status(500).json({ error: 'Roster sync failed' });
    }
  }

  // ---------------------------------------------------------------------------
  // AGS — Grade Sync  (PRD 4.1.2)
  // ---------------------------------------------------------------------------

  @Post('grade-sync')
  @ApiOperation({ summary: 'Push grades to Canvas for an assignment' })
  async gradeSync(
    @Body() body: { assignmentId: string },
    @Res() res: Response,
  ): Promise<void> {
    try {
      const result = await this.agsService.syncGrades(body.assignmentId);
      res.json(result);
    } catch (err) {
      this.logger.error('Grade sync failed', err);
      res.status(500).json({ error: 'Grade sync failed' });
    }
  }
}
