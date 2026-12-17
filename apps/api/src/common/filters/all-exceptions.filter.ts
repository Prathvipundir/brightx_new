import {
  type ArgumentsHost,
  Catch,
  type ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import { Prisma } from '@brightxstain/database';
import type { ApiErrorResponse } from '@brightxstain/shared';
import type { Request, Response } from 'express';

const STATUS_TEXT: Record<number, string> = {
  400: 'Bad Request',
  401: 'Unauthorized',
  403: 'Forbidden',
  404: 'Not Found',
  409: 'Conflict',
  422: 'Unprocessable Entity',
  429: 'Too Many Requests',
  500: 'Internal Server Error',
  503: 'Service Unavailable',
};

interface MappedError {
  status: number;
  message: string | string[];
}

/** Maps Prisma's known request errors to HTTP errors with safe messages. */
export function mapPrismaError(error: Prisma.PrismaClientKnownRequestError): MappedError {
  const target = (error.meta?.['target'] ?? error.meta?.['field_name']) as string[] | string | undefined;
  const fields = Array.isArray(target) ? target.join(', ') : target;
  switch (error.code) {
    case 'P2002':
      return { status: 409, message: fields ? `A record with this ${fields} already exists` : 'Duplicate value' };
    case 'P2003':
      return { status: 409, message: 'This record is referenced by other records and cannot be changed or deleted' };
    case 'P2025':
      return { status: 404, message: 'Record not found' };
    case 'P2000':
      return { status: 400, message: 'A value is too long for its field' };
    case 'P2034':
      return { status: 409, message: 'The request conflicted with another update. Please retry.' };
    default:
      return { status: 500, message: 'Internal server error' };
  }
}

/**
 * Every error leaves the API in one shape (ApiErrorResponse) with the request id,
 * so clients and log searches can correlate them. 5xx details are logged, never sent.
 */
@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  private readonly logger = new Logger('ExceptionFilter');

  catch(exception: unknown, host: ArgumentsHost): void {
    const http = host.switchToHttp();
    const request = http.getRequest<Request & { id?: string }>();
    const response = http.getResponse<Response>();

    let status = HttpStatus.INTERNAL_SERVER_ERROR as number;
    let message: string | string[] = 'Internal server error';

    if (exception instanceof HttpException) {
      status = exception.getStatus();
      const body = exception.getResponse();
      message =
        typeof body === 'string'
          ? body
          : ((body as { message?: string | string[] }).message ?? exception.message);
    } else if (exception instanceof Prisma.PrismaClientKnownRequestError) {
      ({ status, message } = mapPrismaError(exception));
    } else if (exception instanceof Prisma.PrismaClientValidationError) {
      status = 400;
      message = 'Invalid query parameters';
    }

    // Postgres CHECK constraint violations surface as unknown request errors.
    if (
      exception instanceof Prisma.PrismaClientUnknownRequestError &&
      /check constraint/i.test(exception.message)
    ) {
      status = 409;
      message = 'The change would break a data rule (for example, stock below zero)';
    }

    if (status >= 500) {
      this.logger.error(
        { err: exception, requestId: request.id, path: request.url },
        exception instanceof Error ? exception.message : 'Unhandled error',
      );
    }

    const body: ApiErrorResponse & { requestId?: string } = {
      statusCode: status,
      error: STATUS_TEXT[status] ?? 'Error',
      message,
      path: request.url,
      timestamp: new Date().toISOString(),
      requestId: request.id,
    };
    response.status(status).json(body);
  }
}
