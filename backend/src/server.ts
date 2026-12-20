import { createApp } from './app.js';
import { loadConfig, loadDotEnv } from './config.js';
import { openDatabase } from './db/connection.js';
import { runMigrations } from './db/migrate.js';
import { createLogger } from './logger.js';

loadDotEnv();
const config = loadConfig();
const logger = createLogger();
const db = openDatabase(config.databasePath);
runMigrations(db);

const app = createApp({ db, config, logger });
const server = app.listen(config.port, config.host, () => {
  logger.info('server.started', {
    host: config.host,
    port: config.port,
    environment: config.nodeEnv,
    databasePath: config.databasePath,
    authEnabled: config.auth !== null,
  });
});

server.on('error', (error) => {
  logger.error('server.error', { error });
  process.exit(1);
});

let shuttingDown = false;
function shutdown(signal: string): void {
  if (shuttingDown) return;
  shuttingDown = true;
  logger.info('server.stopping', { signal });
  server.close(() => {
    db.close();
    process.exit(0);
  });
  setTimeout(() => process.exit(1), 5000).unref();
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
