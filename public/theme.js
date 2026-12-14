// Applies the remembered theme before the first paint (UI-20). See index.html.
try {
  const t = localStorage.getItem("triya:theme");
  if (t === "dark" || t === "light") document.documentElement.dataset.theme = t;
} catch (_) {}
