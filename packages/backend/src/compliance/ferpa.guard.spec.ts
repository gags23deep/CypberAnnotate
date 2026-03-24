import { ExecutionContext, ForbiddenException } from '@nestjs/common';
import { FerpaGuard, filterPii } from './ferpa.guard';

/**
 * Tests for FERPA compliance guard and PII filter.
 *
 * PRD Section 10.1:
 *  - Students can only access their own education records
 *  - Observers have view-only access
 *  - No re-disclosure of FERPA data
 */
describe('FerpaGuard', () => {
  let guard: FerpaGuard;

  beforeEach(() => {
    guard = new FerpaGuard();
  });

  function createContext(
    url: string,
    method: string,
    user: any,
    params: any = {},
    query: any = {},
  ): ExecutionContext {
    return {
      switchToHttp: () => ({
        getRequest: () => ({
          originalUrl: url,
          method,
          user,
          params,
          query,
        }),
      }),
      getHandler: () => ({}),
      getClass: () => ({}),
    } as any;
  }

  it('should allow non-student-data endpoints (e.g. health check)', () => {
    const ctx = createContext('/api/v1/admin/health', 'GET', { id: 'u1', role: 'student' });
    expect(guard.canActivate(ctx)).toBe(true);
  });

  it('should allow authenticated student to access documents (FERPA guarded but no studentId param)', () => {
    const ctx = createContext('/api/v1/documents/123', 'GET', { id: 'u1', role: 'student' });
    expect(guard.canActivate(ctx)).toBe(true);
  });

  it('should allow authenticated student to access annotations', () => {
    const ctx = createContext('/api/v1/documents/doc-1/annotations', 'GET', { id: 'u1', role: 'student' });
    expect(guard.canActivate(ctx)).toBe(true);
  });

  it('should allow student to access their own grades', () => {
    const ctx = createContext('/api/v1/assignments/a1/grades', 'GET', {
      id: 'u1',
      role: 'student',
    }, { studentId: 'u1' });
    expect(guard.canActivate(ctx)).toBe(true);
  });

  it('should DENY student from accessing another student\'s grades', () => {
    const ctx = createContext('/api/v1/assignments/a1/grades', 'GET', {
      id: 'u1',
      role: 'student',
    }, { studentId: 'u2' });
    expect(() => guard.canActivate(ctx)).toThrow(ForbiddenException);
  });

  it('should allow instructor to access any grades', () => {
    const ctx = createContext('/api/v1/assignments/a1/grades', 'GET', {
      id: 'u2',
      role: 'instructor',
    }, { studentId: 'u1' });
    expect(guard.canActivate(ctx)).toBe(true);
  });

  it('should DENY observer from POST/PUT/DELETE on student data', () => {
    const ctx = createContext('/api/v1/assignments/a1/grades', 'POST', {
      id: 'u3',
      role: 'observer',
    });
    expect(() => guard.canActivate(ctx)).toThrow(ForbiddenException);
  });

  it('should allow observer GET access to student data', () => {
    const ctx = createContext('/api/v1/assignments/a1/grades', 'GET', {
      id: 'u3',
      role: 'observer',
    });
    expect(guard.canActivate(ctx)).toBe(true);
  });

  it('should DENY unauthenticated access to student data', () => {
    const ctx = createContext('/api/v1/assignments/a1/grades', 'GET', null);
    expect(() => guard.canActivate(ctx)).toThrow(ForbiddenException);
  });
});

describe('filterPii', () => {
  it('should strip email from user objects for students', () => {
    const data = {
      id: 'u1',
      displayName: 'Alice',
      email: 'alice@uw.edu',
      author: { id: 'u2', displayName: 'Bob', email: 'bob@uw.edu' },
    };

    const result = filterPii(data, 'student');
    expect(result.email).toBeUndefined();
    expect(result.author.email).toBeUndefined();
    expect(result.displayName).toBe('Alice');
    expect(result.author.displayName).toBe('Bob');
  });

  it('should preserve emails for instructors', () => {
    const data = { id: 'u1', email: 'alice@uw.edu' };
    const result = filterPii(data, 'instructor');
    expect(result.email).toBe('alice@uw.edu');
  });

  it('should handle arrays of users', () => {
    const data = [
      { id: 'u1', email: 'a@uw.edu' },
      { id: 'u2', email: 'b@uw.edu' },
    ];
    const result = filterPii(data, 'student');
    expect(result[0].email).toBeUndefined();
    expect(result[1].email).toBeUndefined();
  });

  it('should handle null input', () => {
    expect(filterPii(null, 'student')).toBeNull();
  });
});
