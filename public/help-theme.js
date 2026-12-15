// Applies the app's theme to the help page before the first paint (HELP-1). The app's own copy
// of the choice, as public/theme.js reads it; "system" and no choice follow the device.
try {
  let t = localStorage.getItem("triya:theme");
  if (t !== "dark" && t !== "light") {
    t = matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
  }
  document.documentElement.dataset.theme = t;
} catch (_) {}
