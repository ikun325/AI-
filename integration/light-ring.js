/* ElectricLogo-inspired artwork for Nuvia's framework-free UI. */
(function () {
  "use strict";
  const NS = "http://www.w3.org/2000/svg";
  let nextId = 0;
  const point = (x, y) => `${x.toFixed(2)} ${y.toFixed(2)}`;

  function outline(index, time, charge, scale) {
    const corners = [5, 6, 5][index];
    const radius = [37, 47, 56][index] * scale;
    const phase = [.1, .65, 1.25][index] + Math.sin(time * .22 + index) * .055;
    const vertices = Array.from({ length: corners }, (_, corner) => {
      const angle = -Math.PI / 2 + phase + corner * Math.PI * 2 / corners;
      const sway = 1 + .027 * Math.sin(time * .95 + corner * 1.85 + index * 2.1);
      return { x: 80 + Math.cos(angle) * radius * sway, y: 80 + Math.sin(angle) * radius * sway };
    });
    const points = [];
    for (let side = 0; side < corners; side++) {
      const from = vertices[side], to = vertices[(side + 1) % corners];
      const dx = to.x - from.x, dy = to.y - from.y, length = Math.hypot(dx, dy) || 1;
      for (let step = 0; step < 4; step++) {
        const along = step / 4;
        const ripple = step === 0 ? 0 : Math.sin(time * 2.3 + side * 2.7 + step * 1.8 + index) * (.55 + charge * .9);
        points.push(point(from.x + dx * along - dy / length * ripple, from.y + dy * along + dx / length * ripple));
      }
    }
    return `M${points.join(" L")} Z`;
  }

  function mount(element, options = {}) {
    if (!element) return null;
    const id = `nuvia-electric-${++nextId}`;
    element.classList.add("electric-logo");
    element.innerHTML = `<svg class="electric-logo__art" viewBox="0 0 160 160" aria-hidden="true" focusable="false">
      <defs>
        <filter id="${id}-halo" x="-70%" y="-70%" width="240%" height="240%"><feGaussianBlur stdDeviation="5"/></filter>
        <filter id="${id}-soft" x="-35%" y="-35%" width="170%" height="170%"><feGaussianBlur stdDeviation="1.7"/></filter>
        <linearGradient id="${id}-core" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#f8fcff"/><stop offset=".38" stop-color="#dcecff"/><stop offset=".7" stop-color="#fff"/><stop offset="1" stop-color="#b8dcff"/></linearGradient>
      </defs>
      <g class="electric-logo__bloom"></g><g class="electric-logo__outlines"></g>
      <path class="electric-logo__arc"/><path class="electric-logo__arc"/>
    </svg>`;
    const svg = element.querySelector("svg");
    const bloom = svg.querySelector(".electric-logo__bloom");
    const outlines = svg.querySelector(".electric-logo__outlines");
    const strands = Array.from({ length: 3 }, (_, index) => {
      const halo = document.createElementNS(NS, "path");
      const soft = document.createElementNS(NS, "path");
      const core = document.createElementNS(NS, "path");
      halo.classList.add("electric-logo__halo");
      soft.classList.add("electric-logo__soft");
      core.classList.add("electric-logo__core");
      core.setAttribute("stroke", `url(#${id}-core)`);
      halo.setAttribute("filter", `url(#${id}-halo)`);
      soft.setAttribute("filter", `url(#${id}-soft)`);
      bloom.append(halo);
      outlines.append(soft, core);
      return { halo, soft, core, index };
    });
    const arcs = Array.from(svg.querySelectorAll(".electric-logo__arc"));
    const reducedMotion = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches || false;
    let state = options.state || "idle", visible = true, raf = 0, lastFrame = 0;
    let time = 0, hover = 0, charge = 0, sparkUntil = 0, sparkAngle = 0, nextSpark = 1.4;

    function draw() {
      const activity = state === "speaking" ? 1.55 : state === "listening" ? 1.35 : state === "thinking" ? 1.2 : 1;
      const breathe = 1 + Math.sin(time * (state === "idle" ? 1.55 : 2.5)) * (state === "idle" ? .065 : .09);
      strands.forEach(({ halo, soft, core, index }) => {
        const path = outline(index, time * activity, hover, breathe);
        halo.setAttribute("d", path);
        soft.setAttribute("d", path);
        core.setAttribute("d", path);
        core.style.opacity = String(Math.min(1, .78 + Math.sin(time * 3.2 + index * 2.4) * .13 + charge * .08));
        soft.style.opacity = String(Math.min(1, .58 + charge * .25));
      });
      if (performance.now() < sparkUntil && !reducedMotion) {
        const x = 80 + Math.cos(sparkAngle) * 53 * breathe;
        const y = 80 + Math.sin(sparkAngle) * 53 * breathe;
        const tx = -Math.sin(sparkAngle), ty = Math.cos(sparkAngle);
        const nx = Math.cos(sparkAngle), ny = Math.sin(sparkAngle);
        arcs[0].setAttribute("d", `M${point(x - tx * 8, y - ty * 8)} Q${point(x + nx * 8, y + ny * 8)} ${point(x + tx * 12, y + ty * 12)}`);
        arcs[1].setAttribute("d", `M${point(x - tx * 3, y - ty * 3)} L${point(x + nx * 7 + tx * 3, y + ny * 7 + ty * 3)}`);
        arcs.forEach(arc => { arc.style.opacity = String(Math.max(0, (sparkUntil - performance.now()) / 260)); });
      } else arcs.forEach(arc => { arc.style.opacity = "0"; });
    }
    function frame(now) {
      raf = 0;
      if (!visible) return;
      if (now - lastFrame >= 33) {
        time += Math.min(.08, (now - (lastFrame || now)) / 1000) * (reducedMotion ? 0 : 1);
        lastFrame = now;
        charge += (hover - charge) * .15;
        if (time >= nextSpark) {
          sparkUntil = now + 230;
          sparkAngle = Math.random() * Math.PI * 2;
          nextSpark = time + 1.7 + Math.random() * 1.1;
        }
        draw();
      }
      raf = requestAnimationFrame(frame);
    }
    function start() { if (!raf && visible && !reducedMotion) raf = requestAnimationFrame(frame); }
    function onEnter() { hover = 1; sparkUntil = performance.now() + 260; sparkAngle = Math.random() * Math.PI * 2; }
    function onLeave() { hover = 0; }
    function onPress() { sparkUntil = performance.now() + 440; sparkAngle = Math.random() * Math.PI * 2; charge = 1; }
    element.addEventListener("pointerenter", onEnter);
    element.addEventListener("pointerleave", onLeave);
    element.addEventListener("pointerdown", onPress);
    const observer = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      if (visible) start();
      else if (raf) { cancelAnimationFrame(raf); raf = 0; }
    });
    observer.observe(element);
    element.dataset.state = state;
    draw();
    start();
    return {
      setState(next) { if (["idle", "listening", "thinking", "speaking"].includes(next)) { state = next; element.dataset.state = next; } },
      destroy() {
        if (raf) cancelAnimationFrame(raf);
        observer.disconnect();
        element.removeEventListener("pointerenter", onEnter);
        element.removeEventListener("pointerleave", onLeave);
        element.removeEventListener("pointerdown", onPress);
        element.replaceChildren();
        element.classList.remove("electric-logo");
      },
    };
  }
  window.NuviaSignalOrb = { mount };
})();
