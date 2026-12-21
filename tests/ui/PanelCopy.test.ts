import { describe, expect, it } from 'vitest';

import { errorStatus } from '@/ui/panel/PanelCopy';

describe('errorStatus', () => {
  it.each([
    [new Error('boom'), 'Error: boom'],
    [{ message: 'from an object' }, 'Error: from an object'],
    [Object.assign(new Error('emptied'), { message: '' }), 'Error: Error'],
    ['oops', 'Error: oops'],
    [null, 'Error: null'],
  ])('reads %o', (error, status) => {
    expect(errorStatus(error)).toBe(status);
  });
});
