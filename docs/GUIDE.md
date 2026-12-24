# AssetFlow Guide

Details that do not fit in the [README](../README.md).

## Scanning on a Real Phone

Browsers only allow the camera on `localhost` or a secure (https) address. Typing a tag always works. To try the camera on a phone, start the API as usual and pick one:

**Any phone on the same Wi-Fi**

```bash
cd client
npm run dev:phone
```

Open the `Network` address it prints, for example `https://192.168.1.20:5173`. The certificate is made on your computer, so the phone shows a warning once: choose to continue. If the page does not open, allow Node.js through your computer's firewall for private networks.

**Android with a USB cable**

1. Turn on USB debugging on the phone and connect it.
2. Run `npm run dev`, then open `chrome://inspect` in Chrome on the computer and choose **Port forwarding**. Add `5173` to `localhost:5173`, and `5000` to `localhost:5000`.
3. Open `http://localhost:5173` in Chrome on the phone.

Print a label from an asset's page, or show its QR code on another screen. A deployed AssetFlow needs https for scanning.

## How the Health Score Works

Every asset starts at 100. The rules are in one function, `server/src/services/assetHealth.js`.

| Fact | Points taken off |
|---|---|
| Age | None for the first half of its expected life, 30 at the end of it, 40 at most |
| Condition | Fair 10, Poor 25, Damaged 35 |
| Problems reported in the last 12 months | 6 each, 24 at most |
| Critical problems in the last 6 months | 10 more each, 20 at most |
| Warranty has ended | 5 |

| Score | Suggestion |
|---|---|
| 75 to 100 | Healthy |
| 50 to 74 | Watch |
| 30 to 49 | Plan replacement |
| 0 to 29 | Replace |

A fact that is not recorded takes nothing off, and is listed as missing. Declined problems and planned services do not count. Lost, retired and disposed assets have no score.

## A Year of Demo Data

To see the reports with something in them, add about 150 assets, 40 people, 6 departments and 12 months of allocations, bookings, repairs and audits, with planned services, two kits and one person leaving:

```bash
cd server
npm run db:seed        # first, if you have not run it yet
npm run db:seed:demo
```

It never runs by itself and refuses to run when `NODE_ENV` is `production`, unless `DEMO_PASSWORD` gives the sample accounts a private password. Running it again moves the dates up to today and replaces everything recorded against the demo assets, rooms and audits. Your own assets, people and rooms are left alone. Demo people sign in with `Employee1234#`, for example `ananya.iyer@example.com`.

## Password Resets

A reset link works once, expires after 30 minutes and signs out every other session. AssetFlow does not send email yet. In development the link is printed in the API terminal. In production no link is delivered, so connect an email service before relying on it.
