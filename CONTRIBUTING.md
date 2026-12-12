# Contributing

Thank you for your interest in contributing to **sanscript.js**!

Contributions can include bug fixes, tests, documentation improvements, and support for additional transliteration use cases.

## Before making a change

- For a substantial change or a new feature, open an issue first so the approach can be discussed.
- Keep each pull request focused on one change.
- Include or update tests when changing behaviour. Tests live in `test/tests.js` (QUnit).

## Development workflow

1. Fork this repository on GitHub.
2. Clone your fork and enter the project directory:

   ```bash
   git clone https://github.com/<your-github-username>/sanscript.js.git
   cd sanscript.js
   ```

3. Create a branch for your change:

   ```bash
   git checkout -b describe-your-change
   ```

4. Install dependencies. `npm install` runs the full `prepare` pipeline
   (lint, schema validation, build, transpile, tests) via the `prepare` script:

   ```bash
   npm install
   ```

   To run the checks individually:

   ```bash
   npm run lint      # eslint
   npm run validate  # ajv schema validation of scheme JSON
   npm run dist      # rebuild sanscript.es6.js from common_maps TOMLs, then transpile
   npm test          # qunit
   ```

   Note: `sanscript.js` and `sanscript.es6.js` at the repository root are build
   outputs (gitignored) generated from `src/sanscript.js` plus the
   `@indic-transliteration/common_maps` TOML data. Edit `src/`, not the built files.

5. Commit your change and push the branch to your fork:

   ```bash
   git add .
   git commit -m "Describe your change"
   git push -u origin describe-your-change
   ```

6. Open a pull request from your branch to the upstream `master` branch. In the pull
   request description, explain the problem addressed and summarise the change.

## Publishing

Bump `version` in `package.json` (and `package-lock.json`). The `Check and Release`
workflow publishes to npm automatically via Trusted Publishing (OIDC) on push to
`master` when the version has changed.

## Questions and discussion

For questions or to discuss a proposed change, use the project's
[GitHub repository](https://github.com/indic-transliteration/sanscript.js).
