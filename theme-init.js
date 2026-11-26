"use strict";

// Resolve the saved preference before styles paint. Never write during startup.
(() => {
  let mode = "system";
  try {
    const saved = JSON.parse(localStorage.getItem("my-day.appearance.v2"));
    if (saved?.version === 2 && ["light", "dark", "system"].includes(saved.theme)) mode = saved.theme;
  } catch { /* Main script reports unreadable settings without overwriting them. */ }
  const dark = mode === "dark" || (mode === "system" && window.matchMedia("(prefers-color-scheme: dark)").matches);
  document.documentElement.setAttribute("data-theme", dark ? "dark" : "light");
})();
