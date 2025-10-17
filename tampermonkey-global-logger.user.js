// ==UserScript==
// @name         Tampermonkey Global Logger Library
// @namespace    https://github.com/
// @version      1.0.0
// @description  A production-ready, reusable, singleton logging library for Tampermonkey userscripts. Provides structured logging, performance monitoring, and global error handling.
// @author       Vojta Florian
// @grant        GM.info
// @grant        GM.getValue
// @grant        GM.setValue
// ==/UserScript==

const MyGlobalLogger = (function() {
    'use strict';

    // Singleton instance holder.
    let instance;

    /**
     * Creates the single logger instance with its private scope and public API.
     * This function is executed only once.
     * @returns {Promise<object>} The logger instance API.
     */
    async function createInstance() {
        // --- Private State & Configuration ---

        const scriptInfo = GM.info.script;
        let config = {};
        const SESSION_ID_KEY = 'my_global_logger_session_id';
        const CONFIG_KEY = 'MyGlobalLogger_config';

        const DEFAULTS = {
            logLevel: 'INFO', // Possible values: DEBUG, INFO, WARN, ERROR, NONE
            enabled: true,
        };

        const LOG_LEVELS = {
            DEBUG: 1,
            INFO: 2,
            WARN: 3,
            ERROR: 4,
            NONE: 5,
        };

        // Styles for rich console output.
        const STYLES = {
            DEBUG: 'color: grey;',
            INFO: 'color: #03a9f4;',
            WARN: 'color: #ffc107; font-weight: bold;',
            ERROR: 'color: #f44336; font-weight: bold;',
        };

        // --- Initialization Functions ---

        /**
         * Loads configuration from GM storage, merging it with defaults.
         */
        async function loadConfig() {
            const savedConfig = await GM.getValue(CONFIG_KEY, {});
            config = { ...DEFAULTS, ...savedConfig };
        }

        /**
         * Retrieves the session ID from sessionStorage or creates a new one.
         * @returns {string} The unique session ID for this browser tab.
         */
        function getSessionId() {
            let sessionId = window.sessionStorage.getItem(SESSION_ID_KEY);
            if (!sessionId) {
                // Use crypto.randomUUID() for a cryptographically strong unique identifier.
                sessionId = self.crypto.randomUUID();
                window.sessionStorage.setItem(SESSION_ID_KEY, sessionId);
            }
            return sessionId;
        }

        // --- Core Logic: Logging & Rendering ---

        /**
         * Checks if a message at a given level should be logged based on the current configuration.
         * @param {string} level - The level of the message (e.g., 'INFO', 'WARN').
         * @returns {boolean} - True if the message should be logged.
         */
        function shouldLog(level) {
            if (!config.enabled) return false;
            const currentLevel = LOG_LEVELS[config.logLevel.toUpperCase()] || LOG_LEVELS.INFO;
            const messageLevel = LOG_LEVELS[level.toUpperCase()];
            return messageLevel >= currentLevel;
        }

        /**
         * Renders a structured log object to the browser's developer console.
         * @param {object} logObject - The complete log object to render.
         */
        function render(logObject) {
            const { level, message, timestamp, context, details, performance, error } = logObject;
            const style = STYLES[level] || '';
            const time = new Date(timestamp).toLocaleTimeString('en-US', { hour12: false });

            // Use a collapsed group for a clean, one-line summary.
            console.groupCollapsed(`%c[${level}] ${time} - ${message}`, style);

            console.log(`Script: ${context.scriptName} v${context.scriptVersion}`);
            console.log(`URL: ${context.url}`);
            console.log(`Session ID: ${context.sessionId}`);

            // Display details object as a table for better readability.
            if (details && Object.keys(details).length > 0) {
                console.log('Details:');
                console.table(details);
            }

            // Display performance metrics if available.
            if (performance) {
                console.log('Performance:');
                console.table(performance);
            }

            // Log the full error object for stack trace and inspection.
            if (error) {
                console.error(error);
            }

            console.groupEnd();
        }

        /**
         * The main logging function that constructs and processes the log object.
         * @param {string} level - The log level.
         * @param {string} message - The main log message.
         * @param {object} [data={}] - An object containing details, error, or performance info.
         */
        function log(level, message, data = {}) {
            if (!shouldLog(level)) return;

            const { error, performance, ...details } = data;

            const logObject = {
                timestamp: new Date().toISOString(),
                level,
                message,
                context: {
                    scriptName: scriptInfo.name,
                    scriptVersion: scriptInfo.version,
                    sessionId: sessionId,
                    url: window.location.href,
                },
                details,
                performance,
                error,
            };

            render(logObject);
        }

        // --- Global Error Handlers ---

        /**
         * Catches unhandled synchronous errors.
         */
        window.addEventListener('error', (event) => {
            const { message, filename, lineno, colno, error } = event;
            log('ERROR', `Unhandled synchronous error: ${message}`, {
                error,
                details: { source: `${filename}:${lineno}:${colno}` }
            });
        });

        /**
         * Catches unhandled promise rejections.
         */
        window.addEventListener('unhandledrejection', (event) => {
            log('ERROR', 'Unhandled promise rejection', {
                error: event.reason,
            });
        });

        // --- Initial setup ---
        const sessionId = getSessionId();
        await loadConfig();
        log('DEBUG', 'Logger instance initialized.');

        // --- Public API ---
        return {
            /**
             * Logs a debug message.
             * @param {string} message - The log message.
             * @param {object} [details] - Optional data object.
             */
            debug: (message, details) => log('DEBUG', message, details),

            /**
             * Logs an informational message.
             * @param {string} message - The log message.
             * @param {object} [details] - Optional data object.
             */
            info: (message, details) => log('INFO', message, details),

            /**
             * Logs a warning message.
             * @param {string} message - The log message.
             * @param {object} [details] - Optional data object.
             */
            warn: (message, details) => log('WARN', message, details),

            /**
             * Logs an error message.
             * @param {string} message - A descriptive error message.
             * @param {Error} error - The caught error object.
             * @param {object} [details] - Optional additional data.
             */
            error: (message, error, details) => log('ERROR', message, { ...details, error }),

            /**
             * Updates and persists the logger's configuration.
             * @param {object} newConfig - An object with new configuration values.
             */
            configure: async (newConfig) => {
                config = { ...config, ...newConfig };
                await GM.setValue(CONFIG_KEY, config);
                log('INFO', 'Logger configuration updated.', config);
            },

            /**
             * A function wrapper to measure the execution time of a function.
             * It is async-aware and handles both synchronous and asynchronous functions correctly.
             * @param {Function} fn - The function to measure.
             * @param {string} [fnName=fn.name] - An optional name for the function being timed.
             * @returns {Function} The wrapped function.
             */
            time: function(fn, fnName = fn.name) {
                return async function(...args) {
                    const t0 = performance.now();
                    try {
                        return await fn.apply(this, args);
                    } finally {
                        const t1 = performance.now();
                        const duration = t1 - t0;
                        log('DEBUG', `Execution time for '${fnName}'`, {
                            performance: { function: fnName, duration_ms: parseFloat(duration.toFixed(2)) }
                        });
                    }
                };
            }
        };
    }

    // --- Singleton Accessor ---
    return {
        /**
         * Gets the singleton logger instance.
         * Creates the instance on the first call.
         * @returns {Promise<object>} A promise that resolves to the logger instance.
         */
        getInstance: async function() {
            if (!instance) {
                instance = createInstance(); // Note: createInstance is async, but we store the promise.
            }
            return instance; // Subsequent calls will return the same promise, which resolves to the instance.
        }
    };
})();
