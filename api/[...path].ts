import app from '../server.ts';

// Use an explicit TypeScript extension so Vercel's function bundler resolves
// and bundles the Express application instead of leaving a bare ESM import.
export default app;
