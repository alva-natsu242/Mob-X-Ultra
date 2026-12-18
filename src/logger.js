'use strict';

/*
 * Journal simple : affiche dans la console et garde les derniers messages
 * en mémoire (lus par la commande .logs).
 */

const MAX_LINES = 200;

function stamp(date = new Date()) {
  return date.toISOString().replace('T', ' ').slice(0, 19);
}

class Logger {
  constructor() {
    this.lines = [];
  }

  _push(level, args) {
    const text = args
      .map((a) => {
        if (a instanceof Error) return a.stack || a.message;
        if (typeof a === 'string') return a;
        try {
          return JSON.stringify(a);
        } catch {
          return String(a);
        }
      })
      .join(' ');
    const line = `[${stamp()}] ${level} ${text}`;
    this.lines.push(line);
    if (this.lines.length > MAX_LINES) this.lines.splice(0, this.lines.length - MAX_LINES);
    return line;
  }

  info(...args) {
    console.log(this._push('INFO', args));
  }

  warn(...args) {
    console.warn(this._push('WARN', args));
  }

  error(...args) {
    console.error(this._push('ERR ', args));
  }

  tail(count = 15) {
    const n = Math.max(1, Math.min(Number(count) || 15, 80));
    return this.lines.slice(-n);
  }
}

module.exports = { Logger };
