// ==UserScript==
// @name         Tampermonkey Global Logger Library
// @namespace    https://github.com/vojtaflorian/tampermonkey-global-logger
// @version      1.4.1
// @description  A production-ready, reusable, singleton logging library for Tampermonkey userscripts. Provides structured logging, performance monitoring, and global error handling with clickable source links.
// @author       Vojta Florian
// @grant        GM.info
// @grant        GM.getValue
// @grant        GM.setValue
// @updateURL    https://github.com/vojtaflorian/tampermonkey-global-logger/raw/refs/heads/main/tampermonkey-global-logger.user.js?v=@version
// @downloadURL https://github.com/vojtaflorian/tampermonkey-global-logger/raw/refs/heads/main/tampermonkey-global-logger.user.js?v=@version
// ==/UserScript==

/**
 * @class MyGlobalLogger
 * @description A singleton logging utility for Tampermonkey scripts.
 */
(function () {
  "use strict";

  if (window.MyGlobalLogger) {
    return;
  }

  const MyGlobalLogger = {
    _instance: null,
    _isInitialized: false,
    _initializationPromise: null,

    getInstance: function () {
      if (!this._initializationPromise) {
        this._initializationPromise = this._initialize();
      }
      return this._initializationPromise;
    },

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

        setLogLevel: async function (level) {
          if (typeof level !== "string") {
            this.warn(`Invalid log level provided: not a string.`, {
              receivedType: typeof level,
              validLevels: Object.keys(this.config.logLevels),
            });
            return;
          }
          const upperCaseLevel = level.toUpperCase();
          if (!this.config.logLevels.hasOwnProperty(upperCaseLevel)) {
            this.warn(`Invalid log level provided: '${level}'.`, {
              validLevels: Object.keys(this.config.logLevels),
            });
            return;
          }
          await this.configure({ logLevel: upperCaseLevel });
        },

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
          const callerInfo = MyGlobalLogger._getCallerInfo();

          // 1. Vybereme nativní funkci konzole podle úrovně
          const nativeLog =
            {
              DEBUG: console.debug,
              INFO: console.info,
              WARN: console.warn,
              ERROR: console.error,
            }[level] || console.log;

          // 2. Vypíšeme hlavní zprávu nativně (tím se aktivují filtry)
          nativeLog(
            `%c[${level}]%c ${timestamp} [${this.scriptInfo.name} | ${this.sessionId}] - ${message}`,
            style.base, // Styl pro [LEVEL]
            style.message // Styl pro zbytek zprávy (timestamp, script, session, message)
          );

          // 3. Všechny ostatní detaily dáme do vnořené, sbalené skupiny
          console.groupCollapsed(
            "%cDetails & Context",
            "color: #757575; font-style: italic;"
          ); // Nenápadný popisek
          console.log("%cSource:%c", style.label, style.text, callerInfo.link);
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
            console.log(details.error); // Vypíšeme celý objekt chyby
            delete details.error;
          }

          if (
            details &&
            typeof details === "object" &&
            Object.keys(details).length > 0
          ) {
            // viz Vylepšení 3
            console.log("%cDetails:%c", style.label, style.text);
            console.log(details);
          }
          console.groupEnd();
        },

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

        configure: async function (newConfig) {
          Object.assign(this.config, newConfig);
          await MyGlobalLogger._saveConfig(this.config);
          this.info("Logger configuration updated.", this.config);
        },
        clear: function () {
          console.clear();
        },
      };

      this._setupGlobalErrorHandlers(this._instance);
      this._isInitialized = true;
      return this._instance;
    },

    _generateSessionId: function () {
      return Math.random().toString(36).substring(2, 10);
    },

    _getScriptInfo: function () {
      try {
        return {
          name: GM.info.script.name || "Unknown Script",
          version: GM.info.script.version || "0.0.0",
        };
      } catch (e) {
        return { name: "Unknown Script", version: "0.0.0" };
      }
    },

    _getCallerInfo: function () {
      const err = new Error();
      const stack = err.stack || "";
      const lines = stack.split("\n");
      for (let i = 2; i < lines.length; i++) {
        if (lines[i] && !lines[i].includes("global-logger.user.js")) {
          let match = lines[i].match(/at (?:.* \()?(.*:\d+:\d+)\)?/);
          if (match && match[1]) {
            let source = match[1].split("/").pop();
            return { link: source || "unknown source" };
          }
        }
      }
      return { link: "unknown source" };
    },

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

    _loadConfig: async function () {
      const defaultConfig = {
        enabled: true,
        logLevel: "INFO",
        logLevels: { DEBUG: 0, INFO: 1, WARN: 2, ERROR: 3, NONE: 4 },
        styles: {
          // Let the browser handle the main text color for dark/light mode compatibility.
          // Accent colors are chosen for good contrast on both black and white backgrounds.
          DEBUG: {
            base: "color: #757575;",
            message: "",
            label: "color: #757575; font-weight: bold;",
            text: "",
          },
          INFO: {
            base: "color: #2196F3;",
            message: "",
            label: "color: #2196F3; font-weight: bold;",
            text: "",
          },
          WARN: {
            base: "color: #facc15;",
            message: "",
            label: "color: #facc15; font-weight: bold;",
            text: "",
          },
          ERROR: {
            base: "color: #F44336;",
            message: "",
            label: "color: #F44336; font-weight: bold;",
            text: "",
          },
        },
      };
      try {
        const savedConfig = await GM.getValue("global_logger_config", {});
        // Merge styles deeply to ensure new color scheme is applied even if old config exists
        if (savedConfig.styles) {
          delete savedConfig.styles;
        }
        return { ...defaultConfig, ...savedConfig };
      } catch (e) {
        console.error("Failed to load logger config from GM.getValue", e);
        return defaultConfig;
      }
    },

    _saveConfig: async function (config) {
      try {
        // Create a copy of the config to save, without the styles object
        const configToSave = { ...config };
        delete configToSave.styles;
        await GM.setValue("global_logger_config", configToSave);
      } catch (e) {
        console.error("Failed to save logger config with GM.setValue", e);
      }
    },
  };

  window.MyGlobalLogger = MyGlobalLogger;
})();
