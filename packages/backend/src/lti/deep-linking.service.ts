import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Request } from 'express';

// eslint-disable-next-line @typescript-eslint/no-var-requires
const lti = require('ltijs').Provider;

/**
 * Deep Linking service.
 *
 * PRD Section 4.1.4:
 *  - Allow instructors to select/create annotation assignments from within Canvas
 *  - Return LtiDeepLinkingResponse with resource links
 *  - Support assignment configuration (grading criteria, due dates, group settings)
 */
@Injectable()
export class DeepLinkingService {
  private readonly logger = new Logger(DeepLinkingService.name);

  constructor(private readonly config: ConfigService) {}

  /**
   * Build the LTI Deep Linking response that Canvas will consume.
   *
   * @param req - Express request (ltijs attaches the idtoken/platform context)
   * @param resources - Selected resources from the frontend picker UI
   * @returns HTML auto-submit form string
   */
  async createDeepLinkingResponse(
    req: Request,
    resources: Array<{
      title: string;
      url: string;
      assignmentId?: string;
      lineItem?: {
        scoreMaximum: number;
        label: string;
      };
    }>,
  ): Promise<string> {
    const apiUrl = this.config.get<string>('API_URL', 'http://localhost:3000');

    // Build resource link items per the LTI 1.3 Deep Linking spec
    const items = resources.map((resource) => {
      const item: any = {
        type: 'ltiResourceLink',
        title: resource.title,
        url: `${apiUrl}/lti/callback`,
        custom: {
          assignment_id: resource.assignmentId || '',
          resource_url: resource.url,
        },
      };

      // If the resource has a line item, add it so Canvas creates a
      // gradebook column automatically (PRD 4.1.2 — AGS integration)
      if (resource.lineItem) {
        item.lineItem = {
          scoreMaximum: resource.lineItem.scoreMaximum,
          label: resource.lineItem.label,
          tag: 'cyberannotate',
          resourceId: resource.assignmentId || undefined,
        };
      }

      // Submission review support for SpeedGrader (PRD 4.1.2)
      item.submission = {
        endDateTime: undefined, // Can be set from assignment due date
      };

      return item;
    });

    this.logger.log(`Creating deep linking response with ${items.length} item(s)`);

    // ltijs builds the signed JWT response and returns an auto-submit HTML form
    const form = await lti.DeepLinking.createDeepLinkingForm(
      (req as any).res?.locals?.token || req.body?.idtoken,
      items,
      { message: 'Content successfully linked!' },
    );

    return form;
  }
}
