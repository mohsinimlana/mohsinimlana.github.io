import { CADViewer } from "./cad-viewer.js";

const viewers = new Map();

function initCadViewers() {
  document.querySelectorAll("[data-cad-viewer]").forEach((el) => {
    if (viewers.has(el)) return;
    viewers.set(el, new CADViewer(el));
  });
}

function initStageTabs() {
  document.querySelectorAll("[data-stage]").forEach((stage) => {
    const tabs = stage.querySelectorAll("[data-stage-tab]");
    const panels = stage.querySelectorAll("[data-stage-panel]");
    tabs.forEach((tab) => {
      tab.addEventListener("click", () => {
        const target = tab.dataset.stageTab;
        tabs.forEach((t) => {
          const active = t === tab;
          t.classList.toggle("is-active", active);
          t.setAttribute("aria-selected", String(active));
        });
        panels.forEach((panel) => {
          const active = panel.dataset.stagePanel === target;
          panel.classList.toggle("is-active", active);
          if (active) {
            panel.querySelectorAll("[data-cad-viewer]").forEach((cv) => {
              const inst = viewers.get(cv);
              if (inst) requestAnimationFrame(() => inst.resize());
            });
          }
        });
      });
    });
  });
}

function initDisciplineFilters() {
  document.querySelectorAll("[data-filter-root]").forEach((root) => {
    const buttons = root.querySelectorAll("[data-filter]");
    const cards = root.querySelectorAll("[data-disciplines]");
    buttons.forEach((btn) => {
      btn.addEventListener("click", () => {
        const chosen = btn.dataset.filter;
        buttons.forEach((b) => {
          const active = b === btn;
          b.classList.toggle("is-active", active);
          b.setAttribute("aria-pressed", String(active));
        });
        cards.forEach((card) => {
          const list = (card.dataset.disciplines || "").split(",");
          const match = chosen === "all" || list.includes(chosen);
          card.classList.toggle("is-hidden", !match);
        });
      });
    });
  });
}

document.addEventListener("DOMContentLoaded", () => {
  initCadViewers();
  initStageTabs();
  initDisciplineFilters();
});
