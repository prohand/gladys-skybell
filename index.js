// -----------------------------------------------------------------------------
// Entry point of the SkyBell integration for Gladys Assistant.
//
// SDK wiring only: the handlers live in src/integration.js, registered BEFORE
// connect(). The SDK reads GLADYS_HOST_API_URL, GLADYS_INTEGRATION_TOKEN and
// GLADYS_INTEGRATION_SELECTOR from the environment the supervisor provides.
// -----------------------------------------------------------------------------

import { GladysIntegration, logger } from '@gladysassistant/integration-sdk';
import { registerHandlers } from './src/integration.js';

const gladys = new GladysIntegration();

// /data is the only writable volume of the container.
const integration = registerHandlers(gladys, {
  identityPath: `${process.env.DATA_DIR ?? '/data'}/skybell.json`,
});

// The SDK disconnects cleanly and exits on SIGTERM/SIGINT.
gladys.handleShutdown((signal) => {
  logger.info(`Received ${signal} -> graceful shutdown`);
  integration.stop();
});

logger.info('Starting the SkyBell integration...');
gladys.connect().catch((err) => {
  logger.error('Initial connection failed', err);
  process.exit(1);
});
