import { randomUUID } from 'crypto';
import { Request, Response, NextFunction } from 'express';

export function requestIdMiddleware(req: Request, res: Response, next: NextFunction) {
  const headerId = req.headers['x-request-id'];
  const requestId = typeof headerId === 'string' && headerId.trim() ? headerId.trim() : randomUUID();
  (req as any).requestId = requestId;
  res.setHeader('X-Request-Id', requestId);
  next();
}

export function errorHandler(err: any, req: Request, res: Response, _next: NextFunction) {
  const requestId: string = (req as any).requestId || randomUUID();
  const statusCode = Number(err?.status || err?.statusCode) || 500;
  const isProd = process.env.NODE_ENV === 'production';
  const rawMessage = typeof err?.message === 'string' && err.message ? err.message : 'Internal Server Error';
  const safeMessage = isProd && statusCode >= 500 ? 'Terjadi kesalahan internal server.' : rawMessage;
  const code = typeof err?.code === 'string' && err.code ? err.code : statusCode >= 500 ? 'INTERNAL_ERROR' : 'REQUEST_ERROR';

  console.error(
    JSON.stringify({
      level: 'error',
      request_id: requestId,
      method: req.method,
      path: req.originalUrl,
      status: statusCode,
      code,
      message: rawMessage,
      stack: err?.stack,
    })
  );

  res.status(statusCode).json({
    success: false,
    code,
    message: safeMessage,
    request_id: requestId,
    ...(!isProd && { stack: err?.stack }),
  });
}
