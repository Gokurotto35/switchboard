// Console lines for bug reports. log and warn are silent unless "Debug logs" is on in Settings.
const PREFIX = '[Switchboard]';
let enabled = false;

export const debug = {
  setEnabled(on) { enabled = Boolean(on); },
  log(...args) { if (enabled) console.log(PREFIX, ...args); },
  warn(...args) { if (enabled) console.warn(PREFIX, ...args); },
  error(...args) { console.error(PREFIX, ...args); },
};
