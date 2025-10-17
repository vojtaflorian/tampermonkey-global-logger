# Global Logger for Tampermonkey

A small, robust, and reusable centralized logging library for Tampermonkey userscripts. Share a single logger instance across multiple userscripts for unified log formatting, shared runtime configuration, and a consistent Session ID to simplify debugging.

## Features

- Singleton logger instance shared between userscripts
- Structured, colorized and collapsible console output
- Automatic context: script name, version, matched URL, and Session ID
- Performance timing helper for sync/async functions (`logger.time()`)
 - Dynamic log-level changes (`logger.setLogLevel()`)
- Global error catcher for uncaught exceptions and unhandled promise rejections
- Persistent configuration stored via `GM.setValue`

## Table of Contents

- [Installation](#installation)
- [Quick Start](#quick-start)
- [API Reference](#api-reference)
  - [Basic logging methods](#basic-logging-methods)
  - [Performance timing: `logger.time()`](#performance-timing-loggertime)
  - [Dynamic log level: `logger.setLogLevel()`](#dynamic-log-level-loggersetloglevel)
  - [Configuration: `logger.configure()`](#configuration-loggerconfigure)
- [What logs look like](#what-logs-look-like)
- [Complete usage example](#complete-usage-example)
- [Contributing](#contributing)
- [License](#license)

## Installation

The library is a single file: `global-logger.js`. Include it in your userscript using the `@require` directive.

Option A — Local development

1. Save `global-logger.js` somewhere on your computer.
2. Add the absolute file path to your userscript header (use the correct path format for your OS):

```js
// @require file:///path/to/global-logger.js
```

Option B — Production

Host `global-logger.js` at a stable URL (GitHub raw, Gist, Greasy Fork) and add:

```js
// @require https://raw.githubusercontent.com/username/repo/main/global-logger.js
```

## Quick Start

Wrap your script in an async IIFE and obtain the logger instance via `MyGlobalLogger.getInstance()`.

```js
// ==UserScript==
// @name         My Awesome Script
// @namespace    http://tampermonkey.net/
// @version      0.1
// @match        https://www.example.com/*
// @require      file:///path/to/your/global-logger.js
// @grant        none
// ==/UserScript==

(async function () {
  "use strict";

  const logger = await MyGlobalLogger.getInstance();

  logger.info("My script has started successfully.");
  logger.info("User data loaded.", { userId: 42, role: "admin" });
})();
```

## API Reference

### Basic logging methods

Each method receives a message string as the first argument and an optional details object as the second.

- `logger.debug(message, [details])` — low-level debug messages (hidden by default)
- `logger.info(message, [details])` — informational messages
- `logger.warn(message, [details])` — warnings and potential issues
- `logger.error(message, errorObject, [details])` — errors. Pass the caught `Error` object as the second parameter to preserve stack traces.

Example:

```js
logger.info("User has been loaded.", { userId: 123, role: "admin" });
logger.warn("The API response was slow.");

try {
  throw new Error("Something went wrong with the data.");
} catch (e) {
  logger.error("Failed to process user data.", e, { userId: 123 });
}
```

### Performance timing: `logger.time()`

Wrap a function to measure and log its execution time. Works for synchronous and asynchronous functions.

```js
// Synchronous
function complexCalculation() {
  for (let i = 0; i < 1e6; i++) {
    /* ... */
  }
}
const timedCalculation = logger.time(complexCalculation, "My Big Calculation");
timedCalculation();

// Asynchronous
async function fetchData() {
  return new Promise((resolve) => setTimeout(resolve, 500));
}
const timedFetch = logger.time(fetchData);
await timedFetch();
```

### Configuration: `logger.configure()`

Change logger behavior at runtime. Configuration is persisted between sessions.

```js
// Only show warnings and errors
await logger.configure({ logLevel: "WARN" });

// Temporarily disable all logging
await logger.configure({ enabled: false });
```

Options:

- `logLevel` (string) — `'DEBUG' | 'INFO' | 'WARN' | 'ERROR' | 'NONE'`
- `enabled` (boolean)

### Dynamic log level: `logger.setLogLevel()`
This new helper function allows scripts to change the logger's active log level at runtime.

- Added `logger.setLogLevel(level)`.

Usage:

```js
await logger.setLogLevel('DEBUG');
```

Details:

- The function accepts a single string: `'DEBUG'`, `'INFO'`, `'WARN'`, `'ERROR'`, or `'NONE'`.
- It is intentionally simple — only these exact values are accepted.
- It is robust: passing an invalid level will log a warning listing valid options and make no changes.
- The change is persisted for the current session (survives page reloads) because the function delegates to the existing `configure()` method to store the setting.

Note: `logger.setLogLevel()` calls `logger.configure()` internally and is therefore compatible with existing persistent configuration.

## What logs look like

Logs are structured and readable in modern browser consoles. Example (simplified):

[INFO] 14:30:15 — User data loaded.
[WARN] 14:30:16 — The API response was slow.
[ERROR] 14:30:17 — Failed to process user data.

Expanding an entry shows script name + version, matched URL, Session ID, the details object and an error stack trace when available.

## Complete usage example

```js
// ==UserScript==
// @name         Example Consumer Script
// @namespace    http://tampermonkey.net/
// @version      0.1
// @description  Demonstrates usage of the Global Logger Library
// @author       Your Name
// @match        https://www.example.com/*
// @require      file:///path/to/your/global-logger.js
// @grant        none
// ==/UserScript==

(async function () {
  "use strict";

  const logger = await MyGlobalLogger.getInstance();

  logger.info("Consumer script has started.");
  logger.debug("This is a debug message with details.", {
    userId: 123,
    status: "active",
  });
  logger.warn("This is a warning, a potential issue might exist.");

  // --- Basic Error Handling ---
  try {
    throw new Error("This is a test error.");
  } catch (e) {
    logger.error("A caught exception occurred.", e);
  }

  // --- Performance Timing ---
  async function asyncOperation() {
    return new Promise((resolve) => setTimeout(() => resolve("Done"), 150));
  }
  const timedAsyncOperation = logger.time(asyncOperation);
  await timedAsyncOperation();

  // --- Global Error Handlers ---
  setTimeout(() => {
    nonExistentFunction(); // will be caught by global error handler
  }, 500);

  setTimeout(() => {
    Promise.reject("Test unhandled promise rejection");
  }, 1000);
})();
```

## Contributing

Contributions welcome — please open issues or PRs. Include examples/tests when appropriate.

## License

Add license information here (e.g. MIT).

---

If you want, I can add badges, macOS/Linux `@require` examples, or a `USAGE.md` with advanced tips.
