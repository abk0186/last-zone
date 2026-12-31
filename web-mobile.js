(function () {
  "use strict";
  var note = document.getElementById("iosFullscreenNote");
  var root = document.documentElement;

  function fullscreen() {
    var fs = document.fullscreenElement || document.webkitFullscreenElement;
    if (fs) {
      var exit = document.exitFullscreen || document.webkitExitFullscreen;
      if (exit) { try { var ex = exit.call(document); if (ex && ex.catch) ex.catch(function () {}); } catch (_) {} }
      return;
    }
    var req = root.requestFullscreen || root.webkitRequestFullscreen;
    if (!req) {
      note.textContent = "На iPhone: нажмите «Поделиться» в Safari и выберите «На экран Домой», чтобы играть без панели браузера. Можно играть и прямо в Safari, повернув телефон горизонтально.";
      note.classList.remove("hidden");
      return;
    }
    try {
      var result = req.call(root);
      Promise.resolve(result).then(function () {
        if (screen.orientation && screen.orientation.lock) {
          try { Promise.resolve(screen.orientation.lock("landscape")).catch(function () {}); } catch (_) {}
        }
      }).catch(function () {
        note.textContent = "Не удалось включить полный экран. Поверните телефон горизонтально и играйте в браузере.";
        note.classList.remove("hidden");
      });
    } catch (_) {
      note.textContent = "Поверните телефон горизонтально и играйте в браузере.";
      note.classList.remove("hidden");
    }
  }
  function update() {
    var fs = document.fullscreenElement || document.webkitFullscreenElement;
    document.getElementById("fullscreenBtn").textContent = fs ? "Выйти из полного экрана" : "Полный экран";
    window.dispatchEvent(new Event("resize"));
  }
  document.getElementById("fullscreenBtn").addEventListener("click", fullscreen);
  document.getElementById("rotateFullscreenBtn").addEventListener("click", fullscreen);
  document.addEventListener("fullscreenchange", update);
  document.addEventListener("webkitfullscreenchange", update);
  document.addEventListener("gesturestart", function (e) { e.preventDefault(); });
  document.addEventListener("contextmenu", function (e) { e.preventDefault(); });
})();

document.getElementById("rotatePortraitBtn").addEventListener("click", function () {
  document.body.classList.add("allow-portrait");
  window.dispatchEvent(new Event("resize"));
});
