"use strict";
const go = () => location.replace(new URLSearchParams(location.search).get("to"));
document.getElementById("retry").onclick = go;
window.addEventListener("online", go);
setInterval(() => navigator.onLine && go(), 15000);
