# Making calls work between two real devices

SparkPad's call path is: browser → signalling (Socket.io on the engine,
Supabase Realtime on a Next-only deployment) → WebRTC → media path (STUN/TURN).

Signalling only introduces the two browsers. The media path is what actually
carries audio and video, and it fails silently when the two networks refuse to
talk to each other. That is the difference you will feel between "same Wi-Fi"
and "one on mobile data".

---

## 1. Test it locally first

```bash
npm install
npm run setup     # writes .env.local
npm run dev       # engine on :3000, Next on :3001 behind it
```

Open <http://localhost:3000/dashboard>, create a room, then:

| Where | What to do |
| --- | --- |
| Two tabs, same browser | Open the room twice: the interviewer link and `?role=candidate`. This tests signalling and the peer connection, but **not** NAT traversal — both peers are the same machine. |
| Two browsers | Same as above in Chrome + Firefox. Catches codec/`replaceTrack` differences. |
| Two devices, same Wi-Fi | Use `http://<your-lan-ip>:3000` on both. The browser needs a secure context for `getUserMedia`, so this only works on `localhost`; for LAN testing use a tunnel (below) or Chrome's `chrome://flags/#unsafely-treat-insecure-origin-as-secure`. |
| Two devices, different networks | The real test. Without TURN this frequently fails by design — see §3. |

`chrome://webrtc-internals` (or `about:webrtc` in Firefox) shows the candidate
pairs: `host`/`srflx` mean a direct path, `relay` means TURN is being used. If
you see candidates but the connection stays `new`/`checking`, the networks
cannot reach each other.

The call panel itself tells you what it knows:

- **"relay starting…"** — the signalling channel has not subscribed yet.
- **"no call relay"** — Supabase is not configured, so nothing can be signalled.
- **a banner naming the failed media path** — both peers are present and
  signalling worked, but ICE could not complete. That is a missing TURN relay,
  not an app bug.

## 2. Check what the deployment is configured with

```bash
curl -s http://localhost:3000/api/ice-servers | jq
```

```json
{
  "iceServers": [
    { "urls": "stun:stun.l.google.com:19302" },
    { "urls": "stun:stun1.l.google.com:19302" }
  ],
  "relay": false,
  "stunCount": 2,
  "turnCount": 0,
  "note": "STUN only: calls connect only when both peers can reach each other directly. Two different mobile carriers will usually fail."
}
```

`relay: false` is not a bug — it is the honest state of a deployment with no
TURN credentials. The same endpoint exists on the Next tier, so this works on
Vercel too.

## 3. Add a TURN relay

### Option A — hosted (fastest)

Create a relay with [Metered](https://www.metered.ca/tools/openrelay/),
Twilio Network Traversal, or Cloudflare Calls, then set:

```bash
NEXT_PUBLIC_TURN_URL=turn:relay.example.com:443?transport=tcp,turn:relay.example.com:3478
NEXT_PUBLIC_TURN_USERNAME=...
NEXT_PUBLIC_TURN_CREDENTIAL=...
```

Restart, and `curl /api/ice-servers` must report `"relay": true`.

> Do not use the old `openrelayproject` public credentials: that public relay
> was shut down in October 2026 and now answers `401`/quota errors.

### Option B — self-hosted coturn

```yaml
# infra/devops/coturn/docker-compose.yml
services:
  coturn:
    image: coturn/coturn:4.6
    restart: unless-stopped
    network_mode: host
    command:
      - --listening-port=3478
      - --tls-listening-port=5349
      - --fingerprint
      # A static user is enough for a single interview platform. Replace both
      # values and put the same pair in NEXT_PUBLIC_TURN_USERNAME/CREDENTIAL.
      - --user=sparkpad:CHANGE_ME_STRONG_SECRET
      - --realm=sparkpad.example.com
      - --no-cli
      - --no-multicast-peers
      # Only relay for your own deployment; an open relay is abused within hours.
      - --denied-peer-ip=0.0.0.0-0.255.255.255
      - --denied-peer-ip=10.0.0.0-10.255.255.255
      - --denied-peer-ip=127.0.0.0-127.255.255.255
      - --denied-peer-ip=192.168.0.0-192.168.255.255
      - --denied-peer-ip=172.16.0.0-172.31.255.255
      # Required for the relay to advertise the right public address behind NAT.
      - --external-ip=YOUR_PUBLIC_IP
      - --min-port=49160
      - --max-port=49200
      - --verbose
```

Open in the firewall: `3478/udp`, `3478/tcp`, `5349/tcp`, `49160-49200/udp`.

Verify the relay answers before blaming the app:

```bash
# Should print a relayed candidate (type relay) if the credentials are right.
turnutils_uclient -u sparkpad -w CHANGE_ME_STRONG_SECRET -p 3478 relay.example.com
```

Then set the three environment variables and reload the room. On Vercel they go
in **Project → Settings → Environment Variables** (all three, for Production and
Preview), followed by a redeploy — `NEXT_PUBLIC_*` is inlined at build time.

## 4. Why a call fails without TURN

WebRTC tries a direct UDP path first. It works when at least one side is
reachable from the other: no NAT, a friendly NAT, or a shared network. It fails
when both sides sit behind "symmetric" NAT — the common case on mobile carriers
and corporate VPNs — because the port each side opened is not the port the
other side can reach.

A relay solves it by giving both sides a rendezvous point they *can* reach. The
media is forwarded, so it costs bandwidth, which is why the credentials are the
scarce resource and the reason `/api/ice-servers` serves them instead of the
bundle.

## 5. What SparkPad guarantees without a relay

Be precise about this, because "calls are broken" and "this network needs a
relay" are different problems:

| Situation | Result |
| --- | --- |
| Same machine, two tabs | works |
| Same Wi-Fi | usually works |
| Different networks, one side with a public address | usually works |
| Two symmetric NATs (two mobile carriers) | **needs TURN** |
| Signalling not configured at all | no peer tile, explicit "no call relay" label |
