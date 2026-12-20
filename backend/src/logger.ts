export interface Logger {
  info(message: string, fields?: Record<string, unknown>): void;
  warn(message: string, fields?: Record<string, unknown>): void;
  error(message: string, fields?: Record<string, unknown>): void;
}

function serializeFields(fields: Record<string, unknown>): Record<string, unknown> {
  const serialized: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(fields)) {
    if (value instanceof Error) {
      serialized[key] = { name: value.name, message: value.message };
    } else {
      serialized[key] = value;
    }
  }
  return serialized;
}

export function createLogger(
  options: { silent?: boolean; stream?: NodeJS.WritableStream } = {},
): Logger {
  const stream = options.stream ?? process.stdout;
  const write = (level: 'info' | 'warn' | 'error', message: string, fields = {}): void => {
    if (options.silent) return;
    const entry = {
      level,
      time: new Date().toISOString(),
      message,
      ...serializeFields(fields),
    };
    stream.write(`${JSON.stringify(entry)}\n`);
  };
  return {
    info: (message, fields) => write('info', message, fields),
    warn: (message, fields) => write('warn', message, fields),
    error: (message, fields) => write('error', message, fields),
  };
}

export const silentLogger: Logger = createLogger({ silent: true });
