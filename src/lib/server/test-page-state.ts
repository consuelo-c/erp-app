import { vi } from 'vitest';

// Default `$app/state` for every server test; a test file's own vi.mock overrides it
vi.mock('$app/state', () => ({ page: { url: new URL('http://localhost/') } }));
