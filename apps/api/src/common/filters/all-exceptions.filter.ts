import { Catch, HttpException, Logger, type ArgumentsHost, type ExceptionFilter } from "@nestjs/common";
import type { Request, Response } from "express";

/** Tek hata biçimi: { statusCode, error }. Beklenmeyen hatanın ayrıntısı yalnızca günlüğe yazılır. */
@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  private readonly log = new Logger("HTTP");

  catch(e: unknown, host: ArgumentsHost) {
    const res = host.switchToHttp().getResponse<Response>();
    const req = host.switchToHttp().getRequest<Request>();
    const status = e instanceof HttpException ? e.getStatus() : 500;
    if (status >= 500) this.log.error(`${req.method} ${req.path} → ${status}`, e instanceof Error ? e.stack : String(e));
    if (res.headersSent) return;
    res.status(status).json({ statusCode: status, error: e instanceof HttpException ? e.message : "server_error" });
  }
}
