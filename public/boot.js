(function () {
  var going = false;
  function dressed() {
    var root = document.getElementById("root");
    return Boolean(root) && getComputedStyle(root).visibility === "visible";
  }
  function say(title, text) {
    var root = document.getElementById("root");
    if (!root || (root.dataset.up && dressed())) return;
    root.style.visibility = "visible";
    root.innerHTML = '<div style="min-height:100dvh;display:grid;place-items:center;padding:24px;text-align:center;font:15px/1.5 system-ui,sans-serif;color:#a8a8a8"><div><p style="margin:0 0 6px;font-size:20px;color:#f4f4f4"></p><p style="margin:0 0 20px"></p><button type="button" style="font:inherit;font-weight:500;border:0;border-radius:999px;padding:8px 18px;background:#dcdcdb;color:#0c0c0c">Refresh</button></div></div>';
    var p = root.querySelectorAll("p");
    p[0].textContent = title;
    p[1].textContent = text;
    root.querySelector("button").onclick = function () { location.reload(); };
  }
  function stale(url) {
    if (going) return;
    going = true;
    var last = 0;
    try { last = Number(sessionStorage.getItem("reloaded")) || 0; } catch (e) {}
    if (Date.now() - last < 15000) return say("Cutroom didn't load", "Check your connection, then refresh.");
    try { sessionStorage.setItem("reloaded", String(Date.now())); } catch (e) { return say("Cutroom was updated", "Refresh to get the new version."); }
    var again = function () { location.reload(); };
    if (url && window.fetch) fetch(url, { cache: "reload" }).then(again, again);
    else again();
  }
  addEventListener("error", function (e) {
    var t = e.target;
    var url = t && t !== window && (t.src || t.href);
    if (url && (t.tagName === "SCRIPT" || t.tagName === "LINK") && url.indexOf("/static/") > 0) stale(url);
  }, true);
  addEventListener("vite:preloadError", function (e) { e.preventDefault(); stale(); });
  addEventListener("load", function () {
    setTimeout(function () {
      if (dressed()) return;
      var link = document.querySelector('link[rel="stylesheet"]');
      stale(link && link.href);
    }, 300);
  });
  setTimeout(function () {
    var root = document.getElementById("root");
    if (root && !root.childElementCount) say("Still loading", "This is taking longer than it should. Refreshing may help.");
  }, 12000);
})();
