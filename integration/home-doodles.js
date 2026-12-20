/* Individually animated hand-drawn marks above the home runner. */
(function () {
  "use strict";
  const hero = document.querySelector(".hero-illustration");
  if (!hero) return;
  const doodles = [
    [4, 10, 23, '<path d="M2 12c3-5 7-7 10-7s7 2 10 7c-3 5-7 7-10 7S5 17 2 12Z"/><circle cx="12" cy="12" r="3"/>'],
    [31, 10, 14, '<path d="M12 20 3.5 11.7C-1 6.8 6.3 2.1 12 8c5.7-5.9 13-1.2 8.5 3.7Z" fill="currentColor"/>'],
    [48, 4, 23, '<circle cx="12" cy="12" r="2.2"/><path d="M12 1v4m0 14v4M1 12h4m14 0h4M4 4l3 3m10 10 3 3M20 4l-3 3M7 17l-3 3"/>'],
    [70, 7, 18, '<path d="M5 4v6m7-6v6m7-6v6M4 13v7m8-7v7m8-7v7"/><circle cx="5" cy="3" r="1" fill="currentColor"/><circle cx="12" cy="3" r="1" fill="currentColor"/><circle cx="19" cy="3" r="1" fill="currentColor"/>'],
    [91, 10, 17, '<path d="M10 17V4l9-2v13M10 8l9-2"/><ellipse cx="7" cy="18" rx="3" ry="2"/><ellipse cx="16" cy="16" rx="3" ry="2"/>'],
    [112, 12, 21, '<path d="m4 20 4.4-1.3L21 6l-4-4L4.3 14.7 3 20Z"/><path d="m14 5 4 4M7 16l2 2"/>'],
    [137, 8, 17, '<path d="m2 12 6 6L22 3"/>'],
    [153, 10, 19, '<circle cx="12" cy="11" r="9"/><path d="M9 8a3 3 0 1 1 4.6 2.5c-1.4 1-1.6 1.6-1.6 3M12 18h.01"/>'],
    [5, 34, 20, '<rect x="3" y="5" width="18" height="16"/><path d="M3 10h18M8 2v5m8-5v5M7 14h2m4 0h2m-8 3h2"/>'],
    [40, 32, 22, '<path d="M8 3h10l5 8-5 10H8L2 11 8 3Z"/><path d="M2 11h21M8 3l4 8-4 10m10-18-6 8 6 10"/>'],
    [92, 34, 12, '<path d="M12 3v18M3 12h18"/>'],
    [111, 34, 19, '<circle cx="12" cy="12" r="3"/><path d="M12 1v3m0 16v3M1 12h3m16 0h3M4 4l2 2m12 12 2 2M20 4l-2 2M6 18l-2 2"/>'],
    [131, 34, 24, '<path d="m3 5 4-3 15 15-4 4L3 5Z"/><path d="m7 6 2-2m1 6 2-2m1 6 2-2m1 6 2-2"/>'],
    [155, 37, 15, '<path d="M12 1c.5 7 3 10 10 11-7 .5-9.5 3.5-10 11-.5-7.5-3-10.5-10-11 7-1 9.5-4 10-11Z" fill="currentColor" stroke="none"/>'],
  ];
  // Leave a clear pocket around the runner's head and shoulders.
  const layout = [
    [0, 4, 4, 18], [1, 30, 2, 12], [2, 50, 0, 18],
    [4, 91, 0, 16], [5, 116, 4, 17], [7, 146, 2, 19],
    [8, 7, 34, 17], [9, 37, 35, 19],
    [11, 108, 35, 16], [12, 136, 35, 19],
  ];
  layout.forEach(([source, x, y, size], index) => {
    const paths = doodles[source][3];
    const doodle = document.createElement("span");
    doodle.className = `hero-doodle hero-doodle--${index % 4}`;
    doodle.setAttribute("aria-hidden", "true");
    doodle.style.left = `${x}px`;
    doodle.style.top = `${y}px`;
    doodle.style.width = `${size}px`;
    doodle.style.height = `${size}px`;
    doodle.style.animationDuration = `${(2.4 + ((index * 7) % 9) * 0.31).toFixed(2)}s`;
    doodle.style.animationDelay = `${(-0.17 * index).toFixed(2)}s`;
    doodle.innerHTML = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">${paths}</svg>`;
    hero.append(doodle);
  });
})();
