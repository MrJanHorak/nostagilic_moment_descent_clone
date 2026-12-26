# Hosting the game server on Google Cloud (free tier)

The online modes (Anarchy and co-op) need `npm run server` running somewhere public. The cheapest good fit on GCP is one **e2-micro VM on the Compute Engine free tier**.

- The free tier includes one e2-micro running all month in us-west1, us-central1 or us-east1.
- It includes 30 GB of standard disk and its external IP address.
- It includes 1 GB a month of outbound traffic from North America (China and Australia excluded). Traffic beyond that is billed per GB.

`startup.sh` sets everything up: Node 24, the code from GitHub, a systemd service, and Caddy for `wss://` with a free automatic certificate on `<your-ip>.sslip.io`. No domain purchase is needed.

## Why a VM and not Cloud Run

Each room lives in one server's memory and runs a 60 Hz simulation, so every pilot in a room must reach the same process for the whole match. Cloud Run has two problems for that:
- It closes every WebSocket at its request timeout, which is at most 60 minutes.
- Its session affinity is best-effort, so two friends could land on different instances and never see each other's room.

A small VM has neither problem, and on the free tier it costs nothing.

## What it can handle

Measured with the real simulation, on a 2-core VM (November 25, 2026):

| Room | CPU per tick (16.7 ms budget) | Snapshot |
| --- | --- | --- |
| Anarchy, Foundry Ring, 8 pilots | 1.7 ms (10% of a core) | ~1.9 KB |
| Co-op, Asterion Deepworks, 4 pilots | 2.5 ms (15%) | ~1.7 KB |
| Co-op, Fabricator, 4 pilots | 1.1 ms (6%) | ~1.6 KB |

- **CPU:** an e2-micro has a sustained 0.25 vCPU that can burst higher. That is fine for one or two rooms at a time, which suits inviting friends to test. If the game stutters with more rooms, switch to **e2-small** or **e2-medium**; that is a paid machine type, so check the current price first.
- **Traffic:** each pilot receives about 20 snapshots a second. Messages are compressed (since December 26, 2026), which makes that about 21–25 MB an hour instead of 160–230 MB. The free 1 GB covers roughly 40 pilot-hours a month; after that you pay per GB. Measured on one machine without the encryption and network overhead, so expect a little more on the bill.
- **Budget alert:** set one in Billing → Budgets & alerts (for example $5) so nothing surprises you.

## One-time setup (about 10 minutes)

You need a GCP project with billing enabled (required even for the free tier) and the `gcloud` CLI, or use Cloud Shell in the console, which already has it.

```bash
# 1. Pick the project and region (us-east1 is closest to the US east coast).
gcloud config set project YOUR_PROJECT_ID
gcloud services enable compute.googleapis.com

# 2. Open the web ports (Caddy answers on 80 for the certificate, 443 for wss://).
gcloud compute firewall-rules create descended-web \
  --allow=tcp:80,tcp:443 --target-tags=descended --description="Kestrel Salvage game server"

# 3. Create the free-tier VM. The startup script installs and starts everything.
gcloud compute instances create descended-server \
  --zone=us-east1-b --machine-type=e2-micro \
  --image-family=debian-12 --image-project=debian-cloud \
  --boot-disk-size=30GB --boot-disk-type=pd-standard \
  --tags=descended \
  --metadata-from-file=startup-script=deploy/gcp/startup.sh \
  --metadata=allow-origins=https://kestrel-salvage.netlify.app

# 4. Keep the external IP from changing on restarts by promoting the VM's
#    current address to a static one. Google says the free tier does not charge
#    for the VM's external IP; check your first billing report to confirm.
IP=$(gcloud compute instances describe descended-server --zone=us-east1-b \
  --format='get(networkInterfaces[0].accessConfigs[0].natIP)')
gcloud compute addresses create descended-ip --region=us-east1 --addresses="$IP"
echo "Your server: wss://${IP//./-}.sslip.io/play"
```

Give it 2–3 minutes for the first boot, then open `https://<ip-with-dashes>.sslip.io/health` in a browser. It should answer `{"ok":true,"game":"kestrel-salvage",...}`.

**Tell the website where the server is.** In Netlify, go to Site configuration → Environment variables and add:

```
VITE_GAME_SERVER = wss://<ip-with-dashes>.sslip.io/play
```

Then trigger a redeploy (Deploys → Trigger deploy). The lobby now plays on this server without showing its address. Players can still tick *Use a custom server* to type another one; accounts, scores and shared levels stay on this server either way.

The server also caps rooms and connections (30 rooms, 200 connections, 8 per address, 6 new rooms per address per minute). To change them, add `Environment=MAX_ROOMS=…`, `MAX_CONNECTIONS=…` or `MAX_CONNECTIONS_PER_ADDRESS=…` with `sudo systemctl edit descended`, then restart. Refusals show in the log as `refused <address>: …`.

## Updating the server after you push

Commit and push your changes to the branch deployed by the VM first. The startup
script defaults to `main`, unless the VM's `branch` metadata specifies another
branch. It fetches that branch, resets `/opt/descended` to it, installs runtime
dependencies, and restarts the game server and Caddy. **The reset discards local
code changes in `/opt/descended`, and restarting ends rooms in progress.** Data
in `/var/lib/descended` is separate from the checkout.

On an existing VM, Git may reject the update with `detected dubious ownership`:
the startup script runs as root, but the checkout is owned by the `descended`
service user. If that happens, trust this specific checkout for root once:

```powershell
gcloud compute ssh descended-server --zone=us-east1-b --command="sudo git config --global --add safe.directory /opt/descended"
```

Then run the update (including after the one-time ownership fix):

```powershell
gcloud compute ssh descended-server --zone=us-east1-b --command="sudo google_metadata_script_runner startup"
```

Check the output for Git errors, even if the script reports exit status 0. Verify
the deployed commit against the latest commit on the configured branch in GitHub,
and check that the service is active:

```powershell
gcloud compute ssh descended-server --zone=us-east1-b --command="sudo git -C /opt/descended log -1 --oneline && sudo systemctl is-active descended"
```

The service should report `active`. Also check
`https://<ip-with-dashes>.sslip.io/health`; a healthy response alone does not
prove the latest commit was deployed. Restarting the VM also runs the startup
script (`gcloud compute instances reset descended-server --zone=us-east1-b`).

## Useful extras

The host-controlled online waiting room needs both the updated website and the updated game server. After pushing, update the VM and deploy the matching website; players should reload the site to get the new client.

- **Logs:** `gcloud compute ssh descended-server --zone=us-east1-b --command='sudo journalctl -u descended -n 100 --no-pager'`
- **Status:** `https://<ip-with-dashes>.sslip.io/health` shows the open rooms and connected players.
- **Also allow local testing:** add more sites to `allow-origins`, separated by commas, for example `https://kestrel-salvage.netlify.app,http://localhost:5173`. Then update the metadata and rerun the startup script:
  ```bash
  gcloud compute instances add-metadata descended-server --zone=us-east1-b \
    --metadata=allow-origins=https://kestrel-salvage.netlify.app,http://localhost:5173
  ```
- **Leaderboards and shared levels:** the server keeps them in `/var/lib/descended` (`scores.json`, `levels/` and accounts), which survives updates and restarts.
- **Backups:** the startup script installs a daily backup (04:17 UTC) to `/var/backups/descended/descended-YYYY-MM-DD.tgz` and keeps 14 days. Check it with `sudo systemctl list-timers descended-backup` and `sudo ls -l /var/backups/descended`, or run one now with `sudo systemctl start descended-backup`. That copy lives on the same disk, so also pull one off the VM now and then: `gcloud compute ssh descended-server --zone=us-east1-b --command='sudo tar czf - /var/lib/descended' > descended-data.tgz`.
- **Restoring:** stop the server, replace the data, start it again:
  ```bash
  sudo systemctl stop descended
  sudo mv /var/lib/descended /var/lib/descended.broken
  sudo tar xzf /var/backups/descended/descended-2026-12-10.tgz -C /var/lib
  sudo chown -R descended:descended /var/lib/descended
  sudo systemctl start descended
  ```
  Try this once on purpose (then check `/levels` and a leaderboard) so you know it works before you need it.
- **Pilot accounts (email sign-in and cloud saves):** turn on the **Email/Password** provider in Identity Platform (or Firebase Authentication) for this project and add your Netlify site to its *Authorized domains*. Copy the web API key (Identity Platform → Application setup details, or Firebase → Project settings → Web API key) into the VM's metadata and rerun the startup script:
  ```bash
  gcloud compute instances add-metadata descended-server --zone=us-east1-b \
    --metadata=firebase-web-api-key=<web API key>
  ```
  The server checks sign-in tokens against this VM's own project; if the accounts live in another project, also add `firebase-project-id=<project id>`. Saves are kept in `/var/lib/descended/accounts/`, one file per account. The website needs no extra setting: once `https://<ip-with-dashes>.sslip.io/account/config` answers `{"enabled":true,...}`, the main menu shows **SIGN IN**. The web API key is public by design; restrict it in Cloud Console → Credentials to your site's address and to the *Identity Toolkit API* and *Token Service API*.
- **Moderating shared levels:** the startup script creates an admin token once; read it with `sudo cat /etc/descended/env` (an `ADMIN_TOKEN` you set earlier in a `systemctl edit` drop-in is kept instead). Players can **Report** a shared level; three different reporters hide it from the library until you review it. From your own computer:
  ```bash
  export KESTREL_SERVER=https://<ip-with-dashes>.sslip.io ADMIN_TOKEN=<token>
  node scripts/moderate.mjs            # reported levels, hidden ones first
  node scripts/moderate.mjs keep <id>   # reviewed and fine: clear reports, show it again
  node scripts/moderate.mjs delete <id> # remove it
  ```
  Uploads are limited to one a minute and five a day per address, and 60 a day for the whole server.
- **Run verification:** leaderboard runs carry a replay that the server flies headless in a worker thread; verified times get a ✓. On the e2-micro this only runs while no online match is in progress, and long missions may time out (they stay on the board unverified). Set `VERIFY_RUNS=0` in `/etc/descended/env` to turn it off.
- **Compression:** on by default for every current browser, with no change to the website. If it ever causes trouble, set `COMPRESS=0` in `/etc/descended/env` and run `sudo systemctl restart descended`. To check it in a browser: developer tools → Network → the `play` connection → the response headers include `Sec-WebSocket-Extensions: permessage-deflate`.
- **Your own domain:** point an A record at the static IP, run `add-metadata ... --metadata=domain=play.example.com`, and rerun the startup script. Caddy fetches a certificate for it.
- **Stop paying for anything:** `gcloud compute instances delete descended-server --zone=us-east1-b && gcloud compute addresses delete descended-ip --region=us-east1`. Do this if you leave the free tier, because a static IP left without a VM is billed.
