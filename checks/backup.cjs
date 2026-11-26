"use strict";
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const assert = require("node:assert/strict");
const source = fs.readFileSync(path.join(__dirname,"..","backup.js"),"utf8");
function storage(initial = {}) {
  const map = new Map(Object.entries(initial));
  const calls = [];
  const fault = { at: 0, persistent: false, count: 0 };
  const touch = (method,key) => {
    if (method !== "get") {
      fault.count++;
      if (fault.count === fault.at || (fault.persistent && fault.at && fault.count >= fault.at)) throw Error("Injected storage failure");
    }
    calls.push([method,key]);
  };
  return { map,calls,fault,
    getItem(key) { touch("get",key); return map.get(key) ?? null; },
    setItem(key,value) { touch("set",key); map.set(key,value); },
    removeItem(key) { touch("remove",key); map.delete(key); }
  };
}
const seed = storage();
const context = { window:{}, localStorage:seed, Date };
vm.runInNewContext(source,context);
const lib = context.window.MyDayBackup;
const k = lib.keys;
const old = { entries:'{"categories":[],"entries":[],"custom":"старое"}', appearance:'{"version":2,"name":"Тестовый профиль А"}' };
const next = { entries:'{"categories":[],"entries":[],"custom":"новое"}', appearance:'{"version":2,"name":"Тестовый профиль Б"}' };
function fresh(extra = {}) { return storage({ [k.entries]:old.entries,[k.appearance]:old.appearance,unrelated:"unchanged",...extra }); }
const simpleEntries = value => value && Array.isArray(value.categories) && Array.isArray(value.entries);
const simpleSettings = value => value && value.version === 2;
const serialized = lib.stringify(old,simpleEntries,simpleSettings);
assert.throws(()=>lib.parse("Я".repeat(6*1024*1024),simpleEntries,simpleSettings),/UTF-8/);
assert.deepEqual(JSON.parse(JSON.stringify(lib.parse(serialized,simpleEntries,simpleSettings))),old);
for (const bad of ["{bad", JSON.stringify({format:"other",version:1}), serialized.replace('"version": 1','"version": 99'), serialized.replace('"categories": []','"categories": 1'), " ".repeat(10*1024*1024+1)]) {
  assert.throws(()=>lib.parse(bad,simpleEntries,simpleSettings));
}
const normal = fresh();
const service = lib.create(normal);
assert(service.replace(next).ok);
assert.equal(normal.getItem(k.entries),next.entries);
assert.equal(normal.getItem(k.appearance),next.appearance);
assert.equal(normal.getItem(k.pending),null);
assert.deepEqual(JSON.parse(JSON.stringify(service.previous())),old);
assert.equal(normal.getItem("unrelated"),"unchanged");
const reopened = lib.create(normal);
assert(reopened.recover());
assert(reopened.replace(reopened.previous()).ok);
assert.equal(normal.getItem(k.entries),old.entries);
assert.equal(normal.getItem(k.appearance),old.appearance);
assert.deepEqual(JSON.parse(JSON.stringify(reopened.previous())),next);

// Five mutation points: journal, recovery point, main, settings, journal removal.
for (let step=1; step<=5; step++) {
  const store = fresh({ [k.previous]:"previous raw checkpoint" });
  store.fault.at = step;
  const result = lib.create(store).replace(next);
  assert.equal(result.ok,false,"No false success at step "+step);
  assert.equal(store.getItem(k.entries),old.entries);
  assert.equal(store.getItem(k.appearance),old.appearance);
  assert.equal(store.getItem(k.previous),"previous raw checkpoint");
  assert.equal(store.getItem(k.pending),null);
  assert.equal(store.getItem("unrelated"),"unchanged");
}

// If rollback is also denied, exact originals stay in the journal across restart.
for (let step=2; step<=5; step++) {
  const store = fresh();
  store.fault.at = step;
  store.fault.persistent = true;
  const result = lib.create(store).replace(next);
  assert.equal(result.ok,false);
  assert.equal(result.recoveryPending,true);
  assert(store.getItem(k.pending));
  const journal = JSON.parse(store.getItem(k.pending));
  assert.deepEqual(journal.before,old);
  store.fault.at = 0;
  const restarted = lib.create(store);
  assert(restarted.recover());
  assert.equal(store.getItem(k.entries),old.entries);
  assert.equal(store.getItem(k.appearance),old.appearance);
  assert.equal(store.getItem(k.pending),null);
}

// Simulated interruption after either or both new keys were written.
for (const partial of [{}, {[k.entries]:next.entries}, {[k.entries]:next.entries,[k.appearance]:next.appearance}]) {
  const journal = JSON.stringify({version:1,before:old,previousBefore:null});
  const store = fresh({ ...partial,[k.pending]:journal });
  const page = { window:{},localStorage:store,Date };
  vm.runInNewContext(source,page);
  assert.equal(page.window.myDayBackup.recoveryError,"");
  assert.equal(store.getItem(k.entries),old.entries);
  assert.equal(store.getItem(k.appearance),old.appearance);
  assert.equal(store.getItem(k.pending),null);
}
const corrupt = fresh({[k.pending]:"{broken"});
const broken = lib.create(corrupt);
assert.equal(broken.recover(),false);
const prior = [...corrupt.map];
assert.equal(broken.replace(next).ok,false);
assert.deepEqual([...corrupt.map],prior);
const missing = storage();
const blank = lib.create(missing);
assert(blank.replace(next).ok);
assert.deepEqual(JSON.parse(JSON.stringify(blank.previous())),{entries:null,appearance:null});
assert(blank.replace(blank.previous()).ok);
assert.equal(missing.getItem(k.entries),null);
assert.equal(missing.getItem(k.appearance),null);
console.log("PASS: backup round-trip/version/schema/size, replacement/restore/restart, every write failure, failed rollback, crash journal recovery, corrupt journal, absent keys, unrelated storage preserved.");
