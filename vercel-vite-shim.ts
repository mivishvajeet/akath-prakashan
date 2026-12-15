// Production Vercel functions never run the local Vite development middleware.
// This shim prevents Vite/Rolldown native bindings from loading in the serverless runtime.
export async function createServer(): Promise<never> {
  throw new Error('Vite development server is unavailable in the Vercel production runtime.');
}
