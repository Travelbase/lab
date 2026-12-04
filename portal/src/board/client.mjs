// The little browser code the board needs: screenshots (pick, paste or drop, shrunk before sending),
// "similar projects" while typing a title, areas that follow the division, and copy buttons.
export const BOARD_JS = String.raw`
(() => {
  const MAX = 4, LIMIT = 200000;
  async function shrink(file) {
    const bmp = await createImageBitmap(file);
    const k = Math.min(1, 1600 / Math.max(bmp.width, bmp.height));
    const c = document.createElement("canvas");
    c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
    const draw = () => { const g = c.getContext("2d"); g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height); g.drawImage(bmp, 0, 0, c.width, c.height); };
    draw();
    let q = 0.85, out = c.toDataURL("image/jpeg", q);
    while (out.length > LIMIT && q > 0.4) { q -= 0.1; out = c.toDataURL("image/jpeg", q); }
    while (out.length > LIMIT) { c.width = Math.round(c.width * 0.7); c.height = Math.round(c.height * 0.7); draw(); out = c.toDataURL("image/jpeg", 0.7); }
    return out;
  }
  for (const form of document.querySelectorAll("form[data-images]")) {
    const box = form.querySelector(".pending"), picker = form.querySelector("input[type=file]"), zone = form.querySelector("textarea") || form;
    const count = () => box.querySelectorAll("input[name=images]").length;
    async function take(files) {
      for (const f of files) {
        if (!/^image\/(jpeg|png|webp|gif)$/.test(f.type)) { alert("Only images can be added. Paste a link for other files."); continue; }
        if (count() >= MAX) { alert(MAX + " images at most."); break; }
        const url = await shrink(f);
        const span = document.createElement("span"); span.className = "shot";
        span.innerHTML = '<img alt="Screenshot"><button type="button" title="Remove">×</button><input type="hidden" name="images">';
        span.querySelector("img").src = url; span.querySelector("input").value = url;
        span.querySelector("button").onclick = () => span.remove();
        box.append(span);
      }
    }
    picker.addEventListener("change", () => { take([...picker.files]); picker.value = ""; });
    zone.addEventListener("paste", (e) => { const files = [...(e.clipboardData?.files || [])]; if (files.length) { e.preventDefault(); take(files); } });
    zone.addEventListener("dragover", (e) => { e.preventDefault(); zone.classList.add("drop"); });
    zone.addEventListener("dragleave", () => zone.classList.remove("drop"));
    zone.addEventListener("drop", (e) => { e.preventDefault(); zone.classList.remove("drop"); take([...(e.dataTransfer?.files || [])]); });
  }

  const title = document.querySelector("input[data-similar]"), out = document.getElementById("similar");
  if (title && out) {
    let t;
    title.addEventListener("input", () => {
      clearTimeout(t);
      t = setTimeout(async () => {
        const r = await fetch("/similar?q=" + encodeURIComponent(title.value) + "&except=" + encodeURIComponent(title.dataset.similar || ""));
        const list = r.ok ? await r.json() : [];
        out.innerHTML = "";
        if (!list.length) return;
        out.append("Already on the board: ");
        list.forEach((p, i) => { const a = document.createElement("a"); a.href = "/p/" + p.id; a.target = "_blank"; a.textContent = p.title + " (" + p.status + ")"; if (i) out.append(", "); out.append(a); });
      }, 300);
    });
  }

  const div = document.querySelector("select[name=division]"), area = document.querySelector("select[name=area]");
  if (div && area) {
    const follow = () => { for (const g of area.querySelectorAll("optgroup")) { const on = g.dataset.div === div.value; g.hidden = !on; g.disabled = !on; } if (area.selectedOptions[0]?.parentElement?.disabled) area.value = ""; };
    div.addEventListener("change", follow); follow();
  }

  for (const b of document.querySelectorAll("[data-copy]")) b.addEventListener("click", () => navigator.clipboard.writeText(b.dataset.copy).then(() => { b.textContent = "Copied"; }));
})();
`;
