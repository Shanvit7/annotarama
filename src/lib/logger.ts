import { APP_LOGGING_ENABLED as LOGGING_ENABLED } from "@/lib/constants";

export const logger = {
	log: (...args: unknown[]) => {
		if (LOGGING_ENABLED) console.log(...args);
	},
	info: (...args: unknown[]) => {
		if (LOGGING_ENABLED) console.info(...args);
	},
	warn: (...args: unknown[]) => {
		if (LOGGING_ENABLED) console.warn(...args);
	},
	error: (...args: unknown[]) => {
		console.error(...args);
	},
	debug: (...args: unknown[]) => {
		if (LOGGING_ENABLED) console.debug(...args);
	},
};
