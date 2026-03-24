import { SetMetadata } from '@nestjs/common';

export const ROLES_KEY = 'roles';

/**
 * Decorator to specify required roles for a route handler.
 *
 * PRD Section 10.7 roles: super_admin, instructor, ta, student, observer
 *
 * @example
 *   @Roles('instructor', 'super_admin')
 *   @UseGuards(JwtAuthGuard, RolesGuard)
 *   async createAssignment() { ... }
 */
export const Roles = (...roles: string[]) => SetMetadata(ROLES_KEY, roles);
