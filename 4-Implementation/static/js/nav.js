/* Close the account menu when the user clicks elsewhere or presses Escape. */
(() => {
  const menu = document.querySelector("details.usermenu");
  if (!menu) return;
  document.addEventListener("click", (e) => { if (menu.open && !menu.contains(e.target)) menu.open = false; });
  document.addEventListener("keydown", (e) => { if (e.key === "Escape") menu.open = false; });
})();
