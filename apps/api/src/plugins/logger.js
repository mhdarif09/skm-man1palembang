import pino from 'pino';
import { env, isProduction, isTest } from '../config/index.js';

/**
 * Builds the Pino instance used by Fastify.
 * Secrets are redacted here so they can never appear in any log line.
 */
export function buildLogger() {
  const redact = {
    paths: [
      'req.headers.authorization',
      'req.headers.cookie',
      'res.headers["set-cookie"]',
      '*.password',
      '*.passwordHash',
      '*.sessionSecret',
      '*.databaseUrl',
      '*.DATABASE_URL',
    ],
    remove: true,
  };

  if (isProduction || isTest) {
    return pino({ level: env.LOG_LEVEL, redact });
  }

  return pino({
    level: env.LOG_LEVEL,
    redact,
    transport: {
      target: 'pino-pretty',
      options: { colorize: true, translateTime: 'HH:MM:ss', ignore: 'pid,hostname' },
    },
  });
}
