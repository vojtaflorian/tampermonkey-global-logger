// ==UserScript==
// @name         Tampermonkey Global Logger Library
// @namespace    https://github.com/vojtaflorian/tampermonkey-global-logger
// @version      1.1.0
// @description  A production-ready, reusable, singleton logging library for Tampermonkey userscripts. Provides structured logging, performance monitoring, and global error handling with clickable source links.
// @author       Vojta Florian
// @grant        GM.info
// @grant        GM.getValue
// @grant        GM.setValue
// ==/UserScript==

/**
 * @class MyGlobalLogger
 * @description A singleton logging utility for Tampermonkey scripts.
 *
 * This class is exposed to the global window object to ensure that all scripts
 * using it share the same instance, session ID, and configuration.
 *
 * Features:
 * - Singleton pattern: One instance across all userscripts.
 * - Structured, color-coded logging.
 * - Persistent configuration (log level, enabled status).
 * - Automatic context (script name, version, session ID).
 * - Performance timing for functions.
 * - Global error and unhandled promise rejection catching.
 * - Clickable source links that point to the user's script, not the logger library.
 *
 * @example
 * (async function() {
 * const logger = await MyGlobalLogger.getInstance();
 * logger.info('Script started.', { user: 'JohnDoe' });
 * })();
 */
(function () {
  "use strict";

  // Check if the logger is already defined on the window object
  if (window.MyGlobalLogger) {
    // If another script tries to @require this file, do nothing if the logger already exists.
    // This ensures the singleton pattern is respected.
    return;
  }

  const MyGlobalLogger = {
    _instance: null,
    _isInitialized: false,
    _initializationPromise: null,

    /**
     * The main entry point to get the logger instance.
     * Ensures the logger is initialized only once.
     * @returns {Promise<object>} A promise that resolves with the logger instance.
     */
    getInstance: function () {
      if (!this._initializationPromise) {
        this._initializationPromise = this._initialize();
      }
      return this._initializationPromise;
    },

    /**
     * Initializes the logger instance, configuration, and global handlers.
     * This is called only once.
     * @private
     */
    _initialize: async function () {
      if (this._isInitialized) {
        return this._instance;
      }

      const config = await this._loadConfig();
      const sessionId = this._generateSessionId();
      const scriptInfo = this._getScriptInfo();

      this._instance = {
        config,
        sessionId,
        scriptInfo,

        debug: function (message, details = {}) {
          this.log("DEBUG", message, details);
        },
        info: function (message, details = {}) {
          this.log("INFO", message, details);
        },
        warn: function (message, details = {}) {
          this.log("WARN", message, details);
        },
        error: function (message, error, details = {}) {
          this.log("ERROR", message, { ...details, error });
        },

        /**
         * The core logging function.
         * @param {string} level - The log level (e.g., 'INFO', 'ERROR').
         * @param {string} message - The main log message.
         * @param {object} details - An object containing additional context.
         */
        log: function (level, message, details = {}) {
          if (
            !this.config.enabled ||
            this.config.logLevels[level] <
              this.config.logLevels[this.config.logLevel]
          ) {
            return;
          }

          const timestamp = new Date().toLocaleTimeString("en-GB");
          const style = this.config.styles[level];
          const callerInfo = MyGlobalLogger._getCallerInfo(); // Get the source link

          // The main group header is now clickable and points to the source
          console.groupCollapsed(
            `%c[${level}]%c ${timestamp} - ${message}`,
            style.base,
            style.message,
            `\n@ ${callerInfo.link}`
          );

          console.log(
            "%cScript:%c",
            style.label,
            style.text,
            `${this.scriptInfo.name} v${this.scriptInfo.version}`
          );
          console.log(
            "%cURL:%c",
            style.label,
            style.text,
            window.location.href
          );
          console.log(
            "%cSession ID:%c",
            style.label,
            style.text,
            this.sessionId
          );

          if (details.error instanceof Error) {
            console.log(
              "%cError:%c",
              style.label,
              style.text,
              details.error.message
            );
            console.log(details.error); // Log the full error object for stack trace
            delete details.error;
          }

          if (Object.keys(details).length > 0) {
            console.log("%cDetails:%c", style.label, style.text);
            console.log(details);
          }

          console.groupEnd();
        },

        /**
         * Wraps a function to measure its execution time.
         * @param {Function} fn - The function to measure.
         * @param {string} [name=fn.name] - A custom name for the timer.
         * @returns {Function} The wrapped function.
         */
        time: function (fn, name) {
          const timerName = name || fn.name || "Anonymous Function";
          const self = this;

          return async function (...args) {
            const start = performance.now();
            self.info(`Timer '${timerName}' started.`);
            try {
              const result = await fn.apply(this, args);
              const end = performance.now();
              const duration = (end - start).toFixed(2);
              self.info(`Timer '${timerName}' finished.`, {
                duration_ms: duration,
              });
              return result;
            } catch (e) {
              const end = performance.now();
              const duration = (end - start).toFixed(2);
              self.error(`Timer '${timerName}' failed after ${duration}ms.`, e);
              throw e;
            }
          };
        },

        /**
         * Updates and persists the logger's configuration.
         * @param {object} newConfig - The configuration object to update.
         */
        configure: async function (newConfig) {
          Object.assign(this.config, newConfig);
          await MyGlobalLogger._saveConfig(this.config);
          this.info("Logger configuration updated.", this.config);
        },
      };

      this._setupGlobalErrorHandlers(this._instance);
      this._isInitialized = true;
      return this._instance;
    },

    /**
     * Generates a short, 8-character alphanumeric session ID.
     * @private
     */
    _generateSessionId: function () {
      return Math.random().toString(36).substring(2, 10);
    },

    /**
     * Gets metadata about the currently running Tampermonkey script.
     * @private
     */
    _getScriptInfo: function () {
      try {
        // GM.info is available in modern Tampermonkey/Greasemonkey
        return {
          name: GM.info.script.name || "Unknown Script",
          version: GM.info.script.version || "0.0.0",
        };
      } catch (e) {
        return { name: "Unknown Script", version: "0.0.0" };
      }
    },

    /**
     * Parses the call stack to find the location in the user's script
     * where the logger was called from.
     * @private
     * @returns {{link: string}} An object with the clickable source link.
     */
    _getCallerInfo: function () {
      const err = new Error();
      const stack = err.stack || "";
      const lines = stack.split("\n");

      // Find the first line in the stack that is NOT part of this logger file.
      // This is the line from the consumer script.
      for (let i = 2; i < lines.length; i++) {
        if (lines[i] && !lines[i].includes("global-logger.user.js")) {
          let match = lines[i].match(/at (?:.* \()?(.*:\d+:\d+)\)?/);
          if (match && match[1]) {
            // Extract just the file, line, and column number for a cleaner look
            let source = match[1].split("/").pop();
            return { link: source || "unknown source" };
          }
        }
      }
      return { link: "unknown source" };
    },

    /**
     * Sets up global handlers to catch unhandled errors and promise rejections.
     * @param {object} loggerInstance - The logger instance to use.
     * @private
     */
    _setupGlobalErrorHandlers: function (loggerInstance) {
      window.addEventListener("error", function (event) {
        loggerInstance.error(
          "Unhandled global error caught.",
          event.error || new Error(event.message)
        );
      });
      window.addEventListener("unhandledrejection", function (event) {
        loggerInstance.error(
          "Unhandled promise rejection caught.",
          event.reason
        );
      });
    },

    // --- Configuration Persistence ---

    _loadConfig: async function () {
      const defaultConfig = {
        enabled: true,
        logLevel: "INFO", // DEBUG, INFO, WARN, ERROR, NONE
        logLevels: { DEBUG: 0, INFO: 1, WARN: 2, ERROR: 3, NONE: 4 },
        styles: {
          DEBUG: {
            base: "color: #9E9E9E;",
            message: "color: #BDBDBD;",
            label: "color: #9E9E9E; font-weight: bold;",
            text: "color: #BDBDBD;",
          },
          INFO: {
            base: "color: #2196F3;",
            message: "color: #424242;",
            label: "color: #2196F3; font-weight: bold;",
            text: "color: #424242;",
          },
          WARN: {
            base: "color: #FFC107;",
            message: "color: #424242;",
            label: "color: #FFC107; font-weight: bold;",
            text: "color: #424242;",
          },
          ERROR: {
            base: "color: #F44336;",
            message: "color: #424242;",
            label: "color: #F44336; font-weight: bold;",
            text: "color: #424242;",
          },
        },
      };
      try {
        const savedConfig = await GM.getValue("global_logger_config", {});
        return { ...defaultConfig, ...savedConfig };
      } catch (e) {
        console.error("Failed to load logger config from GM.getValue", e);
        return defaultConfig;
      }
    },

    _saveConfig: async function (config) {
      try {
        await GM.setValue("global_logger_config", config);
      } catch (e) {
        console.error("Failed to save logger config with GM.setValue", e);
      }
    },
  };

  // Expose the logger factory to the global scope
  window.MyGlobalLogger = MyGlobalLogger;
})();
