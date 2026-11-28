const ENV = import.meta.env ?? {};

export const TOAST_DURATION_MS = 5000;
export const SUPPORT_EMAIL = "shanvit7@gmail.com";
export const APP_IS_DEVELOPMENT = ENV.DEV === true;
export const APP_LOGGING_ENABLED =
	APP_IS_DEVELOPMENT || ENV.VITE_ENABLE_LOGS === "true";
export const APP_REACT_SCAN_ENABLED = ENV.VITE_REACT_SCAN === "true";
const APP_BASE_URL = ENV.BASE_URL || "/";
export const APP_BASE_PATH = APP_BASE_URL.replace(/\/$/, "") || "/";
export const APP_FAVICON_URL = `${APP_BASE_URL}favicon.svg`;
export const APP_SITE_URL = (
	ENV.VITE_SITE_URL ?? `https://shanvit7.github.io${APP_BASE_PATH}`
).replace(/\/+$/, "");
