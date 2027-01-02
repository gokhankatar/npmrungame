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

/** id → { d: kutu, look: son çizilen hali } */
const boxes = new Map();

/** Çeviri, İngilizcesinin tam üstüne. Yalnız değişen kutuya dokunulur, diğerleri yerinde kalır. */
function drawItems(items) {
  const now = new Set(items.map((i) => i.id));
  for (const [id, b] of boxes) {
    if (now.has(id)) continue;
    boxes.delete(id);
    b.d.classList.remove("on");
    setTimeout(() => b.d.remove(), 120);
  }
  for (const i of items) {
    const look = JSON.stringify(i);
    let b = boxes.get(i.id);
    if (b?.look === look) continue;
    if (!b) {
      b = { d: document.createElement("div") };
      boxes.set(i.id, b);
      layer.append(b.d);
      requestAnimationFrame(() => b.d.classList.add("on"));
    }
    b.look = look;
    const pad = i.lineH * 0.18;
    b.d.classList.add("item");
    b.d.classList.toggle("many", i.rows > 1);
    b.d.classList.toggle("left", !!i.left);
    b.d.textContent = i.tr;
    Object.assign(b.d.style, { paddingLeft: i.left ? `${pad}px` : "", left: `${i.x - pad}px`, top: `${i.y - pad}px`, width: `${i.w + pad * 2}px`, height: `${i.h + pad * 2}px`, background: i.bg, color: i.fg });
    b.d.style.setProperty("--bg", i.bg);
    fit(b.d, i.lineH);
  }
}

/** Sığmazsa punto küçülür */
function fit(d, lineH) {
  const min = 10;
  let size = Math.max(min, lineH * 0.95);
  d.style.fontSize = `${size}px`;
  while (size > min && (d.scrollWidth > d.clientWidth + 1 || d.scrollHeight > d.clientHeight + 1)) d.style.fontSize = `${(size *= 0.94)}px`;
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
