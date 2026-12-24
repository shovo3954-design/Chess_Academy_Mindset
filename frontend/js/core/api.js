/** All server communication. */
export function today() {
  const d = new Date();
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
}

async function request(path, method = "GET", body) {
  const response = await fetch(`/api${path}`, {
    method,
    headers: body ? { "Content-Type": "application/json" } : {},
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = response.status === 204 ? null : await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data?.error ?? `Request failed (${response.status})`);
  return data;
}

let catalogCache;
const lessonCache = new Map();

export const api = {
  catalog: () => (catalogCache ??= request("/catalog").catch((e) => { catalogCache = undefined; throw e; })),
  async lesson(id) {
    if (!lessonCache.has(id)) lessonCache.set(id, await request(`/lessons/${encodeURIComponent(id)}`));
    return lessonCache.get(id);
  },
  progress: () => request(`/progress?today=${today()}`),
  attempt: (itemId, correct) => request("/attempts", "POST", { itemId, correct, day: today() }),
  quizAttempt: (lessonId, question, choice) => request("/quiz-attempts", "POST", { lessonId, question, choice }),
  time: (seconds) => request("/time", "POST", { seconds, day: today() }),
  lessonState: (id) => request(`/lessons/${id}/state`),
  setLessonState: (id, state) => request(`/lessons/${id}/state`, "PUT", state),
  me: () => request("/me"),
  updateMe: (data) => request("/me", "PUT", data),
  register: (data) => request("/register", "POST", data),
  login: (data) => request("/login", "POST", data),
  logout: () => request("/logout", "POST", {}),
  explorer: (fen) => request(`/explorer?fen=${encodeURIComponent(fen)}`),
};
