import pino from "pino";
import { createApp } from "./app.js";
import { loadEnv } from "./config/env.js";

const env = loadEnv();
const logger = pino({ level: env.LOG_LEVEL });
const app = createApp();

app.listen(env.PORT, () => {
  logger.info(
    { port: env.PORT, webOrigin: env.WEB_ORIGIN },
    "VendorGraph server listening",
  );
});
