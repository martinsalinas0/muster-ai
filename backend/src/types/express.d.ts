import type { AuthContext } from '../auth/roles.ts';

declare global {
  namespace Express {
    interface Request {
      /** Set by the authenticate middleware from a verified access token. */
      auth?: AuthContext;
    }
  }
}

export {};
