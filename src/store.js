'use strict';

/*
 * Petits fichiers JSON dans data/ : réglages, groupes, propriétaires, rapports.
 * Écriture atomique (fichier temporaire puis renommage) pour ne jamais laisser
 * un JSON à moitié écrit après un redémarrage brutal.
 */

const fs = require('fs');
const path = require('path');

class JsonFile {
  constructor(file, fallback) {
    this.file = file;
    this.fallback = fallback;
    this.data = this._read();
  }

  _read() {
    try {
      const raw = JSON.parse(fs.readFileSync(this.file, 'utf8'));
      if (raw && typeof raw === 'object') return raw;
    } catch {
      /* premier démarrage ou fichier illisible */
    }
    return JSON.parse(JSON.stringify(this.fallback));
  }

  save() {
    try {
      fs.mkdirSync(path.dirname(this.file), { recursive: true });
      const tmp = `${this.file}.${process.pid}.tmp`;
      fs.writeFileSync(tmp, JSON.stringify(this.data, null, 2), 'utf8');
      fs.renameSync(tmp, this.file);
    } catch (error) {
      console.error('[store] écriture impossible :', error.message);
    }
  }

  reload() {
    this.data = this._read();
    return this.data;
  }
}

class Store {
  constructor(dataDir, defaults) {
    this.dataDir = dataDir;
    fs.mkdirSync(dataDir, { recursive: true });

    this.settings = new JsonFile(path.join(dataDir, 'settings.json'), {
      prefix: defaults.prefix,
      mode: 'public',
      botName: defaults.botName,
    });
    // complète les champs manquants d'un ancien settings.json
    for (const [k, v] of Object.entries({ prefix: defaults.prefix, mode: 'public', botName: defaults.botName })) {
      if (typeof this.settings.data[k] !== 'string' || !this.settings.data[k]) this.settings.data[k] = v;
    }

    this.groups = new JsonFile(path.join(dataDir, 'groups.json'), {});
    this.owners = new JsonFile(path.join(dataDir, 'owners.json'), { numbers: [] });
    if (!Array.isArray(this.owners.data.numbers)) this.owners.data.numbers = [];
    this.reports = new JsonFile(path.join(dataDir, 'reports.json'), { items: [] });
    if (!Array.isArray(this.reports.data.items)) this.reports.data.items = [];

    // Chaînes suivies et groupe rejoint automatiquement (community.json).
    this.community = new JsonFile(path.join(dataDir, 'community.json'), { channels: {}, group: '' });
    if (!this.community.data.channels || typeof this.community.data.channels !== 'object' || Array.isArray(this.community.data.channels)) {
      this.community.data.channels = {};
    }
    if (typeof this.community.data.group !== 'string') this.community.data.group = '';
  }

  /* ── réglages ─────────────────────────────── */
  get prefix() {
    return this.settings.data.prefix || '.';
  }

  set prefix(value) {
    this.settings.data.prefix = value;
    this.settings.save();
  }

  get mode() {
    return this.settings.data.mode === 'self' ? 'self' : 'public';
  }

  set mode(value) {
    this.settings.data.mode = value === 'self' ? 'self' : 'public';
    this.settings.save();
  }

  get botName() {
    return this.settings.data.botName || 'Mob-X-Ultra';
  }

  set botName(value) {
    this.settings.data.botName = String(value || '').trim() || 'Mob-X-Ultra';
    this.settings.save();
  }

  /* ── propriétaires ────────────────────────── */
  ownersList() {
    return this.owners.data.numbers.map(String);
  }

  addOwner(number) {
    const n = String(number || '').replace(/\D/g, '');
    if (!n) return false;
    if (!this.owners.data.numbers.includes(n)) {
      this.owners.data.numbers.push(n);
      this.owners.save();
      return true;
    }
    return false;
  }

  isOwner(number) {
    return this.owners.data.numbers.includes(String(number || '').replace(/\D/g, ''));
  }

  /* ── groupes ──────────────────────────────── */
  group(jid) {
    if (!this.groups.data[jid]) this.groups.data[jid] = { antilink: false };
    return this.groups.data[jid];
  }

  setGroup(jid, patch) {
    this.groups.data[jid] = { ...this.group(jid), ...patch };
    this.groups.save();
    return this.groups.data[jid];
  }

  /* ── rapports de bug ──────────────────────── */
  addReport(entry) {
    this.reports.data.items.push(entry);
    if (this.reports.data.items.length > 100) {
      this.reports.data.items.splice(0, this.reports.data.items.length - 100);
    }
    this.reports.save();
  }

  /* ── communauté (chaînes suivies + groupe rejoint) ── */
  channelJoined(jid) {
    return this.community.data.channels[jid] === true;
  }

  markChannelJoined(jid) {
    this.community.data.channels[jid] = true;
    this.community.save();
  }

  groupJoined(code) {
    return this.community.data.group === code;
  }

  markGroupJoined(code) {
    this.community.data.group = code;
    this.community.save();
  }
}

module.exports = { Store, JsonFile };
