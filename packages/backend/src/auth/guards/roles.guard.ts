import { Injectable, CanActivate, ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { ROLES_KEY } from '../decorators/roles.decorator';

/**
 * RBAC guard that checks the user's role against the required roles.
 *
 * PRD Section 10.7 — Role-Based Access Control:
 *   super_admin > instructor > ta > student > observer
 */
@Injectable()
export class RolesGuard implements CanActivate {
  /**
   * Role hierarchy — higher index = more privilege.
   * A user with a higher-privilege role can access resources
   * requiring a lower-privilege role.
   */
  private static readonly ROLE_HIERARCHY: Record<string, number> = {
    observer: 0,
    student: 1,
    ta: 2,
    instructor: 3,
    super_admin: 4,
  };

  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const requiredRoles = this.reflector.getAllAndOverride<string[]>(ROLES_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);

    if (!requiredRoles || requiredRoles.length === 0) {
      return true; // No role restriction
    }

    const { user } = context.switchToHttp().getRequest();
    if (!user || !user.role) {
      return false;
    }

    const userLevel = RolesGuard.ROLE_HIERARCHY[user.role] ?? -1;

    // User passes if their role level >= any of the required role levels
    return requiredRoles.some((role) => {
      const requiredLevel = RolesGuard.ROLE_HIERARCHY[role] ?? 999;
      return userLevel >= requiredLevel;
    });
  }
}
