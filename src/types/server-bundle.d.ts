declare module '*server.bundle.mjs' {
  import type { IncomingMessage, ServerResponse } from 'node:http';
  const app: (req: IncomingMessage, res: ServerResponse) => unknown;
  export default app;
}
