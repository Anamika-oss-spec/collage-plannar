# College Planner

Plan exams, hackathons, research, club work and classes, then sync sessions to Google Calendar.

## Run locally

From the repository root, run `python -m http.server 8000` and open
http://localhost:8000. On Windows, use `py` if needed.



## Data and deployment notes

Plans and settings are saved in browser local storage. Each browser and
origin has its own data, so local development, previews and production do
not share plans. Use one browser to update the calendar to avoid competing
updates. Google Calendar events and reminders appear in the signed-in account.
