import { api } from "../core/api.js";
import { h, button, pageHead } from "../core/dom.js";
import { getTheme, setTheme } from "../core/theme.js";

export async function settingsView() {
  const me = await api.me();
  const status = h("div", { class: "feedback", role: "status" });
  const say = (text, tone) => { status.className = `feedback ${tone}`; status.textContent = text; };
  const field = (label, control) => h("label", { class: "field" }, label, control);
  const theme = h("select", { onchange: () => setTheme(theme.value) }, h("option", { value: "dark" }, "Dark"), h("option", { value: "light" }, "Light"));
  theme.value = getTheme();
  const level = h("select", {}, ["beginner", "intermediate", "advanced"].map((v) => h("option", { value: v }, v)));
  level.value = me.level;
  const goal = h("input", { type: "number", min: 1, max: 240, value: me.dailyGoal });
  const username = h("input", { name: "username", autocomplete: "username" });
  const password = h("input", { name: "password", type: "password", autocomplete: "current-password" });

  const run = (action) => async () => {
    try {
      await action();
      window.dispatchEvent(new HashChangeEvent("hashchange"));
    } catch (error) { say(error.message, "bad"); }
  };

  const account = me.username
    ? [h("p", {}, `Signed in as ${me.username}.`), button("Sign out", run(api.logout))]
    : [h("p", { class: "muted" }, "Progress is saved for this browser. An account keeps it if you switch devices."),
      field("Username", username), field("Password (8+ characters)", password),
      h("div", { class: "row" },
        button("Create account", run(() => api.register({ username: username.value, password: password.value })), { class: "btn primary" }),
        button("Sign in", run(() => api.login({ username: username.value, password: password.value }))))];

  return h("div", {}, pageHead("Settings"), h("div", { class: "two" },
    h("section", { class: "card stack" }, h("h3", {}, "Preferences"), field("Theme", theme), field("Learning level", level), field("Daily goal (minutes)", goal),
      button("Save preferences", async () => {
        try { await api.updateMe({ level: level.value, dailyGoal: Number(goal.value) }); say("Saved.", "good"); }
        catch (error) { say(error.message, "bad"); }
      }, { class: "btn primary" })),
    h("section", { class: "card stack" }, h("h3", {}, "Account"), account)), status);
}
