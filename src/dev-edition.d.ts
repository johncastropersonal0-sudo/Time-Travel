/** set by vite.config.ts: true only in the hidden /dev/ edition of the launch site */
declare const __DEV_EDITION__: boolean;
/** salted PBKDF2 hash of the developer passcode (never the passcode itself), only in the /dev/ edition */
declare const __DEV_PASSHASH__: string;
