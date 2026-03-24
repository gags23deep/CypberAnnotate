import { Injectable } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';

/**
 * Guard that requires a valid JWT (issued after LTI launch).
 * Apply to any route that needs authentication.
 */
@Injectable()
export class JwtAuthGuard extends AuthGuard('jwt') {}
