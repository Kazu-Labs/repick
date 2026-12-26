# Repick for Kazu Labs

## Project listing

**Repick** · Developer tools · Open source · Alpha

Keep the fix. Undo the rest.

Your agent fixed the cart total and changed the shipping rule. Repick lets you bring back just the shipping function. Review changes against local checkpoints, pick the lines you want back, and see the diff before anything is written.

**Primary link** Try a restore at `/repick/#demo`

**Secondary link** [View on GitHub](https://github.com/Kazu-Labs/repick)

## Site handoff

The proposed route is `https://kazulabs.com/repick/`. Nothing in this kit deploys it. Keep the trailing slash so relative assets resolve.

- Copy `public/repick/` into the site's static directory. Serve the HTML unchanged, including the local fonts and notices. Redirect `/repick` to `/repick/`. If the route changes, regenerate the canonical and social metadata.
- Use `project.json` for the project directory. The social image is `public/repick/social.png` at 1200 × 630. Screenshots in `review/` are for editorial review. The page supports both themes and remembers a manual choice on this origin.
- Serve the video as `video/mp4` with byte ranges and the fonts as `font/woff2`. The practice page uses only same-origin resources. It never reads project files, opens a local history server, or submits data to an API.
- Keep the local dashboard and history database off the website. The demo simulates one edit. The video shows the actual dashboard. The npm button copies a terminal command and never installs anything from the browser.

## Review before launch

1. Choose a sample with the file menu. Try `form.css` and `api.js`, then return to `checkout.py`. In the Python sample, choose **Restore 1 change**. The shipping threshold should return to $75 and three $20 items should still total $60.
2. Choose **Undo restore**, select both changes, and check that the cart now fails. Try **Reset** and switch themes.
3. On a phone, verify the code fits, play the walkthrough and close it. Verify the install command from a trusted test folder.
4. Check the site's own header, privacy policy and routing on staging. Confirm the live URL and that the project listing uses the intended canonical route.

## Regenerate the kit

From the Repick checkout with Node.js 24.11+, run `npm ci`, then `npm run build:kazulabs`. Set `CHROMIUM_PATH` to an installed Chromium if needed or install it with `npx playwright-core install --only-shell chromium`. The command writes a new directory under `dist/`, prints its path and checks the packaged files in a browser. It never contacts the live site.
