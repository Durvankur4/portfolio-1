# Editing your portfolio

Open the project folder and run `npm run preview`. Open [the preview](http://127.0.0.1:4173/). Run `npm run watch` in a second terminal while editing. Save a file and refresh the browser. Install dependencies with `npm ci` on a new machine.

## Your profile

Edit `content/profile.json` for your name, role, availability, introduction, About paragraphs, location, education, contact and social links. Each entry in `about` becomes a paragraph. Use YYYY-MM for graduation. To hide a social link, set its value to an empty string.

Replace `assets/Durvankur_Resume.pdf` to update the résumé.

## Your projects

Each file in `content/projects/` controls one project and its full article. For example, edit `content/projects/verity.json` to update Verity.

1. Change `title` and `description` once for both pages. If you use `emphasis`, copy an exact phrase from the description.
2. Set `category` to a short label such as “Application”. List technologies in `tags`. Only the homepage shows these fields.
3. Edit the four lists in `caseStudy`. Each quoted line becomes one paragraph. Use double quotes, commas between entries and no comma after the last entry.
4. Set `link` and `linkLabel` for the main resource. The optional `source` is for your records.
5. Set `published` to false to hide a project from the website. The GitHub repository is public, so keep private drafts outside the repository.

## Add a project

Copy `content/projects/example.json` to `content/projects/search-assistant.json`. Pick your own filename using lowercase letters, numbers and hyphens. Edit the copy, including its main link. Set `"published": true` and preview it. The filename creates the page at `/projects/search-assistant/` and gives it a separate row in stats. The site counts views and clicks on the main link automatically.

Keep the filename and any explicit `slug` when editing an existing project. Use a fresh filename and slug for a different project so its counts start at zero.

## Change the order

Move filenames in `content/project-order.json`. The first entry appears first. For example, to put the new project at the top, use this list.

```json
[
  "search-assistant.json",
  "verity.json",
  "monitoring.json",
  "retrieval.json",
  "verapatch.json"
]
```

The site appends unlisted projects in filename order. Moving a project keeps its URL and stats. The private report sorts projects by views.

## Optional figures

The optional `evidence` field inserts a custom figure or demo from `cases/` after the Results paragraphs. Omit it for a text article. Special figures live separately so editing paragraphs cannot break the form or chart. The Verity sample values also appear in `script.js`.

## GitHub calendar

The calendar uses the public GitHub URL in `socials.GitHub`. The page checks for new activity on load and every ten minutes while visible. GitHub may take time to report new contributions. The dates under the grid identify the displayed period.

Set `showActivity` to false to hide it. Run `npm run activity` to update the saved fallback before a release or after changing your GitHub account. Restart the preview after changing accounts. No GitHub token is needed.

Run `npm run build` to check your edits. Any invalid project JSON stops the build and names the file. The build replaces `dist/` each time, so make changes in the source files. Previewing stays local.
