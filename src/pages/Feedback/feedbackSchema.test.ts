import { describe, expect, it } from 'vitest';
import { createFeedbackSchema } from './feedbackSchema';

const ui = (value: string) => value;
describe('customer feedback validation', () => {
  const valid = { message: 'The menu search does not return results.', name: '', contact: '', context: '/menu' };
  it('allows anonymous feedback and trims the description', () => {
    expect(createFeedbackSchema(ui).parse({ ...valid, message: `  ${valid.message}  ` }).message).toBe(valid.message);
  });
  it('rejects whitespace, short descriptions and oversized fields', () => {
    for (const message of ['        ', 'short', 'x'.repeat(2001)]) {
      expect(createFeedbackSchema(ui).safeParse({ ...valid, message }).success).toBe(false);
    }
    expect(createFeedbackSchema(ui).safeParse({ ...valid, context: 'x'.repeat(201) }).success).toBe(false);
  });
});
