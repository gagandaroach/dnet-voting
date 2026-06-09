# 🗽 Family Museum Vote

A tiny ranked-choice voting site for the family to pick which NYC museums to visit.
Each person ranks their **top 3**; the winner is decided by points (1st = 3, 2nd = 2,
3rd = 1). Results update live.

The 10 museums come from `first_poll.heic`.

## Stack

- **Backend:** a single `server.js` — pure Node.js, **zero npm dependencies**.
- **Storage:** ballots saved as JSON to a Docker volume (`/app/data/votes.json`).
  Re-voting under the same name updates that person's ballot.
- **Frontend:** static HTML/CSS/JS in `public/`, served by the same server.

## Run with Docker

```bash
docker compose up -d --build
```

Then open <http://localhost:8080>.

- Voting page: `/`
- Live results: `/results`
- Health check: `/api/health`

Ballots persist in the named volume `vote-data` across restarts and rebuilds.

## Deploying to daroach.net

The container listens on **port 3000** internally and is published on host **8080**
by `docker-compose.yml`. Point your reverse proxy at it, e.g. nginx:

```nginx
location / {
    proxy_pass http://127.0.0.1:8080;
    proxy_set_header Host $host;
    proxy_set_header X-Forwarded-For $remote_addr;
}
```

Change the published port in `docker-compose.yml` (`"8080:3000"`) if 8080 is taken.

## Run without Docker (local dev)

Needs Node 18+ (uses only built-in modules):

```bash
node server.js          # http://localhost:3000
# or pick a port / data dir:
PORT=4000 DATA_DIR=./data node server.js
```

## Editing the museum list

Edit `public/museums.json` (id, name, score, and the description fields). The server
reads it on startup for ballot validation, and the frontend renders from it — so both
stay in sync. Restart the container after changing it.

## Resetting votes

```bash
docker compose down
docker volume rm dnet-voting_vote-data
docker compose up -d --build
```
