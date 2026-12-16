// fluxdev.org front door: "Browse projects" swaps the hero for the project list. #projects in the address keeps the list open on Back.
(function () {
  var hero = document.getElementById("hero"), list = document.getElementById("projects"), btn = document.getElementById("browse");
  function show(open, push) {
    hero.hidden = open; list.hidden = !open;
    btn.setAttribute("aria-expanded", String(open));
    if (push) history.pushState(null, "", open ? "#projects" : location.pathname);
    (open ? list.querySelector("a") : btn).focus({ preventScroll: true });
    window.scrollTo(0, 0);
  }
  btn.addEventListener("click", function () { show(true, true); });
  document.getElementById("back").addEventListener("click", function () { show(false, true); });
  window.addEventListener("popstate", function () { show(location.hash === "#projects", false); });
  if (location.hash === "#projects") { hero.hidden = true; list.hidden = false; }
})();
