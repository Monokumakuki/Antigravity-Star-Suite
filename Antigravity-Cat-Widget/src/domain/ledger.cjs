const fs = require("node:fs");
const { readJson, writeJson } = require("../../../shared/storage.cjs");
const validCount = value => Number.isSafeInteger(value) && value >= 0 ? value : null;
function localDate(date = new Date()) {
  return [date.getFullYear(), String(date.getMonth() + 1).padStart(2, "0"), String(date.getDate()).padStart(2, "0")].join("-");
}
function makeRecord(step, sessionId, previous) {
  if (!Number.isSafeInteger(step?.step_index) || step.step_index < 0 || step.status !== "DONE") return null;
  if (typeof sessionId !== "string" || !sessionId || sessionId.length > 256) return null;
  if (typeof step.created_at !== "string" || !step.created_at.trim()) return null;
  const date = new Date(step.created_at);
  if (!Number.isFinite(date.getTime())) return null;
  const tokens = {
    input: previous?.tokens.input ?? validCount(step.input_tokens),
    cache: previous?.tokens.cache ?? validCount(step.cache_read_tokens),
    output: previous?.tokens.output ?? validCount(step.output_tokens)
  };
  if (Object.values(tokens).every(value => value === null)) return null;
  tokens.total = Object.values(tokens).every(value => value !== null)
    ? tokens.input + tokens.cache + tokens.output : null;
  if (!Number.isSafeInteger(tokens.total)) tokens.total = null;
  return {
    id: sessionId + ":" + step.step_index, sessionId, stepIndex: step.step_index,
    timestamp: previous?.timestamp || date.toISOString(),
    date: localDate(previous ? new Date(previous.timestamp) : date),
    tokens, model: typeof step.model==="string"?step.model.slice(0,128):previous?.model||null, turnCost: null, status: "DONE", kind: "model-step", quality: "observed"
  };
}
class UsageLedger {
  constructor(options = {}) {
    this.storagePath = options.storagePath || null;
    this.now = options.now || (() => new Date());
    this.records = new Map();
    this.quotaRemainingPercent = null;
    this.loaded = !this.storagePath;
    this._loading = null;
    if (this.storagePath && !options.deferLoad) this.loadSync();
  }
  _ingest(stored) {
    for (const row of Array.isArray(stored?.records) ? stored.records : []) {
      if (!row || typeof row !== "object") continue;
      const record = makeRecord({
        model:row.model, step_index: row.stepIndex, status: row.status, created_at: row.timestamp,
        input_tokens: row.tokens?.input, cache_read_tokens: row.tokens?.cache,
        output_tokens: row.tokens?.output
      }, row.sessionId);
      if (record && record.id === row.id && !this.records.has(record.id)) this.records.set(record.id, record);
    }
  }
  loadSync() {
    if (this.loaded || !this.storagePath) return;
    this._ingest(readJson(this.storagePath, { records: [] }));
    this.loaded = true;
  }
  async load() {
    if (this.loaded || !this.storagePath) return;
    if (this._loading) return this._loading;
    this._loading = (async () => {
      try {
        const raw = await fs.promises.readFile(this.storagePath, "utf8");
        this._ingest(JSON.parse(raw));
      } catch {}
      finally {
        this.loaded = true;
        this._loading = null;
      }
    })();
    return this._loading;
  }
  recordStep(step, sessionId = step?.sessionId || "local") {
    const previous = this.records.get(sessionId + ":" + step?.step_index);
    const record = makeRecord(step, sessionId, previous);
    if (!record) return null;
    if (previous && previous.model===record.model && JSON.stringify(previous.tokens) === JSON.stringify(record.tokens)) return null;
    this.records.set(record.id, record);
    // Fill late numeric metadata without another completion bubble or sound.
    return previous ? { ...record, updated: true } : record;
  }
  save() {
    if (!this.storagePath) return;
    if (!this.loaded) this.loadSync();
    const cutoff = this.now().getTime() - 90 * 86400000;
    writeJson(this.storagePath, {
      schemaVersion: 2,
      records: [...this.records.values()].filter(row => new Date(row.timestamp).getTime() >= cutoff)
    });
  }
  calculateTurnCost() { return null; }
  getQuotaStatus() {
    const value = this.quotaRemainingPercent;
    const known = typeof value === "number" && Number.isFinite(value) && value >= 0 && value <= 100;
    return {
      display: known ? Math.round(value) + "%" : "—", value: known ? value : null,
      status: known ? (value <= 20 ? "critical" : "normal") : "unknown", isKnown: known,
      source: known ? "手动记录 · 非服务端" : "尚未读取真实额度",
      quality: known ? "manual" : "unknown", ariaValueNow: known ? value : null
    };
  }
  getSnapshot() {
    const date = localDate(this.now());
    const byDay=new Map();
    const current=this.now();
    for(let i=14;i>=0;i--){
      const d=new Date(current.getFullYear(),current.getMonth(),current.getDate()-i);
      const key=localDate(d);
      byDay.set(key,{date:key,shortLabel:(d.getMonth()+1)+"/"+d.getDate(),isToday:i===0,totalTokens:0,newAndOutputTokens:0,cacheRead:0,steps:0,sessions:new Set()});
    }
    for(const row of this.records.values()){
      const day=byDay.get(row.date);if(!day)continue;
      const fresh=(row.tokens.input??0)+(row.tokens.output??0),cached=row.tokens.cache??0;
      day.newAndOutputTokens+=fresh;day.cacheRead+=cached;day.totalTokens+=fresh+cached;day.steps++;day.sessions.add(row.sessionId);
    }
    const last15Days=[...byDay.values()].map(({sessions,...day})=>({...day,conversations:sessions.size}));
    const rows = [...this.records.values()].filter(row => row.date === date);
    const sum = key => {
      if (!rows.length || rows.some(row => row.tokens[key] === null)) return null;
      const value = rows.reduce((total, row) => total + row.tokens[key], 0);
      return Number.isSafeInteger(value) ? value : null;
    };
    const partial = rows.some(row => row.tokens.total === null);
    const latest = [...this.records.values()].sort((a, b) => b.timestamp.localeCompare(a.timestamp))[0] || null;
    return {
      activity:{last15Days,last15TotalTokens:last15Days.reduce((n,d)=>n+d.totalTokens,0),last15MaxTokens:Math.max(...last15Days.map(d=>d.totalTokens))},
      date, todayTokens: {
        prompt: sum("input"), cache: sum("cache"), output: sum("output"),
        total: sum("total")
      },
      todaySteps: rows.length, todayTurns: null, todayCost: null,
      quota: this.getQuotaStatus(), accountBalance: null, latest, partial, isDemoMode: false
    };
  }
  get todayTotalTokens() { return this.getSnapshot().todayTokens.total; }
}
module.exports = { UsageLedger, localDate, validCount };
