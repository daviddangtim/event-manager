import type { Request, Response, NextFunction } from 'express';

type HttpError = Error & {
  status?: number;
  statusCode?: number;
  code?: string;
  cause?: { code?: string };
};

export function errorHandler(
  err: HttpError,
  req: Request,
  res: Response,
  _next: NextFunction
) {
  const status = err.status ?? err.statusCode ?? 500;
  const pgCode = err.code ?? err.cause?.code;

  console.error(
    '[ERROR]',
    JSON.stringify({
      method: req.method,
      path: req.originalUrl,
      status,
      pgCode,
      message: err.message,
      userId: req.user?.id ?? 'anonymous',
      stack: status >= 500 ? err.stack : undefined,
    })
  );

  if (pgCode === '23505') {
    return res.status(409).json({
      message: 'A record with that unique value already exists.',
    });
  }

  if (pgCode === '22P02') {
    return res.status(400).json({
      message: 'Invalid identifier or input format.',
    });
  }

  if (status < 500) {
    return res.status(status).json({
      message: err.message || 'Request failed.',
    });
  }

  return res.status(500).json({
    message: 'Internal server error.',
  });
}