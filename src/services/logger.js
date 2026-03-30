// src/services/logger.js
import pino from 'pino';
import { config } from '../config/index.js';

const transport = config.isDev
  ? pino.transport({
      target: 'pino-pretty',
      options: { colorize: true, translateTime: 'HH:MM:ss', ignore: 'pid,hostname', messageFormat: '[{module}] {msg}' },
    })
  : undefined;

export const logger = pino(
  {
    level: config.isDev ? 'debug' : 'info',
    redact: { paths: ['token', 'authorization', '*.token', '*.serviceKey', '*.jwtSecret', '*.secret', 'req.headers.authorization'], censor: '[REDACTED]' },
    base: { env: config.nodeEnv, pid: process.pid },
    timestamp: pino.stdTimeFunctions.isoTime,
    serializers: { err: pino.stdSerializers.err, error: pino.stdSerializers.err },
  },
  transport,
);

export function createLogger(module) {
  return logger.child({ module });
}
