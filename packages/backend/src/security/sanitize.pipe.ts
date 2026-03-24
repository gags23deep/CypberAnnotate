import { PipeTransform, Injectable, ArgumentMetadata } from '@nestjs/common';
import DOMPurify from 'isomorphic-dompurify';

/**
 * Global pipe that sanitises all string inputs to prevent XSS.
 *
 * PRD Section 10.6:
 *  - "Input validation and sanitization on all user input"
 *  - "XSS prevention via React's default escaping + DOMPurify for rich text"
 *
 * Applied globally in main.ts.  Recursively walks DTO objects and cleans
 * every string value.  Rich-text fields (annotation body) go through
 * DOMPurify; plain strings are stripped of all HTML.
 */
@Injectable()
export class SanitizePipe implements PipeTransform {
  /** Fields known to contain rich text (allow safe HTML). */
  private static readonly RICH_TEXT_FIELDS = new Set([
    'body',
    'instructions',
    'feedback',
    'message',
  ]);

  /** DOMPurify configuration — allow safe subset of HTML. */
  private static readonly PURIFY_CONFIG = {
    ALLOWED_TAGS: [
      'p', 'br', 'b', 'strong', 'i', 'em', 'u', 's', 'del',
      'a', 'img', 'ul', 'ol', 'li', 'blockquote', 'pre', 'code',
      'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'span', 'div',
      'mention',
    ],
    ALLOWED_ATTR: [
      'href', 'src', 'alt', 'title', 'class', 'data-mention-id',
      'data-annotation-id', 'target', 'rel',
    ],
    ALLOW_DATA_ATTR: false,
  };

  transform(value: any, metadata: ArgumentMetadata) {
    if (metadata.type !== 'body') return value;
    if (typeof value !== 'object' || value === null) return value;
    return this.sanitizeObject(value);
  }

  private sanitizeObject(obj: any): any {
    if (Array.isArray(obj)) {
      return obj.map((item) => this.sanitizeValue(item, ''));
    }

    const sanitized: any = {};
    for (const [key, val] of Object.entries(obj)) {
      sanitized[key] = this.sanitizeValue(val, key);
    }
    return sanitized;
  }

  private sanitizeValue(val: any, key: string): any {
    if (typeof val === 'string') {
      if (SanitizePipe.RICH_TEXT_FIELDS.has(key)) {
        // Rich text — allow safe HTML, strip dangerous tags/attrs
        return DOMPurify.sanitize(val, SanitizePipe.PURIFY_CONFIG);
      }
      // Plain text — strip ALL HTML
      return DOMPurify.sanitize(val, { ALLOWED_TAGS: [], ALLOWED_ATTR: [] });
    }
    if (typeof val === 'object' && val !== null) {
      return this.sanitizeObject(val);
    }
    return val;
  }
}
