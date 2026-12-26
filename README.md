# Mohsin Khan — Autonomous Systems Portfolio

Static engineering portfolio hosted on **GitHub Pages** with zero external runtime dependencies.

## Features
- **Public General Portfolio (`/`)**: Displays all projects configured with `"public": true` in `config/projects.json`, along with dedicated system pages at `/projects/<slug>/`.
- **Unlisted Technical Showcases (`/r/<technical-slug>/` & `/r/s/<technical-slug>/`)**: Any project configured with `"public": false` is excluded from the homepage navigation and `sitemap.xml`, blocked via wildcard `Disallow: /r/` in `robots.txt` and `<meta name="robots" content="noindex, nofollow">`, and generated in two unlisted views:
  - `/r/<technical-slug>/` — Spotlight project at the top followed by all General Portfolio systems below.
  - `/r/s/<technical-slug>/` — Standalone view showing only that single project.
- **One-Line Promotion**: Moving an unlisted technical showcase project into the general portfolio is a single-line change in `config/projects.json` (`"public": false` → `"public": true`), or run `npm run promote <slug>`.
- **Built-In Interactive 3D CAD Viewer (`.glb` & `.stl`)**: Native WebGL studio viewer supporting orbit, zoom, pan, Solid/Wireframe/X-Ray shading modes, Iso/Front/Side/Top views, bounding-box telemetry, and direct CAD file downloads alongside animated simulation demo GIFs.
- **Technical Naming Only**: All routes, repositories, and copy use purely technical project identifiers.

## Local Commands
```bash
npm run build            # Generates static GitHub Pages output in dist/
npm run dev              # Builds and serves dist/ locally with live rebuilds
npm run list             # Prints all public and unlisted routes
npm run promote <slug>   # Flips a project from public: false to public: true and rebuilds
```

## Adding a New System
1. Add your 3D CAD file (`.glb` or `.stl`) to `public/assets/models/` and demo GIF(s) to `public/assets/demos/`.
2. Append a new entry to `config/projects.json` with a purely technical `slug` and `"public": true` (general) or `"public": false` (unlisted `/r/<slug>/` showcase).
3. Push to `main` — `.github/workflows/deploy.yml` automatically builds and publishes to GitHub Pages.
