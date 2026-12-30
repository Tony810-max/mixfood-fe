import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { Label } from './label';

afterEach(cleanup);
describe('required field labels', () => {
  it('highlights required markers in translated labels without changing their text', () => {
    render(<><Label htmlFor="required">Bạn gặp vấn đề gì? *</Label><textarea id="required" required /></>);
    expect(screen.getByLabelText('Bạn gặp vấn đề gì? *')).toBeRequired();
    expect(screen.getByText('*')).toHaveClass('text-destructive');
  });
  it('supports the split label and marker pattern used by feedback and careers', () => {
    render(<Label>{'What happened?'} *</Label>);
    expect(screen.getByText('*')).toHaveClass('text-destructive');
  });
});
