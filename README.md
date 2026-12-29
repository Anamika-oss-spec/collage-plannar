# College Planner

Plan exams, hackathons, research, club work and classes, then sync sessions to Google Calendar.

## Run locally

From the repository root, run `python -m http.server 8000` and open
http://localhost:8000. On Windows, use `py` if needed.

## Deploy to Vercel

1. Import the GitHub repository into Vercel.
2. Select **Other** as the framework preset and use the repository root as the
   root directory. No install or build command is required. Serve the root
   directory containing `index.html`.
3. Deploy and open the resulting HTTPS URL.
4. Configure Google Calendar as described below, including the exact deployed
   origin in the OAuth client's authorized JavaScript origins.

This is a static HTML, CSS and JavaScript application. There is no server
process or build artifact. Vercel preview URLs have distinct origins and may
need to be registered individually for Google sign-in. Use a stable domain
for routine testing.

## Connect Google Calendar

1. Create a project in [Google Cloud Console](https://console.cloud.google.com).
2. Enable the Google Calendar API and configure the OAuth consent screen.
   If the app is in testing, add the intended users as test users.
3. Create an OAuth client ID of type **Web application**. Add
   `http://localhost:8000` for local development and the exact HTTPS origin
   of your deployed site under **Authorized JavaScript origins**.
4. Replace the placeholder in `config.js` with the client ID and commit the
   change. The client ID is included in the browser application.
5. For broader use, configure the consent screen's publishing status and
   complete any verification Google requires for the requested scopes.

The app manages the calendar it creates, named “College Planner”, and reads
busy intervals from the primary calendar. Updating replaces upcoming events
in the planner calendar after confirmation.

## Data and deployment notes

Plans and settings are saved in browser local storage. Each browser and
origin has its own data, so local development, previews and production do
not share plans. Use one browser to update the calendar to avoid competing
updates. Google Calendar events and reminders appear in the signed-in account.
