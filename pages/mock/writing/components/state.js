// Shared state for one sitting of the writing test.
//
// Everything a student produces (both answers, highlights, notes, the part
// they are on, the clock) lives in `session`, and the session is written to
// this computer's storage on every change. The rest is derived from the test
// document and rebuilt on each load.
export const writingState = {
  testId: "test-1",
  fullmock: null,      // the full mock's test id when this is its writing part
  user: null,          // { uid, email }
  title: "",
  tasks: [],           // [{ question, imageUrl }, { question }]
  session: null,       // see session.js
  unlimited: false,    // staff accounts sit the test without a clock
  isAdmin: false,      // admin accounts get "Clear all" (not in the full mock)
};
