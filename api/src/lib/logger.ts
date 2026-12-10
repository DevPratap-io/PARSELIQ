import pino from "pino";
import { config } from "../config.js";

export const logger = pino(
  config.isProd || config.isTest
    ? { level: config.isTest ? "silent" : config.logLevel }
    : {
        level: config.logLevel,
        transport: {
          target: "pino-pretty",
          options: { colorize: true, translateTime: "HH:MM:ss", ignore: "pid,hostname" },
        },
      },
);
