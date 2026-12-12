#!/usr/bin/env bash
# Run by the hourly GitHub job: is this morning's update still to do? Prints "skip=true" when it is not.
# The reason goes to the log (stderr). To try it by hand, set NOW, SAVED, LIVE and FAILED.
set -u
START=05:00   # UTC. The first look after this time does the update.
TRIES=3       # After this many failed runs in one day, wait for a person (the issue is already open).
RETRY=10800   # Seconds. If the update was saved but is not live, it is done again after this long.

now=${NOW:-$(date -u +%FT%TZ)}
due="${now%%T*}T$START"
saved=${SAVED:-$(node -p "require('./data/leaderboard.json').generated")}
live=${LIVE-$(curl -fsS --max-time 20 https://llmleaders.win/version.txt || true)}
age=$(( $(date -u -d "$now" +%s) - $(date -u -d "$saved" +%s) ))
echo "now $now, saved $saved, live $live" >&2

why=
if [[ "$now" < "$due" ]]; then why="It is before $START UTC."
elif [[ "$saved" > "$due" && "$saved" == "$live" ]]; then why="This morning's update is live."
elif [[ "$saved" > "$due" && $age -lt $RETRY ]]; then why="This morning's update was saved a short time ago and is on its way."
else
  failed=${FAILED:-$(gh run list --workflow update.yml --status failure --created ">=$due:00Z" --json databaseId --jq length 2>/dev/null || echo 0)}
  if (( failed >= TRIES )); then why="The update has failed $failed times today. Waiting for someone to look at the open issue."; fi
fi
if [[ -n "$why" ]]; then echo "$why Nothing to do." >&2; echo "skip=true"; else echo "Starting the update." >&2; fi
