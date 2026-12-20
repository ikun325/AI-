/* Personal health concerns are stored with the active member's local profile. */
(function () {
  "use strict";
  const dialog = document.querySelector("#health-dialog");
  const runtime = window.NuviaRuntime;
  const general = document.querySelector("#health-general");
  const population = document.querySelector("#health-population");
  const status = document.querySelector("#health-selection-status");
  const count = document.querySelector("#health-selection-count");
  let selected = new Set();

  function drawGroup(target, group) {
    target.innerHTML = runtime.healthOptions
      .filter((option) => option.group === group)
      .map((option) => {
        const active = selected.has(option.name);
        return `<button type="button" class="health-choice${active ? " is-selected" : ""}" data-health-choice="${escapeHTML(option.name)}" aria-pressed="${active}"><span>${escapeHTML(option.name)}</span><span class="health-choice-check" aria-hidden="true">${icon("check")}</span></button>`;
      })
      .join("");
  }

  function render() {
    drawGroup(general, "general");
    drawGroup(population, "population");
    count.textContent = `${selected.size}/3`;
  }

  function open() {
    selected = new Set(runtime.state.healthSelections[runtime.state.activeMember] || []);
    document.querySelector("#health-persona-label").textContent = `当前成员：${runtime.currentMember().name}`;
    status.textContent = "";
    render();
    if (!dialog.open) dialog.showModal();
    dialog.scrollTop = 0;
    dialog.querySelector(".health-dialog-scroll").scrollTop = 0;
  }

  document.addEventListener("click", (event) => {
    if (event.target.closest("#health-concerns")) {
      open();
      return;
    }
    if (!dialog.open) return;
    if (event.target.closest("#health-back")) {
      dialog.close();
      return;
    }
    const option = event.target.closest("[data-health-choice]");
    if (option) {
      const name = option.dataset.healthChoice;
      if (selected.has(name)) selected.delete(name);
      else if (selected.size < 3) selected.add(name);
      else {
        status.textContent = "最多选择 3 项健康关注";
        return;
      }
      status.textContent = "";
      render();
      return;
    }
    if (event.target.closest("#health-save")) {
      runtime.setHealthSelections(runtime.state.activeMember, [...selected]);
      dialog.close();
    }
  });
})();
