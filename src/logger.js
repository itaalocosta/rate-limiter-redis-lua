import pino from 'pino';

const isProd = process.env.NODE_ENV === 'production';
export default pino({
  level: process.env.LOG_LEVEL ?? 'info',
  transport: isProd ? undefined : {
    target: 'pino-pretty',
    options: { colorize: true, translateTime: 'HH:MM:ss.l', ignore: 'pid,hostname' }
  }
});
