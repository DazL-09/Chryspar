import type { IncomingMessage, ServerResponse } from 'http';
import app from '../src/index';

export default function handler(req: IncomingMessage, res: ServerResponse): void {
  app(req as any, res as any);
}
