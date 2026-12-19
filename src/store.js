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
    // Réglages libres (toggles des commandes privacy, langue, bio…). Les clés
    // des anciens fichiers sont conservées telles quelles.
    if (!this.settings.data.cfg || typeof this.settings.data.cfg !== 'object' || Array.isArray(this.settings.data.cfg)) {
      this.settings.data.cfg = {};
    }
    if (!this.settings.data.custom || typeof this.settings.data.custom !== 'object' || Array.isArray(this.settings.data.custom)) {
      this.settings.data.custom = {};
    }
    if (!Array.isArray(this.settings.data.sudo)) this.settings.data.sudo = [];
    if (typeof this.settings.data.passHash !== 'string') this.settings.data.passHash = '';
    if (this.settings.data.lang !== 'en') this.settings.data.lang = 'fr';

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

  /* ── réglages libres (toggles, textes, langue…) ── */
  getCfg(key, fallback = false) {
    const value = this.settings.data.cfg[key];
    return value === undefined ? fallback : value;
  }

  setCfg(key, value) {
    this.settings.data.cfg[key] = value;
    this.settings.save();
    return value;
  }

  get lang() {
    return this.settings.data.lang === 'en' ? 'en' : 'fr';
  }

  set lang(value) {
    this.settings.data.lang = value === 'en' ? 'en' : 'fr';
    this.settings.save();
  }

  get passHash() {
    return this.settings.data.passHash || '';
  }

  set passHash(value) {
    this.settings.data.passHash = String(value || '');
    this.settings.save();
  }

  /* ── commandes personnalisées (.addcmd) ── */
  customList() {
    return { ...this.settings.data.custom };
  }

  customGet(name) {
    return this.settings.data.custom[String(name || '').toLowerCase()] || null;
  }

  customSet(name, entry) {
    this.settings.data.custom[String(name || '').toLowerCase()] = entry;
    this.settings.save();
  }

  customDel(name) {
    const key = String(name || '').toLowerCase();
    if (!(key in this.settings.data.custom)) return false;
    delete this.settings.data.custom[key];
    this.settings.save();
    return true;
  }

  /* ── sudoers (.addsudo) ── */
  sudoList() {
    return this.settings.data.sudo.map(String);
  }

  addSudo(number) {
    const n = String(number || '').replace(/\D/g, '');
    if (!n) return false;
    if (!this.settings.data.sudo.includes(n)) {
      this.settings.data.sudo.push(n);
      this.settings.save();
      return true;
    }
    return false;
  }

  delSudo(number) {
    const n = String(number || '').replace(/\D/g, '');
    const before = this.settings.data.sudo.length;
    this.settings.data.sudo = this.settings.data.sudo.filter((x) => x !== n);
    this.settings.save();
    return this.settings.data.sudo.length !== before;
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
