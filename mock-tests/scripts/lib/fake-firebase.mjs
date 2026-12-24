// An in-memory stand-in for functions/firebase.js: just enough Firestore for
// the test function, so its checks run without the real database.
export const FieldValue = { serverTimestamp: () => Timestamp.fromMillis(Date.now()) };
export class Timestamp {
  constructor(ms) { this.ms = ms; }
  static fromMillis(ms) { return new Timestamp(ms); }
  toMillis() { return this.ms; }
  toDate() { return new Date(this.ms); }
}

const store = new Map(); // collection → Map(id → data)
const bucket = (name) => { if (!store.has(name)) store.set(name, new Map()); return store.get(name); };
const copy = (v) => (v instanceof Timestamp ? v : Array.isArray(v) ? v.map(copy)
  : v && typeof v === "object" ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, copy(x)])) : v);
const check = (v, path = "") => {
  if (v === undefined) throw new Error(`Firestore takes no undefined value (${path})`);
  if (v && typeof v === "object" && !(v instanceof Timestamp)) Object.entries(v).forEach(([k, x]) => check(x, `${path}.${k}`));
};

function docRef(name, id) {
  const snap = () => {
    const data = bucket(name).get(id);
    return { id, ref: self, exists: data !== undefined, data: () => copy(data), get: (field) => copy(data?.[field]) };
  };
  const self = {
    id,
    get: async () => snap(),
    set: async (data) => { check(data); bucket(name).set(id, copy(data)); },
    create: async (data) => {
      check(data);
      if (bucket(name).has(id)) throw Object.assign(new Error("already exists"), { code: 6 });
      bucket(name).set(id, copy(data));
    },
    delete: async () => { bucket(name).delete(id); },
  };
  return self;
}

function query(name, filters = [], fields = null) {
  return {
    where: (field, _op, value) => query(name, [...filters, [field, value]], fields),
    select: (...picked) => query(name, filters, picked),
    get: async () => {
      const docs = [...bucket(name)].filter(([, d]) => filters.every(([f, v]) => d[f] === v)).map(([id, d]) => {
        const shown = fields ? Object.fromEntries(Object.entries(d).filter(([k]) => fields.includes(k))) : d;
        return { id, exists: true, data: () => copy(shown), get: (f) => copy(shown[f]) };
      });
      return { docs, size: docs.length, empty: !docs.length, forEach: (fn) => docs.forEach(fn) };
    },
  };
}

export const db = {
  collection: (name) => ({ ...query(name), doc: (id) => docRef(name, id) }),
  getAll: (...refs) => Promise.all(refs.map((r) => r.get())),
  runTransaction: async (fn) => fn({
    get: (ref) => ref.get(), set: (ref, data) => ref.set(data), create: (ref, data) => ref.create(data), delete: (ref) => ref.delete(),
  }),
};
export const auth = {};
export const counter = () => { throw new Error("not in this test"); };
/** For the test itself: put documents in, look at what was written. */
export const fake = { put: (name, id, data) => bucket(name).set(id, copy(data)), read: (name, id) => copy(bucket(name).get(id)), all: (name) => bucket(name) };
