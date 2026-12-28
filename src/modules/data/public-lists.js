/**
 * The landing's three public lists, by a plain request
 *
 * On a first visit the Firestore library makes several round trips, one after
 * the other, before it hands over anything: 6 seconds from Uzbekistan. The
 * same documents come in one request from Firestore's REST address. It is
 * sent by a line in the head of index.html, before anything else runs, so the
 * certificates are usually here before anyone has scrolled to them. If it
 * fails, data-loader.js asks the library instead.
 *
 * @module data/public-lists
 */
import { firebaseConfig } from '../../../config.js?v=20261228b';
import { getFromCache } from '../cache/indexeddb.js?v=20261228b';
import { wait } from '../utils/helpers.js?v=20261228b';

const ADDRESS = `https://firestore.googleapis.com/v1/projects/${firebaseConfig.projectId}/databases/(default)/documents`;
const LISTS = ['groups', 'results', 'feedbacks'];       // also their names in the cache

const asked = {};                                       // list -> a request sent ahead

/** Firestore writes every value with its type: { integerValue: "5" }. */
function plain(value) {
  const [[type, x]] = Object.entries(value);
  switch (type) {
    case 'integerValue': return Number(x);
    case 'timestampValue': return Date.parse(x);        // milliseconds, like the documents that keep a number
    case 'nullValue': return null;
    case 'arrayValue': return (x.values || []).map(plain);
    case 'mapValue': return fields(x.fields);
    default: return x;
  }
}
const fields = (map = {}) => Object.fromEntries(Object.entries(map).map(([key, value]) => [key, plain(value)]));

async function ask(name) {
  const list = [];
  let page = '';
  do {
    const answer = await fetch(`${ADDRESS}/${name}?pageSize=300${page && `&pageToken=${encodeURIComponent(page)}`}`);
    if (!answer.ok) throw new Error(`${name}: ${answer.status}`);
    const { documents = [], nextPageToken = '' } = await answer.json();
    documents.forEach((doc) => list.push({ id: doc.name.split('/').pop(), ...fields(doc.fields) }));
    page = nextPageToken;
  } while (page);
  return list.filter((doc) => doc.createdAt !== undefined);   // what an orderBy("createdAt") leaves out
}

/** Sends the requests ahead for the lists this browser has no fresh copy of.
    On a first visit the browser may take a second to set its database up: not worth waiting for. */
export function askAhead() {
  LISTS.forEach(async (name) => {
    if (await Promise.race([getFromCache(name), wait(80)])) return;
    asked[name] ??= ask(name);
    asked[name].catch(() => {});                        // whoever takes the list deals with the failure
  });
}

/** One list, unsorted: the request already under way, or a new one. */
export function publicList(name) {
  const list = asked[name] ?? ask(name);
  delete asked[name];
  return list;
}
