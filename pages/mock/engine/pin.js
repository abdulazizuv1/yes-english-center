// The PIN window of the test pages (#pinModal is in each page's HTML).
//
// The PIN is checked by the server: `check(pin)` resolves with its answer or
// throws with a code (see api.js). Resolves with that answer once the PIN is
// right, or null when the student goes back. `label` renames the button.
const WORDS = {
  pin: "Incorrect PIN. Please try again.",
  "pin-limit": "Too many wrong PINs. Wait 10 minutes and try again.",
  "signed-out": "You are signed out. Sign in again and open the test once more.",
  offline: "The PIN could not be checked. Check the internet connection and try again.",
};

export function askPin(check, { cancel = false, label = null } = {}) {
  return new Promise((resolve) => {
    const modal = document.getElementById("pinModal");
    const input = document.getElementById("pinInput");
    const error = document.getElementById("pinError");
    const button = document.getElementById("pinConfirm");
    let busy = false;
    document.body.classList.remove("loading");
    if (label) button.textContent = label;
    modal.hidden = false;
    error.hidden = true;
    input.value = "";
    input.focus();

    const close = (answer) => { modal.hidden = true; resolve(answer); };
    const attempt = async () => {
      const pin = input.value.trim();
      if (busy || !pin) return;
      busy = true;
      button.disabled = true;
      error.hidden = true;
      try {
        close(await check(pin));
      } catch (err) {
        error.textContent = WORDS[err?.code] || `The PIN could not be checked (${err?.code || "error"}). Try again in a minute.`;
        error.hidden = false;
        if (err?.code === "pin") input.value = "";
        input.focus();
      } finally {
        busy = false;
        button.disabled = false;
      }
    };
    button.onclick = attempt;
    input.onkeydown = (e) => { if (e.key === "Enter") attempt(); };
    if (cancel) modal.querySelector("[data-pin=cancel]").onclick = () => { if (!busy) close(null); };
  });
}
