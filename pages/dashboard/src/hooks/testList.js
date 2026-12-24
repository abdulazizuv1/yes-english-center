import { auth } from '../firebase';
import { callTests } from '../../../mock/engine/api.js';

/* The names of the tests of one kind: [{ id, title, description }]. They come
   from the server, because the test documents, with their answers, are open to
   staff only. The last list is kept on this computer and shown at once while
   a fresh one loads. */
const copyKey = (type) => `yes-test-list:v1:${type}`;
const asked = new Map(); // type → Promise<list>, once per visit

export function keptList(type) {
    try {
        const list = JSON.parse(localStorage.getItem(copyKey(type)) || 'null');
        return Array.isArray(list) ? list : null;
    } catch { return null; }
}

export function fetchTestList(type) {
    if (!asked.has(type)) {
        const list = callTests(auth, { action: 'list', type }).then(({ tests }) => {
            try { localStorage.setItem(copyKey(type), JSON.stringify(tests)); } catch { /* optional */ }
            return tests;
        });
        asked.set(type, list);
        list.catch(() => asked.delete(type)); // the next page asks again
    }
    return asked.get(type);
}
