import { Logger } from '@nestjs/common';
import { sanitizeErrorMessage } from '../filters/http-exception.filter';

export type LogLevel = 'log' | 'warn' | 'error';

function sanitizeValue(value: unknown): unknown {
  if (typeof value === 'string') {
    return sanitizeErrorMessage(value);
  }
  if (Array.isArray(value)) {
    return value.map((item) => sanitizeValue(item));
  }
  if (value !== null && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (k.toLowerCase().includes('apikey') || k.toLowerCase().includes('api_key')) {
        out[k] = '[REDACTED]';
      } else {
        out[k] = sanitizeValue(v);
      }
    }
    return out;
  }
  return value;
}

/**
 * Emits single-line JSON structured operational logs via NestJS Logger with
 * automatic API-key and secret redaction.
 */
export function logStructured(
  logger: Logger,
  level: LogLevel,
  event: string,
  fields: Record<string, unknown> = {},
): void {
  const payload = {
    event,
    timestamp: new Date().toISOString(),
    ...(sanitizeValue(fields) as Record<string, unknown>),
  };

  const line = JSON.stringify(payload);
  if (level === 'error') {
    logger.error(line);
  } else if (level === 'warn') {
    logger.warn(line);
  } else {
    logger.log(line);
  }
}
