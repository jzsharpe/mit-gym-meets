# MIT Gymnastics · Meet signups

A small website for the team's meet season:

- **Team:** see every meet, sign up, edit or withdraw your own entry, and see who's going.
- **Meet coordinators:** set up the season, edit each meet's details and signup form, keep a checklist per meet, and download signups as CSV.

The site is plain HTML/JavaScript served by GitHub Pages. Signups are stored in a Google Sheet, through a small Google Apps Script. Team members sign in with their Google account.

Until it's connected to the Sheet, the site runs in **demo mode**: data stays in your own browser, and you can sign in as anyone to try it out.

## Files

| File | What it is |
| --- | --- |
| `index.html`, `styles.css` | The page and its look |
| `app.js` | Sign-in, meet list, signup form, "who's going" |
| `coord.js` | Coordinator pages: season, edit meet, checklists |
| `util.js` | Date formatting and the form question widgets |
| `logic.js` | **Shared rules and data**: question library, the 6 templates, this season's meets, and who may see or change what. Used by the site in demo mode *and* pasted into Apps Script. |
| `api.js` | Talks to Apps Script (or to browser storage in demo mode) |
| `config.js` | The two settings that connect the site to the Sheet |
| `apps-script/Code.gs` | The Google Sheets backend |

Each season's meets are seeded from `SEED_MEETS` in `logic.js`. Templates (default questions and checklists) are in `TEMPLATES` in the same file; coordinators can also change a template's defaults from the site.

## Connect Google Sheets (about 15 minutes, once)

Do this signed in to the Google account that should own the team's data (ideally a shared team account, not a personal one).

### 1. Make the sheet and paste in the backend
1. Create a new Google Sheet, e.g. **MIT Gymnastics Meets**.
2. **Extensions → Apps Script.**
3. Replace everything in `Code.gs` with the contents of [`apps-script/Code.gs`](apps-script/Code.gs).
4. Click **+ → Script**, name it `Logic`, and paste in the whole of [`logic.js`](logic.js).
5. Save. Pick `setup` in the function menu and click **Run**. Approve the permissions it asks for.
   This creates the tabs (`meets`, `signups`, `tasks`, `roles`, `templates`, `settings`) and fills in the 2026–27 season.

### 2. Create a Google sign-in client ID
1. Go to <https://console.cloud.google.com/>, create a project (e.g. "MIT Gym Meets").
2. **APIs & Services → OAuth consent screen:** choose *External*, fill in the app name and your email, then **Publish app** so anyone with a Google account can sign in. It only asks for name and email, so Google doesn't need to review it.
3. **APIs & Services → Credentials → Create credentials → OAuth client ID** → *Web application*.
   Under **Authorized JavaScript origins** add `https://jzsharpe.github.io` (add `http://localhost:8080` too if you want to test locally).
4. Copy the **Client ID** (ends in `.apps.googleusercontent.com`).

### 3. Tell the backend about it and deploy
1. In Apps Script: **Project Settings (gear) → Script properties → Add**
   `GOOGLE_CLIENT_ID` = the client ID from step 2.
   Optional: `ADMIN_EMAILS` = comma-separated emails that are always coordinators. The sheet's owner always is.
2. **Deploy → New deployment →** type *Web app*. **Execute as:** *Me*. **Who has access:** *Anyone*. Click **Deploy** and copy the web app URL.
   (*Anyone* only means the site can reach the script. Every request still needs a valid Google sign-in, and the script decides what each person may see.)

### 4. Point the website at it
Put both values in `config.js` and push:

```js
APPS_SCRIPT_URL: 'https://script.google.com/macros/s/…/exec',
GOOGLE_CLIENT_ID: '….apps.googleusercontent.com',
```

### 5. Add the coordinators
Sign in on the site as the sheet's owner, open **Coordinator**, and enter each meet coordinator's Google email under **This season's roles**. Only those emails, plus the owner and `ADMIN_EMAILS`, can open the coordinator pages.

### Updating the backend later
If `logic.js` or `Code.gs` changes, paste the new version into Apps Script. Then use **Deploy → Manage deployments → Edit → Version: New version → Deploy**, which keeps the same URL.

## Privacy

- Questions marked **Coordinators only** (travel details, date of birth, phone, comments) never leave the Sheet for anyone except coordinators and the person who answered.
- Team members see other people's names and their non-private answers (levels, events), the same as the old shared response sheets.
- Removing a meet archives it (`archived` = TRUE in the sheet). Its signups are kept.

## Editing the sheet by hand

You can, but the site rewrites a tab whenever someone saves, so an edit made in the sheet *while* someone saves on the site can be lost. Prefer making changes through the site. Keep the header row and the `id` column as they are.

## Run it locally

```bash
python3 -m http.server 8080
```

Then open <http://localhost:8080>. With `APPS_SCRIPT_URL` empty, it runs in demo mode.
