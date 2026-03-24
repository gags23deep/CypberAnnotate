import { Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PassportStrategy } from '@nestjs/passport';
import { ExtractJwt, Strategy } from 'passport-jwt';
import { AuthService } from '../auth.service';

/**
 * JWT Passport strategy.
 *
 * Validates the internal JWT issued after a successful LTI launch.
 * PRD 10.5: JWT with 1-hour expiry.
 */

export interface JwtPayload {
  sub: string;
  canvasUserId: string;
  name: string;
  role: string;
  courseId: string | null;
  internalCourseId: string | null;
  iat: number;
  exp: number;
}

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy) {
  constructor(
    private readonly authService: AuthService,
    config: ConfigService,
  ) {
    super({
      jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
      ignoreExpiration: false,
      secretOrKey: config.get<string>('JWT_SECRET', 'dev-secret-change-me'),
    });
  }

  async validate(payload: JwtPayload) {
    const user = await this.authService.findUserById(payload.sub);
    if (!user) {
      throw new UnauthorizedException('User not found');
    }
    return {
      id: user.id,
      canvasUserId: user.canvasUserId,
      displayName: user.displayName,
      email: user.email,
      role: payload.role,
      courseId: payload.courseId,
      internalCourseId: payload.internalCourseId,
    };
  }
}
