// The way out of a test, back to the dashboard. Shared by the listening,
// reading and writing pages (and so by the full mock, which runs them).
//
// Every test page has a "Dashboard" link in its header, and on its
// instructions, PIN and error screens. Leaving loses nothing: the sitting
// is saved on this computer as it goes and reopens where it was. But in
// the timed test the clock does not stop while the student is away (in
// listening, neither does the recording), so mid-test the link asks first,
// in words that say exactly that, instead of the browser's own "Leave
// site?". Analyse mode, the instructions and a finished test just go.

let leaving = false;

/** True once the student has chosen to leave: the page's own warning stays quiet. */
export const isLeaving = () => leaving;

/**
 * @param {object} o
 * @param {string} o.href                 the dashboard page for this test
 * @param {() => boolean} [o.isLive]      a timed sitting is running
 * @param {() => string} [o.warning]      what keeps running while away
 */
export function initLeave({ href, isLive = () => false, warning = () => "" }) {
  const links = [...document.querySelectorAll("#backLink, [data-back]")];
  const modal = document.getElementById("leaveModal");
  links.forEach((a) => { a.href = href; });

  const close = () => {
    modal.hidden = true;
    document.getElementById("backLink")?.focus();
  };

  links.forEach((a) => {
    a.addEventListener("click", (e) => {
      // a new tab or window leaves this one running: nothing to ask
      if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      if (!modal || !isLive()) {
        leaving = true;
        return;
      }
      e.preventDefault();
      modal.querySelector('[data-leave="text"]').textContent = warning();
      modal.hidden = false;
      modal.querySelector('[data-leave="stay"]').focus();
    });
  });

  if (!modal) return;
  modal.querySelector('[data-leave="stay"]').addEventListener("click", close);
  modal.querySelector('[data-leave="go"]').addEventListener("click", () => {
    leaving = true;
    window.location.assign(href);
  });
  modal.addEventListener("keydown", (e) => {
    if (e.key === "Escape") close();
  });
}
