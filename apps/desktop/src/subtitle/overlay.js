const el = document.getElementById("box");

function place(b) {
  const w = innerWidth;
  // Punto, oyunun kendi satır yüksekliğine yakın; ekrana göre sınırlı
  const size = Math.max(16, Math.min(innerHeight * 0.045, innerHeight * 0.036 + 2));
  el.style.fontSize = `${size}px`;
  el.style.minWidth = `${b.w + size * 1.2}px`;
  el.style.minHeight = `${b.h + size * 0.8}px`;
  el.style.maxWidth = `${Math.max(w * 0.7, b.w + size * 1.2)}px`;
  el.style.left = `${b.x + b.w / 2}px`;
  el.style.top = `${b.y + b.h / 2}px`;
}

const layer = document.getElementById("items");

/** Çeviri, İngilizcesinin tam üstüne; sığmazsa punto küçülür */
function drawItems(items) {
  layer.replaceChildren(
    ...items.map((i) => {
      const d = document.createElement("div");
      const pad = i.lineH * 0.18;
      d.className = `item${i.rows > 1 ? " many" : ""}${i.left ? " left" : ""}`;
      if (i.left) d.style.paddingLeft = `${pad}px`;
      d.textContent = i.tr;
      Object.assign(d.style, { left: `${i.x - pad}px`, top: `${i.y - pad}px`, width: `${i.w + pad * 2}px`, height: `${i.h + pad * 2}px`, background: i.bg, color: i.fg });
      return d;
    }),
  );
  [...layer.children].forEach((d, n) => {
    const min = 10;
    let size = Math.max(min, items[n].lineH * 0.95);
    d.style.fontSize = `${size}px`;
    while (size > min && (d.scrollWidth > d.clientWidth + 1 || d.scrollHeight > d.clientHeight + 1)) d.style.fontSize = `${(size *= 0.94)}px`;
  });
}

const hello = document.getElementById("hello");
window.subtitle.on((m) => {
  if (m.t === "hello") {
    hello.textContent = m.text;
    hello.classList.add("on");
    return void setTimeout(() => hello.classList.remove("on"), 6000);
  }
  if (m.t === "items") return drawItems(m.items);
  if (m.t === "show") {
    el.textContent = m.tr;
    place(m.box);
    el.classList.add("on");
  } else el.classList.remove("on"); // çeviri beklenirken İngilizcesi görünür kalır
});
