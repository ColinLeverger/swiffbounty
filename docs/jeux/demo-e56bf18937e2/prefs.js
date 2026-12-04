// Generic: a small persistent choice (mode, unlocked level...) in localStorage.
// Private mode or a full storage never throws: the default is used instead.
export function pref(key, def, allowed = null) {
  return {
    get() {
      let v = null;
      try { v = localStorage.getItem(key); } catch (_) { /* private mode */ }
      return v === null || (allowed && !allowed.includes(v)) ? def : v;
    },
    set(v) { try { localStorage.setItem(key, String(v)); } catch (_) { /* private mode */ } },
  };
}
