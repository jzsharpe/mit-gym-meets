# MIT Gymnastics · Meet signups

A small website for the team's meet season:

- **Team:** see every meet, sign up, edit or withdraw your own entry, and see who's going.
- **Meet coordinators:** set up the season, edit each meet's details and signup form, keep a checklist per meet, and download signups as CSV.

The site is plain HTML/JavaScript served by GitHub Pages. Signups are stored in Firebase (Google's Firestore database), and team members sign in with their Google account. Who may see or change what is enforced by Firestore security rules in `firestore.rules`.

Until it's connected to Firebase, the site runs in **demo mode**: data stays in your own browser, and you can sign in as anyone to try it out.

## Files

| File | What it is |
| --- | --- |
| `index.html`, `styles.css` | The page and its look |
| `app.js` | Sign-in, meet list, signup form, "who's going" |
| `coord.js` | Coordinator pages: season, edit meet, checklists |
| `util.js` | Date formatting and the form question widgets |
| `logic.js` | **Shared rules and data**: question library, the 6 templates, this season's meets, and who may see or change what. Used by the site with both backends. |
| `api.js` | Talks to Firebase (or to browser storage in demo mode) |
| `config.js` | The Firebase project settings |
| `firestore.rules` | Security rules: who may read and change what |

Each season's meets are seeded from `SEED_MEETS` in `logic.js`. Templates (default questions and checklists) are in `TEMPLATES` in the same file; coordinators can also change a template's defaults from the site.

## Connect Firebase (about 10 minutes, once)

Do this signed in to the Google account that should own the team's data. The free **Spark** plan is plenty.

### 1. Create the project
1. Go to <https://console.firebase.google.com/> → **Create a project** (e.g. "MIT Gym Meets"). Google Analytics isn't needed.
2. **Build → Authentication → Get started → Sign-in method → Google → Enable**, pick a support email, **Save**.
3. **Authentication → Settings → Authorized domains → Add domain:** `jzsharpe.github.io`.
4. **Build → Firestore Database → Create database.** Location: `nam5 (United States)`. Start in **production mode**.

### 2. Paste in the security rules
1. **Firestore Database → Rules.** Replace everything with the contents of [`firestore.rules`](firestore.rules).
2. In the line `email() in ['you@gmail.com']`, put the Google email(s) that should always be coordinators, e.g. `['first@gmail.com', 'second@gmail.com']`.
3. **Publish.**

### 3. Point the website at it
1. **Project settings (gear) → General → Your apps → Web (`</>`)**, nickname "site", no hosting. **Register app.**
2. Copy `apiKey`, `authDomain`, `projectId` and `appId` from the config it shows into `FIREBASE` in `config.js`, and push.
   (These values are meant to be public. The security rules are what protect the data.)

### 4. Add the coordinators
Sign in on the site with an email from step 2. The first coordinator sign-in fills in the season from `SEED_MEETS`. Then open **Coordinator** and enter each meet coordinator's Google email under **This season's roles**.

## Weekly task emails (about 5 minutes, once)

`apps-script/Digest.gs` emails each task owner on Monday mornings: their overdue tasks plus the
ones due in the next 7 days, grouped by meet with a link to each checklist. It runs free in
Google Apps Script under the account that owns the Firebase project and sends from that Gmail.

1. Signed in as the Firebase project owner, go to [script.google.com](https://script.google.com) → **New project**. Name it "Meet task emails".
2. Paste `apps-script/Digest.gs` over the code in `Code.gs`.
3. Project Settings (gear) → tick **Show "appsscript.json" manifest file in editor**. Back in the editor, open `appsscript.json` and paste in `apps-script/appsscript.json`.
4. Choose `sendSampleToMe` in the function menu → **Run** → allow access. You get this week's emails, addressed to you only.
5. Choose `installWeeklyTrigger` → **Run**. That schedules Monday 8–9am.
6. On the site, **Coordinator → Season → Weekly task emails** → switch it **On**. Nothing is sent while it's off.

Who gets what: "Meet coords" tasks go to every coordinator with an email; "Exec" tasks go to the
exec address on that card (gymnastics-officers@mit.edu by default); Treasurers / Social chair to the
people in those roles; a task owned by one person to that person. A task whose owner has no email
goes to the meet coordinators.

## Privacy

- Each signup is stored twice: a full copy that only the person and coordinators can read (`signups`), and a team-visible copy with just their name and non-private answers (`roster`).
- Questions marked **Coordinators only** (travel details, date of birth, phone, comments) and everyone's email are never in the team-visible copy.
- Team members can only add, change or remove their own signup, and only while that meet is open and before its deadline. Coordinators can change anything.
- Removing a meet archives it. Its signups are kept.

## Run it locally

```bash
python3 -m http.server 8080
```

Then open <http://localhost:8080>. With `FIREBASE.projectId` empty, it runs in demo mode.
