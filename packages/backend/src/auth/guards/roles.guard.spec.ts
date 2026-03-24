import { ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { RolesGuard } from './roles.guard';

/**
 * Tests for RBAC guard.
 *
 * PRD Section 10.7 — Role hierarchy:
 *   super_admin > instructor > ta > student > observer
 */
describe('RolesGuard', () => {
  let guard: RolesGuard;
  let reflector: Reflector;

  beforeEach(() => {
    reflector = new Reflector();
    guard = new RolesGuard(reflector);
  });

  function createMockContext(role: string, requiredRoles: string[]): ExecutionContext {
    jest.spyOn(reflector, 'getAllAndOverride').mockReturnValue(requiredRoles);

    return {
      switchToHttp: () => ({
        getRequest: () => ({
          user: { role },
        }),
      }),
      getHandler: () => ({}),
      getClass: () => ({}),
    } as any;
  }

  it('should allow access when no roles are required', () => {
    jest.spyOn(reflector, 'getAllAndOverride').mockReturnValue(undefined);
    const ctx = {
      switchToHttp: () => ({
        getRequest: () => ({ user: { role: 'student' } }),
      }),
      getHandler: () => ({}),
      getClass: () => ({}),
    } as any;
    expect(guard.canActivate(ctx)).toBe(true);
  });

  it('should deny access when user has no role', () => {
    const ctx = createMockContext(undefined as any, ['student']);
    // Override to have no user
    jest.spyOn(ctx, 'switchToHttp').mockReturnValue({
      getRequest: () => ({ user: null }),
    } as any);
    expect(guard.canActivate(ctx)).toBe(false);
  });

  // Student access
  it('should allow student to access student-required routes', () => {
    const ctx = createMockContext('student', ['student']);
    expect(guard.canActivate(ctx)).toBe(true);
  });

  it('should deny student from instructor-required routes', () => {
    const ctx = createMockContext('student', ['instructor']);
    expect(guard.canActivate(ctx)).toBe(false);
  });

  // Instructor access
  it('should allow instructor to access instructor-required routes', () => {
    const ctx = createMockContext('instructor', ['instructor']);
    expect(guard.canActivate(ctx)).toBe(true);
  });

  it('should allow instructor to access student-required routes (hierarchy)', () => {
    const ctx = createMockContext('instructor', ['student']);
    expect(guard.canActivate(ctx)).toBe(true);
  });

  // TA access
  it('should allow TA to access TA-required routes', () => {
    const ctx = createMockContext('ta', ['ta']);
    expect(guard.canActivate(ctx)).toBe(true);
  });

  it('should allow TA to access student-required routes', () => {
    const ctx = createMockContext('ta', ['student']);
    expect(guard.canActivate(ctx)).toBe(true);
  });

  it('should deny TA from instructor-required routes', () => {
    const ctx = createMockContext('ta', ['instructor']);
    expect(guard.canActivate(ctx)).toBe(false);
  });

  // Super admin access
  it('should allow super_admin to access any route', () => {
    expect(guard.canActivate(createMockContext('super_admin', ['student']))).toBe(true);
    expect(guard.canActivate(createMockContext('super_admin', ['instructor']))).toBe(true);
    expect(guard.canActivate(createMockContext('super_admin', ['super_admin']))).toBe(true);
  });

  // Observer access
  it('should deny observer from student-required routes', () => {
    const ctx = createMockContext('observer', ['student']);
    expect(guard.canActivate(ctx)).toBe(false);
  });

  it('should allow observer to access observer-required routes', () => {
    const ctx = createMockContext('observer', ['observer']);
    expect(guard.canActivate(ctx)).toBe(true);
  });

  // Multiple required roles (OR logic)
  it('should allow if user matches any of multiple required roles', () => {
    const ctx = createMockContext('ta', ['instructor', 'ta']);
    expect(guard.canActivate(ctx)).toBe(true);
  });
});
