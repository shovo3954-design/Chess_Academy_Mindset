/** Counts training time only while the tab is visible and the learner is active. */
import { api } from "./api.js";

const STEP = 15;

export function trackTime() {
  let lastInput = Date.now();
  for (const type of ["pointerdown", "keydown", "scroll"]) addEventListener(type, () => { lastInput = Date.now(); }, { passive: true });
  setInterval(() => {
    const training = /^#\/(lesson|tactics|practice|analysis)/.test(location.hash);
    if (training && document.visibilityState === "visible" && Date.now() - lastInput < 90000) api.time(STEP).catch(() => {});
  }, STEP * 1000);
}
