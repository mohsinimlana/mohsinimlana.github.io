#!/usr/bin/env node
/**
 * Zero-dependency Static Site Generator for GitHub Pages.
 *
 * Reads:
 *   - config/site.json
 *   - config/projects.json
 *
 * Outputs to dist/:
 *   - index.html                      (Public General Portfolio — only public: true projects)
 *   - projects/<slug>/index.html      (Public project deep-dive pages)
 *   - r/<slug>/index.html             (Unlisted, noindex technical showcase + general portfolio below)
 *   - r/s/<slug>/index.html           (Unlisted, noindex standalone project-only showcase)
 *   - robots.txt                      (Wildcard Disallow: /r/ — never enumerates slugs)
 *   - sitemap.xml                     (Public routes only)
 *   - 404.html                        (Clean fallback page)
 *   - .nojekyll                       (Ensures GitHub Pages serves raw static output)
 *   - assets/...                      (Copied CSS, JS, GLB/STL CAD models, and demo GIFs)
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");
const DIST = path.join(ROOT, "dist");

function escapeHtml(str) {
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function ensureDir(dir) {
  fs.mkdirSync(dir, { recursive: true });
}

function copyDir(src, dest) {
  if (!fs.existsSync(src)) return;
  ensureDir(dest);
  for (const entry of fs.readdirSync(src, { withFileTypes: true })) {
    const srcPath = path.join(src, entry.name);
    const destPath = path.join(dest, entry.name);
    if (entry.isDirectory()) {
      copyDir(srcPath, destPath);
    } else {
      fs.copyFileSync(srcPath, destPath);
    }
  }
}

/* ---------------- Reusable Inline SVG Icons (Restrained) ---------------- */
const ICON_GITHUB = `<svg class="btn-icon" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true"><path d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27s1.36.09 2 .27c1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.01 8.01 0 0 0 16 8c0-4.42-3.58-8-8-8z"/></svg>`;
const ICON_LINKEDIN = `<svg class="btn-icon" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true"><path d="M1.146 1.146A1.5 1.5 0 0 1 2.207.707h11.586a1.5 1.5 0 0 1 1.5 1.5v11.586a1.5 1.5 0 0 1-1.5 1.5H2.207a1.5 1.5 0 0 1-1.5-1.5V2.207a1.5 1.5 0 0 1 .439-1.061zM5.25 6.25H3.1v6.65h2.15V6.25zm-1.075-3.4a1.25 1.25 0 1 0 0 2.5 1.25 1.25 0 0 0 0-2.5zM13 12.9V9.15c0-2.01-1.07-2.95-2.5-2.95-1.15 0-1.67.63-1.96 1.08V6.25H6.4c.03.59 0 6.65 0 6.65h2.14V9.19c0-.2.01-.4.07-.54.16-.4.52-.81 1.13-.81.8 0 1.12.61 1.12 1.5V12.9H13z"/></svg>`;
const ICON_MAIL = `<svg class="btn-icon" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true"><rect x="1.75" y="3.25" width="12.5" height="9.5" rx="1.5"/><path d="M2.25 4.25 8 8.75l5.75-4.5" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
const ICON_ARROW = `<svg class="btn-icon" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><path d="M3.5 8h9m0 0-3.5-3.5M12.5 8 9 11.5" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
const ICON_DOWNLOAD = `<svg class="btn-icon" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><path d="M8 2.5v7.5m0 0-3-3m3 3 3-3M3 13h10" stroke-linecap="round" stroke-linejoin="round"/></svg>`;

/* ---------------- Shared Layout Components ---------------- */
function renderHead({ title, description, rootPrefix, noindex = false }) {
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>${escapeHtml(title)}</title>
  <meta name="description" content="${escapeHtml(description)}">
  <link rel="icon" type="image/svg+xml" href="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 32 32'%3E%3Crect width='32' height='32' rx='6' fill='%2316191E'/%3E%3Cpath d='M16 6l9 5v10l-9 5-9-5V11l9-5z' fill='none' stroke='%23C84B24' stroke-width='2.4' stroke-linejoin='round'/%3E%3Cpath d='M16 16l9-5M16 16v10M16 16L7 11' stroke='%23ECEFF4' stroke-width='1.8' stroke-linecap='round'/%3E%3C/svg%3E">
  ${noindex ? '<meta name="robots" content="noindex, nofollow">' : ""}
  <link rel="preconnect" href="https://fonts.googleapis.com">
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
  <link href="https://fonts.googleapis.com/css2?family=IBM+Plex+Mono:wght@400;500;600&family=IBM+Plex+Sans:wght@400;500;600;700&family=Space+Grotesk:wght@600;700&display=swap" rel="stylesheet">
  <link rel="stylesheet" href="${rootPrefix}assets/styles/main.css">
</head>`;
}

function renderHeader(site, rootPrefix, mode = "default") {
  const isStandalone = mode === "standalone";
  const projectsHref = mode === "spotlight" ? "#general-portfolio" : `${rootPrefix}#general-portfolio`;
  const capabilitiesHref = `${rootPrefix}#capabilities`;
  const brandInner = `<span class="brand-name">${escapeHtml(site.name)}</span>
      <span class="brand-meta">${escapeHtml(site.role)}</span>`;
  const brandHtml = isStandalone
    ? `<div class="brand" id="nav-brand">${brandInner}</div>`
    : `<a class="brand" id="nav-brand" href="${rootPrefix}">${brandInner}</a>`;

  return `<header class="site-header">
  <div class="container header-inner">
    ${brandHtml}
    <nav class="site-nav" aria-label="Primary navigation">
      ${isStandalone ? "" : `<a class="nav-link" id="nav-projects" href="${projectsHref}">Systems</a>
      <a class="nav-link" id="nav-capabilities" href="${capabilitiesHref}">Capabilities</a>`}
      ${site.githubProfile ? `<a class="nav-link" id="nav-github" href="${escapeHtml(site.githubProfile)}" target="_blank" rel="noopener noreferrer">GitHub</a>` : ""}
      ${site.linkedin ? `<a class="nav-link" id="nav-linkedin" href="${escapeHtml(site.linkedin)}" target="_blank" rel="noopener noreferrer">LinkedIn</a>` : ""}
      ${site.email ? `<a class="nav-link" id="nav-email" href="mailto:${escapeHtml(site.email)}">Email</a>` : ""}
    </nav>
  </div>
</header>`;
}

function renderFooter(site, rootPrefix, { showPortfolioLink = true } = {}) {
  const year = new Date().getFullYear();
  return `<footer class="site-footer">
  <div class="container footer-inner">
    <div class="footer-left">
      <span class="footer-title">${escapeHtml(site.name)}</span>
      <span class="footer-sub">${escapeHtml(site.role)}</span>
    </div>
    <div class="footer-links">
      ${showPortfolioLink ? `<a href="${rootPrefix}">General Portfolio</a>` : ""}
      ${site.githubProfile ? `<a href="${escapeHtml(site.githubProfile)}" target="_blank" rel="noopener noreferrer">GitHub</a>` : ""}
      ${site.linkedin ? `<a href="${escapeHtml(site.linkedin)}" target="_blank" rel="noopener noreferrer">LinkedIn</a>` : ""}
      ${site.email ? `<a href="mailto:${escapeHtml(site.email)}">${escapeHtml(site.email)}</a>` : ""}
      <span>&copy; ${year}</span>
    </div>
  </div>
</footer>
<script type="module" src="${rootPrefix}assets/js/portfolio.js"></script>
</body>
</html>`;
}

function renderCadViewer({ modelUrl, format, label, viewerId, hero = false, autoRotate = true }) {
  return `<div class="cad-viewer${hero ? " cad-viewer-hero" : ""}" id="${escapeHtml(viewerId)}" data-cad-viewer data-model-url="${escapeHtml(modelUrl)}" data-auto-rotate="${autoRotate}">
  <canvas class="cad-canvas" aria-label="Interactive 3D CAD viewer for ${escapeHtml(label)}"></canvas>
  <div class="cad-hud-top">
    <div class="cad-badge-group">
      <span class="cad-format-tag">${escapeHtml(format || "3D")}</span>
      <span>${escapeHtml(label)}</span>
    </div>
    <div class="cad-badge-group">
      <span class="cad-stats">Loading mesh...</span>
    </div>
  </div>
  <div class="cad-toolbar">
    <div class="cad-control-cluster" role="group" aria-label="Shading mode">
      <button type="button" class="cad-btn is-active" id="${escapeHtml(viewerId)}-solid" data-cad-mode="solid">Solid</button>
      <button type="button" class="cad-btn" id="${escapeHtml(viewerId)}-wire" data-cad-mode="wire">Wireframe</button>
      <button type="button" class="cad-btn" id="${escapeHtml(viewerId)}-xray" data-cad-mode="xray">X-Ray</button>
    </div>
    <div class="cad-control-cluster" role="group" aria-label="Camera orientation">
      <button type="button" class="cad-btn" id="${escapeHtml(viewerId)}-iso" data-cad-view="iso">Iso</button>
      <button type="button" class="cad-btn" id="${escapeHtml(viewerId)}-front" data-cad-view="front">Front</button>
      <button type="button" class="cad-btn" id="${escapeHtml(viewerId)}-side" data-cad-view="side">Side</button>
      <button type="button" class="cad-btn" id="${escapeHtml(viewerId)}-top" data-cad-view="top">Top</button>
      <button type="button" class="cad-btn" id="${escapeHtml(viewerId)}-spin" data-cad-spin>Spin</button>
      <button type="button" class="cad-btn" id="${escapeHtml(viewerId)}-reset" data-cad-reset>Reset</button>
    </div>
  </div>
  <div class="cad-status-overlay">Initializing WebGL CAD Viewport...</div>
</div>`;
}

function renderProjectCard(project, rootPrefix, index) {
  const isFeatured = Boolean(project.featured && index === 0);
  const demo = project.demos && project.demos[0];
  const projectHref = `${rootPrefix}projects/${project.slug}/`;
  const mediaSrc = demo ? `${rootPrefix}${demo.file}` : "";
  const cadLabel = project.cadModel ? `3D ${project.cadModel.format}` : null;

  return `<article class="project-card${isFeatured ? " is-featured" : ""}" id="card-${escapeHtml(project.slug)}" data-disciplines="${escapeHtml((project.disciplines || []).join(","))}">
  <a class="card-media" href="${projectHref}" aria-label="Inspect ${escapeHtml(project.title)}">
    ${mediaSrc ? `<img src="${mediaSrc}" alt="${escapeHtml(demo.title || project.title)}" loading="${index === 0 ? "eager" : "lazy"}">` : ""}
    <span class="card-media-tag">${cadLabel ? `${escapeHtml(cadLabel)} + Live Demo` : "Simulation Demo"}</span>
  </a>
  <div class="card-body">
    <div class="card-meta-row">
      <span>${escapeHtml(project.categoryLabel || "Autonomous System")}</span>
      ${cadLabel ? `<span class="card-cad-flag">Interactive ${escapeHtml(cadLabel)}</span>` : ""}
    </div>
    <h3 class="card-title"><a href="${projectHref}">${escapeHtml(project.title)}</a></h3>
    <p class="card-summary">${escapeHtml(project.subtitle)}</p>
    ${project.metrics && project.metrics.length ? `<div class="card-metrics">
      ${project.metrics.slice(0, 4).map((m) => `<div class="metric-item"><span class="metric-val">${escapeHtml(m.value)}</span><span class="metric-lbl">${escapeHtml(m.label)}</span></div>`).join("")}
    </div>` : ""}
    <div class="tag-list">
      ${(project.stack || []).map((t) => `<span class="tag">${escapeHtml(t)}</span>`).join("")}
    </div>
    <div class="card-actions">
      <a class="btn btn-primary btn-sm" id="inspect-${escapeHtml(project.slug)}" href="${projectHref}">Inspect System ${ICON_ARROW}</a>
      ${project.repoUrl ? `<a class="btn btn-secondary btn-sm" id="repo-${escapeHtml(project.slug)}" href="${escapeHtml(project.repoUrl)}" target="_blank" rel="noopener noreferrer">${ICON_GITHUB} Repository</a>` : ""}
    </div>
  </div>
</article>`;
}

function renderGeneralPortfolioSection(
  site,
  publicProjects,
  rootPrefix,
  {
    headingTitle = "General Portfolio Systems",
    headingLead = "Selected open-source systems spanning mechanical CAD, Python/C++ control, ROS2 navigation, computer vision, and agentic AI.",
    showEyebrow = true,
  } = {}
) {
  const filters = [
    { id: "all", label: "All Systems" },
    ...site.disciplines.map((d) => ({ id: d.id, label: d.name })),
  ];

  return `<section class="portfolio-section" id="general-portfolio" data-filter-root>
  <div class="container">
    <div class="section-header">
      <div>
        ${showEyebrow ? '<p class="eyebrow">General Portfolio</p>' : ""}
        <h2 class="section-title">${escapeHtml(headingTitle)}</h2>
        <p class="section-lead">${escapeHtml(headingLead)}</p>
      </div>
      <div class="filter-bar" role="group" aria-label="Filter projects by discipline">
        ${filters.map((f, i) => `<button type="button" class="filter-btn${i === 0 ? " is-active" : ""}" id="filter-${escapeHtml(f.id)}" data-filter="${escapeHtml(f.id)}" aria-pressed="${i === 0 ? "true" : "false"}">${escapeHtml(f.label)}</button>`).join("")}
      </div>
    </div>
    <div class="projects-grid">
      ${publicProjects.map((p, idx) => renderProjectCard(p, rootPrefix, idx)).join("\n")}
    </div>
  </div>
</section>`;
}

function renderProjectDeepDive(project, rootPrefix, { eyebrow, showBreadcrumb = true }) {
  const hasCad = Boolean(project.cadModel && project.cadModel.file);
  const demos = project.demos || [];
  const hasDemos = demos.length > 0;
  const stageId = `stage-${project.slug}`;

  const tabsHtml = [];
  const panelsHtml = [];

  if (hasCad) {
    tabsHtml.push(`<button type="button" class="stage-tab is-active" id="tab-cad-${escapeHtml(project.slug)}" data-stage-tab="cad" aria-selected="true">3D CAD Assembly (${escapeHtml(project.cadModel.format)})</button>`);
    panelsHtml.push(`<div class="stage-panel is-active" data-stage-panel="cad">
      ${renderCadViewer({
        modelUrl: `${rootPrefix}${project.cadModel.file}`,
        format: project.cadModel.format,
        label: project.cadModel.label || project.title,
        viewerId: `cad-${project.slug}`,
        autoRotate: true,
      })}
      <div class="stage-caption">
        <p>${escapeHtml(project.cadModel.caption || "Drag to orbit, scroll to zoom, Shift+drag to pan, or switch shading modes above.")}</p>
        <a class="btn btn-secondary btn-sm" id="download-cad-${escapeHtml(project.slug)}" href="${rootPrefix}${escapeHtml(project.cadModel.file)}" download>${ICON_DOWNLOAD} Download ${escapeHtml(project.cadModel.format)}</a>
      </div>
    </div>`);
  }

  demos.forEach((demo, idx) => {
    const key = `demo-${idx}`;
    const isDefault = !hasCad && idx === 0;
    tabsHtml.push(`<button type="button" class="stage-tab${isDefault ? " is-active" : ""}" id="tab-${key}-${escapeHtml(project.slug)}" data-stage-tab="${key}" aria-selected="${isDefault ? "true" : "false"}">${demos.length === 1 ? "Simulation Demo (GIF)" : `Demo ${idx + 1}: ${escapeHtml(demo.title)}`}</button>`);
    panelsHtml.push(`<div class="stage-panel${isDefault ? " is-active" : ""}" data-stage-panel="${key}">
      <div class="demo-frame">
        <img src="${rootPrefix}${escapeHtml(demo.file)}" alt="${escapeHtml(demo.title || project.title)}">
      </div>
      <div class="stage-caption">
        <p><strong>${escapeHtml(demo.title)}</strong> — ${escapeHtml(demo.caption)}</p>
      </div>
    </div>`);
  });

  return `<section class="spotlight-band" id="system-${escapeHtml(project.slug)}">
  <div class="container">
    ${showBreadcrumb ? `<nav class="breadcrumb" aria-label="Breadcrumb">
      <a href="${rootPrefix}">General Portfolio</a>
      <span>/</span>
      <span>${escapeHtml(project.slug)}</span>
    </nav>` : ""}

    <div class="project-hero-head">
      <div class="project-hero-copy">
        <p class="eyebrow">${escapeHtml(eyebrow)}</p>
        <h1 class="project-page-title">${escapeHtml(project.title)}</h1>
        <p class="project-page-subtitle">${escapeHtml(project.subtitle)}</p>
      </div>
      <div class="project-hero-cta">
        ${project.repoUrl ? `<a class="btn btn-primary" id="hero-repo-${escapeHtml(project.slug)}" href="${escapeHtml(project.repoUrl)}" target="_blank" rel="noopener noreferrer">${ICON_GITHUB} View GitHub Repo</a>` : ""}
        ${hasCad ? `<a class="btn btn-secondary" id="hero-cad-${escapeHtml(project.slug)}" href="${rootPrefix}${escapeHtml(project.cadModel.file)}" download>${ICON_DOWNLOAD} ${escapeHtml(project.cadModel.format)} Model</a>` : ""}
      </div>
    </div>

    ${(hasCad || hasDemos) ? `<div class="showcase-stage" id="${escapeHtml(stageId)}" data-stage>
      <div class="stage-tabs">
        <div class="stage-tab-group" role="tablist" aria-label="Project media switcher">
          ${tabsHtml.join("\n")}
        </div>
        <span class="stage-hint">${hasCad ? "Drag to orbit · Scroll to zoom · Shift+Drag to pan" : "Animated simulation capture"}</span>
      </div>
      ${panelsHtml.join("\n")}
    </div>` : ""}

    ${project.metrics && project.metrics.length ? `<div class="metrics-band">
      ${project.metrics.map((m) => `<div class="metric-panel"><span class="metric-panel-val">${escapeHtml(m.value)}</span><span class="metric-panel-lbl">${escapeHtml(m.label)}</span></div>`).join("")}
    </div>` : ""}

    <div class="detail-grid">
      <div>
        <h2 class="detail-block-title">System Overview</h2>
        <p class="detail-prose">${escapeHtml(project.summary)}</p>

        ${project.architecture && project.architecture.length ? `<h2 class="detail-block-title">Subsystem Architecture</h2>
        <div class="arch-list">
          ${project.architecture.map((row) => `<div class="arch-row">
            <div>
              <div class="arch-sub">${escapeHtml(row.subsystem)}</div>
              <span class="arch-stack">${escapeHtml(row.stack)}</span>
            </div>
            <p class="arch-detail">${escapeHtml(row.detail)}</p>
          </div>`).join("")}
        </div>` : ""}
      </div>

      <aside class="sidebar-spec">
        <h2 class="detail-block-title">Engineering Highlights</h2>
        <ul class="highlight-list">
          ${(project.highlights || []).map((h) => `<li>${escapeHtml(h)}</li>`).join("")}
        </ul>
        <div class="sidebar-divider"></div>
        <h3 class="eyebrow" style="margin-bottom: 10px;">Technology Stack</h3>
        <div class="tag-list">
          ${(project.stack || []).map((t) => `<span class="tag">${escapeHtml(t)}</span>`).join("")}
        </div>
      </aside>
    </div>
  </div>
</section>`;
}

/* ---------------- Page Builders ---------------- */
function buildHomePage(site, publicProjects) {
  const rootPrefix = "./";
  const heroModel = site.heroModel;
  const heroProjectHref = heroModel && heroModel.projectSlug ? `${rootPrefix}projects/${heroModel.projectSlug}/` : `${rootPrefix}#general-portfolio`;

  return `${renderHead({
    title: `${site.name} — ${site.role}`,
    description: site.subheadline,
    rootPrefix,
    noindex: false,
  })}
<body>
${renderHeader(site, rootPrefix, "default")}
<main>
  <section class="hero">
    <div class="container hero-grid">
      <div>
        <h1 class="hero-title">${escapeHtml(site.headline)}</h1>
        <p class="hero-subtitle">${escapeHtml(site.subheadline)}</p>
        <div class="hero-actions">
          <a class="btn btn-primary" id="hero-explore-btn" href="#general-portfolio">Explore Systems ${ICON_ARROW}</a>
          ${site.githubProfile ? `<a class="btn btn-secondary" id="hero-github-btn" href="${escapeHtml(site.githubProfile)}" target="_blank" rel="noopener noreferrer">${ICON_GITHUB} GitHub</a>` : ""}
          ${site.linkedin ? `<a class="btn btn-secondary" id="hero-linkedin-btn" href="${escapeHtml(site.linkedin)}" target="_blank" rel="noopener noreferrer">${ICON_LINKEDIN} LinkedIn</a>` : ""}
          ${site.email ? `<a class="btn btn-secondary" id="hero-email-btn" href="mailto:${escapeHtml(site.email)}">${ICON_MAIL} Email</a>` : ""}
        </div>
        <div class="hero-spec-strip">
          <div>
            <span class="spec-value">CAD → AI</span>
            <span class="spec-label">Full-Stack Autonomy</span>
          </div>
          <div>
            <span class="spec-value">GLB / STL</span>
            <span class="spec-label">In-Browser 3D CAD</span>
          </div>
          <div>
            <span class="spec-value">ROS2 + CV</span>
            <span class="spec-label">Verified Sim Demos</span>
          </div>
        </div>
      </div>

      ${heroModel ? `<div class="hero-stage">
        ${renderCadViewer({
          modelUrl: `${rootPrefix}${heroModel.file}`,
          format: heroModel.format,
          label: heroModel.label,
          viewerId: "hero-cad-viewer",
          hero: true,
          autoRotate: true,
        })}
        <div class="hero-stage-footer">
          <span class="hero-stage-label">Interactive 3D Assembly · Drag to inspect</span>
          <a class="hero-stage-link" id="hero-stage-inspect" href="${heroProjectHref}">Inspect Full System &rarr;</a>
        </div>
      </div>` : ""}
    </div>
  </section>

  <section class="disciplines-section" id="capabilities">
    <div class="container">
      <div class="section-header">
        <div>
          <p class="eyebrow">Technical Stack</p>
          <h2 class="section-title">Five Integrated Layers of Autonomy</h2>
        </div>
      </div>
      <div class="disciplines-grid">
        ${site.disciplines.map((d) => `<div class="discipline-cell">
          <span class="discipline-index">${escapeHtml(d.index)}</span>
          <h3 class="discipline-name">${escapeHtml(d.name)}</h3>
          <p class="discipline-desc">${escapeHtml(d.description)}</p>
          <div class="discipline-tools">${escapeHtml(d.tools)}</div>
        </div>`).join("\n")}
      </div>
    </div>
  </section>

  ${renderGeneralPortfolioSection(site, publicProjects, rootPrefix)}
</main>
${renderFooter(site, rootPrefix)}`;
}

function buildPublicProjectPage(site, project) {
  const rootPrefix = "../../";
  return `${renderHead({
    title: `${project.title} — ${site.name}`,
    description: project.subtitle,
    rootPrefix,
    noindex: false,
  })}
<body>
${renderHeader(site, rootPrefix, "default")}
<main>
  ${renderProjectDeepDive(project, rootPrefix, {
    eyebrow: project.categoryLabel || "Autonomous System",
    showBreadcrumb: true,
  })}
</main>
${renderFooter(site, rootPrefix)}`;
}

function buildHiddenShowcasePage(site, project, publicProjects) {
  const rootPrefix = "../../";
  return `${renderHead({
    title: `${project.title} — ${site.name}`,
    description: project.subtitle,
    rootPrefix,
    noindex: true,
  })}
<body>
${renderHeader(site, rootPrefix, "spotlight")}
<main>
  ${renderProjectDeepDive(project, rootPrefix, {
    eyebrow: `Featured System · ${project.categoryLabel || "Autonomous Systems"}`,
    showBreadcrumb: false,
  })}

  <div class="spotlight-divider-bar">
    <div class="container spotlight-divider-inner">
      <span>General Portfolio — ${escapeHtml(site.name)}</span>
      <span>${publicProjects.length} Open Systems Below</span>
    </div>
  </div>

  ${renderGeneralPortfolioSection(site, publicProjects, rootPrefix, {
    headingTitle: "General Portfolio Systems",
    headingLead: "Broader autonomous systems work spanning mechanical CAD assemblies, Python/C++ systems, ROS2 navigation, computer vision, and agentic AI.",
    showEyebrow: false,
  })}
</main>
${renderFooter(site, rootPrefix)}`;
}

function buildHiddenStandalonePage(site, project) {
  const rootPrefix = "../../../";
  return `${renderHead({
    title: `${project.title} — ${site.name}`,
    description: project.subtitle,
    rootPrefix,
    noindex: true,
  })}
<body>
${renderHeader(site, rootPrefix, "standalone")}
<main>
  ${renderProjectDeepDive(project, rootPrefix, {
    eyebrow: project.categoryLabel || "Autonomous System",
    showBreadcrumb: false,
  })}
</main>
${renderFooter(site, rootPrefix, { showPortfolioLink: false })}`;
}

function buildNotFoundPage(site) {
  const rootPrefix = "./";
  return `${renderHead({
    title: `Page Not Found — ${site.name}`,
    description: "Requested system page could not be located.",
    rootPrefix,
    noindex: true,
  })}
<body>
${renderHeader(site, rootPrefix, "default")}
<main>
  <div class="container not-found-wrap">
    <p class="eyebrow">HTTP 404</p>
    <h1 class="hero-title" style="font-size: 2.3rem;">Route not found.</h1>
    <p class="hero-subtitle">The requested technical system page does not exist or has been moved to the general portfolio.</p>
    <a class="btn btn-primary" href="./">Return to General Portfolio ${ICON_ARROW}</a>
  </div>
</main>
${renderFooter(site, rootPrefix)}`;
}

/* ---------------- Main Build Execution ---------------- */
export function build() {
  const start = Date.now();
  const site = JSON.parse(fs.readFileSync(path.join(ROOT, "config/site.json"), "utf8"));
  const projectsConfig = JSON.parse(fs.readFileSync(path.join(ROOT, "config/projects.json"), "utf8"));
  const allProjects = projectsConfig.projects || [];

  const publicProjects = allProjects.filter((p) => p.public === true);
  const hiddenProjects = allProjects.filter((p) => p.public === false);

  // Clean dist/
  fs.rmSync(DIST, { recursive: true, force: true });
  ensureDir(DIST);

  // Copy static assets (public/assets -> dist/assets, src/styles -> dist/assets/styles, src/js -> dist/assets/js)
  copyDir(path.join(ROOT, "public/assets"), path.join(DIST, "assets"));
  copyDir(path.join(ROOT, "src/styles"), path.join(DIST, "assets/styles"));
  copyDir(path.join(ROOT, "src/js"), path.join(DIST, "assets/js"));

  // Write .nojekyll for clean GitHub Pages hosting
  fs.writeFileSync(path.join(DIST, ".nojekyll"), "");

  // Write General Portfolio homepage
  fs.writeFileSync(path.join(DIST, "index.html"), buildHomePage(site, publicProjects));

  // Write Public Project Pages (/projects/<slug>/index.html)
  for (const project of publicProjects) {
    const dir = path.join(DIST, "projects", project.slug);
    ensureDir(dir);
    fs.writeFileSync(path.join(dir, "index.html"), buildPublicProjectPage(site, project));
  }

  // Write Hidden Technical Showcase Pages:
  //   - /r/<slug>/index.html    (Spotlight project + General Portfolio below)
  //   - /r/s/<slug>/index.html  (Standalone project only)
  for (const project of hiddenProjects) {
    const combinedDir = path.join(DIST, "r", project.slug);
    ensureDir(combinedDir);
    fs.writeFileSync(path.join(combinedDir, "index.html"), buildHiddenShowcasePage(site, project, publicProjects));

    const standaloneDir = path.join(DIST, "r", "s", project.slug);
    ensureDir(standaloneDir);
    fs.writeFileSync(path.join(standaloneDir, "index.html"), buildHiddenStandalonePage(site, project));
  }

  // Write 404.html
  fs.writeFileSync(path.join(DIST, "404.html"), buildNotFoundPage(site));

  // Write robots.txt (single wildcard Disallow: /r/ — NEVER enumerates individual slugs)
  const baseUrl = (site.siteUrl || "").replace(/\/+$/, "");
  const robots = [
    "User-agent: *",
    "Allow: /",
    "Disallow: /r/",
    baseUrl ? `Sitemap: ${baseUrl}/sitemap.xml` : "",
  ].filter(Boolean).join("\n") + "\n";
  fs.writeFileSync(path.join(DIST, "robots.txt"), robots);

  // Write sitemap.xml (ONLY public routes)
  const urls = [
    `${baseUrl}/`,
    ...publicProjects.map((p) => `${baseUrl}/projects/${p.slug}/`),
  ];
  const sitemap = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls.map((u) => `  <url><loc>${escapeHtml(u)}</loc></url>`).join("\n")}
</urlset>
`;
  fs.writeFileSync(path.join(DIST, "sitemap.xml"), sitemap);

  const ms = Date.now() - start;
  console.log(`Built portfolio to dist/ in ${ms}ms`);
  console.log(`  Public general routes (${publicProjects.length}):`);
  for (const p of publicProjects) console.log(`    /projects/${p.slug}/`);
  console.log(`  Hidden technical showcase routes (${hiddenProjects.length} projects × 2 views, noindex):`);
  for (const p of hiddenProjects) {
    console.log(`    /r/${p.slug}/        (project + general portfolio)`);
    console.log(`    /r/s/${p.slug}/      (project only)`);
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  build();
}
