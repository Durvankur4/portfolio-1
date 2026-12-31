# Durvankur's portfolio

Personal site for Durvankur Chavan: [durvv.com](https://durvv.com).

The site is a static portfolio with project pages, a GitHub activity calendar, and a private stats dashboard. See [the design notes](DESIGN.md) for layout and typography decisions.

## Local preview

Install dependencies with `npm ci`. Run `npm run preview` to build the site and serve [the local preview](http://127.0.0.1:4173/). The preview includes a local GitHub calendar endpoint. In a second terminal, `npm run watch` rebuilds the site when you edit the source. Refresh the browser to see the latest build.

Run `npm run test:projects` to check the static pages, project publishing workflow, links and validation. Run `npm run build` to generate `dist/`. Netlify publishes that directory when it builds the production branch.

With the preview running, use `npm run test:layout` for Chromium checks. Install the browser once with `npx playwright install chromium` or set `CHROMIUM_PATH` to an installed executable.

## Content

See [the editing guide](content/README.md). Edit your homepage in `content/profile.json`. Copy [the project template](content/projects/example.json) to add a project. Reorder filenames in [project-order.json](content/project-order.json). New projects appear last automatically. Run `npm run activity` to refresh the offline calendar.

## Private portfolio stats

Open [local stats](http://127.0.0.1:4173/stats) during a preview. Run `npm run test:stats` to check authentication and aggregation. Production uses a secret environment variable in Netlify. The production deploy summary reports whether the dashboard can sign in and read its data.
