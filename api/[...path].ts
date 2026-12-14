import app from '../server';

// Vercel's catch-all Node function forwards /api/* requests to the existing
// Express router, preserving the original request URL and HTTP method.
export default app;
