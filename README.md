# Apps Website

Static website built with [Astro](https://astro.build/) and deployed to **GitHub Pages**.

## Vault & Workflow
See [AGENTS.md](./AGENTS.md) and our shared Obsidian vault at `/Users/denitsadeneva/Documents/CodingVault`.

## Adding an App
Create a new Markdown file in `src/content/apps/<slug>.md` with YAML frontmatter (`name`, `tagline`, `version`, `platform`, `downloadUrl`, `downloadLabel`, `featured`, `order`). Each file automatically appears on the home page and gets its own `/apps/<slug>/` page.

## Local Commands
```sh
npm install
npm run dev
npm run build
npm run preview
```

## GitHub Pages Deployment
1. Push this repository to GitHub with `main` as the default branch.
2. In GitHub repo settings: **Settings → Pages → Build and deployment → Source: GitHub Actions**.
3. If deploying to `https://<username>.github.io/<repo>/` (a project site rather than a root user site or custom domain), set `site` and `base` in `astro.config.mjs`.
