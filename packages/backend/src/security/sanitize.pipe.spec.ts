/**
 * Tests for input sanitisation pipe.
 *
 * PRD Section 10.6:
 *  - XSS prevention via DOMPurify for rich text
 *  - Input validation and sanitization on all user input
 *
 * We mock isomorphic-dompurify because its jsdom dependency
 * uses ESM imports that Jest cannot transform in CommonJS mode.
 */

// Mock DOMPurify before importing the pipe
jest.mock('isomorphic-dompurify', () => ({
  __esModule: true,
  default: {
    sanitize: (input: string, config?: any) => {
      if (!config || (config.ALLOWED_TAGS && config.ALLOWED_TAGS.length === 0)) {
        // Plain text mode — strip ALL HTML
        return input.replace(/<[^>]*>/g, '');
      }
      // Rich text mode — strip dangerous tags but keep safe ones
      let result = input;
      // Remove script tags
      result = result.replace(/<script\b[^<]*(?:(?!<\/script>)<[^<]*)*<\/script>/gi, '');
      // Remove event handlers
      result = result.replace(/\s+on\w+="[^"]*"/gi, '');
      result = result.replace(/\s+on\w+='[^']*'/gi, '');
      // Remove javascript: URLs
      result = result.replace(/href="javascript:[^"]*"/gi, 'href=""');
      return result;
    },
  },
}));

import { SanitizePipe } from './sanitize.pipe';

describe('SanitizePipe', () => {
  let pipe: SanitizePipe;

  beforeEach(() => {
    pipe = new SanitizePipe();
  });

  const bodyMeta = { type: 'body' as const, metatype: Object, data: '' };

  it('should strip script tags from plain text fields', () => {
    const input = { title: '<script>alert("xss")</script>Hello' };
    const result = pipe.transform(input, bodyMeta);
    expect(result.title).toBe('alert("xss")Hello');
    expect(result.title).not.toContain('<script>');
  });

  it('should allow safe HTML in rich text body field', () => {
    const input = {
      body: '<p>Hello <strong>world</strong></p><a href="https://example.com">link</a>',
    };
    const result = pipe.transform(input, bodyMeta);
    expect(result.body).toContain('<strong>world</strong>');
    expect(result.body).toContain('https://example.com');
  });

  it('should strip dangerous script tags from rich text body field', () => {
    const input = {
      body: '<p>Hello</p><script>alert("xss")</script>',
    };
    const result = pipe.transform(input, bodyMeta);
    expect(result.body).not.toContain('<script>');
    expect(result.body).toContain('<p>Hello</p>');
  });

  it('should strip event handlers from rich text', () => {
    const input = {
      body: '<div onclick="alert(1)">click me</div>',
    };
    const result = pipe.transform(input, bodyMeta);
    expect(result.body).not.toContain('onclick');
  });

  it('should strip javascript: URLs from links', () => {
    const input = {
      body: '<a href="javascript:alert(1)">link</a>',
    };
    const result = pipe.transform(input, bodyMeta);
    expect(result.body).not.toContain('javascript:alert');
  });

  it('should handle nested objects', () => {
    const input = {
      anchorData: { quote: '<img src=x onerror=alert(1)>hello' },
    };
    const result = pipe.transform(input, bodyMeta);
    // Plain text field — all HTML stripped
    expect(result.anchorData.quote).not.toContain('<img');
  });

  it('should pass through non-body metadata unchanged', () => {
    const input = { title: '<script>evil</script>' };
    const result = pipe.transform(input, { type: 'query' as any, metatype: Object, data: '' });
    expect(result.title).toContain('script');
  });

  it('should handle null and undefined values', () => {
    const result = pipe.transform(null, bodyMeta);
    expect(result).toBeNull();
  });

  it('should preserve numbers and booleans', () => {
    const input = { count: 42, active: true, body: '<b>bold</b>' };
    const result = pipe.transform(input, bodyMeta);
    expect(result.count).toBe(42);
    expect(result.active).toBe(true);
  });
});
