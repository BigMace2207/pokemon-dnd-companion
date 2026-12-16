// fluxdev.org/quire: asks the server which builds exist (/api/quire) and turns the button on for the Windows zip.
(function () {
  function mb(n) { return (n / 1048576).toFixed(1) + " MB"; }
  fetch("/api/quire").then(function (r) { return r.ok ? r.json() : { files: [] }; }).catch(function () { return { files: [] }; }).then(function (res) {
    var by = {};
    (res.files || []).forEach(function (f) { by[f.kind] = f; });
    var btn = document.getElementById("main"), meta = document.getElementById("meta");
    var w = by.windows;
    if (w) {
      btn.href = "/quire/files/" + encodeURIComponent(w.name);
      btn.removeAttribute("aria-disabled");
      meta.textContent = "Free · Windows 10 or 11, 64-bit · " + mb(w.size) + " · Updated " + new Date(w.updated * 1000).toLocaleDateString(undefined, { day: "numeric", month: "long", year: "numeric" });
    } else {
      btn.textContent = "Coming soon";
      meta.textContent = "The download isn’t uploaded yet.";
    }
    if (by.love) {
      document.getElementById("love").href = "/quire/files/" + encodeURIComponent(by.love.name);
      document.getElementById("alt").hidden = false;
    }
  });
})();
