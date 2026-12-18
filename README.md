# US30 Terminal

Requires Node.js 18 or newer. On Windows, double-click **start.cmd**, then open **http://127.0.0.1:3000**. Alternatively run `npm start` from this folder. Keep the terminal window open.

The dashboard requests public Yahoo Finance chart data through the local server. Availability and delays depend on the provider and your network. When the Dow feed cannot be reached, the dashboard switches to explicitly labeled illustrative data. Individual unavailable drivers are marked as such. No API key is required.

The US open is 09:30 America/New_York on regular trading days. The settings button lets you select a time zone. The countdown accounts for standard NYSE holidays and daylight saving changes; exceptional closures should be checked against the linked NYSE calendar.

The bias is a transparent heuristic based on daily cross market moves. It is not a probability or a trading recommendation. The methodology link explains the inputs. The US30 chart uses the cash Dow index; broker US30 CFD prices can differ.

## Publish on the web

Put this folder in a Git repository and connect it to a Node hosting provider. The included render.yaml supports deployment on Render. Use npm install for the build command and npm start for the start command. The server accepts the hosting provider's PORT environment variable.

After deployment, open the public HTTPS address supplied by your host. To help people find it on Google, add and verify that address in Google Search Console, then use URL Inspection to request indexing. Google decides whether and when to include the site in results.
