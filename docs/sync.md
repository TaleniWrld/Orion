# Private sync

## Use an existing drive

1. Start on the device holding your coursework. Export a backup from Settings on each device before pairing.
2. In the Mac app, Windows version or a browser with folder access, open **Settings → Cloud sync → Choose synced folder**. Pick a new private folder inside iCloud Drive, Google Drive, OneDrive or Proton Drive. Choose **Save and connect**. Keep the folder available offline if your provider offers that option.
3. Wait for your drive app to finish and check that **Orion.sync.zip** is visible on the other device. Select the same folder there. Choose **Use cloud copy** and confirm replacement. If the folder appears empty, cancel and wait.
4. Changes are checked shortly after edits, on focus and every 45 seconds while the dashboard is visible and no dialog is open. Choose **Sync now** before switching devices and wait for the drive app to finish uploading and downloading. If a browser asks for permission again, use **Sync now** to grant it.

Existing folders can keep **Studyhall.sync.zip**. If both filenames exist, Orion stops until you save copies elsewhere and leave one archive in the folder. The Windows offline file supports folder sync. For server sync, open the website hosted by your server.

Orion reads and writes a single ZIP up to 64 MiB. The drive app handles transfers. Orion cannot verify that a provider has finished syncing. Avoid simultaneous edits and editing on multiple offline devices. A provider can create conflicting copies or replace a file before Orion sees both edits. If Orion detects a conflict, save separate backups before choosing which entire workspace to keep. There is no automatic merge.

Keep the folder private. The ZIP contains grades, contacts and resources with no additional password. Disconnect removes the link on that device and leaves the ZIP intact. A successful local save does not verify a cloud upload.

On an iPhone or another device without folder access, open **Settings → Restore** and choose the ZIP in Files. To return changes, **Export backup** to a separate file and restore it on the linked device. Leave the synced ZIP alone. For automatic updates across those devices, use the server option below on both devices.

## Optional private server

Use one instance for one student. Anyone with the key can read and replace the entire workspace. Trust the host with the data. The server stores a single unencrypted snapshot on disk. It has no account recovery or change history. Keep private backups. The server never needs a student portal login.

## Host with Docker Compose

1. Point a domain at your server. Give the server persistent storage, install Docker with Compose and allow incoming connections on ports 80 and 443. Keep the internal app port private.
2. In the unpacked source directory, create a private .env file with STUDYHALL_DOMAIN set to the hostname only and STUDYHALL_TOKEN set to a random 32–128 character base64url key. For a new installation you can generate a fresh file with the commands below. Store the key privately. Keep .env out of Git.
3. Start the stack. Caddy fronts the app and sync API over HTTPS. Keep the workspace volume when updating the container. Run only one server process per volume.

```sh
umask 077
test -e .env || node --input-type=module -e 'import {randomBytes} from "node:crypto"; console.log("STUDYHALL_DOMAIN=study.example.org\\nSTUDYHALL_TOKEN="+randomBytes(32).toString("base64url"))' > .env
# Edit the placeholder domain in .env first
docker compose up -d --build
```

## Pair devices

Open Settings → Export backup on both devices first. Start on the device with your school data. In Settings → Cloud sync → Use a private server, enter your server origin and key. Select Check server and confirm the initial upload. On your phone, open the HTTPS site served by that same instance and connect using the same key. Choose Use cloud copy and confirm. A separate static deployment has a different origin. Use the bundled site or Mac app with this server.

While a linked app is open, changes are checked after a short delay, on focus and periodically. Use Sync now before switching devices. Offline changes stay local. If both copies change, the app pauses automatic updates until you choose which version to keep. The losing copy is replaced completely. Disconnect does not remove the server copy. To revoke a lost device, rotate STUDYHALL_TOKEN and recreate the server container.

Cloud sync covers the full academic backup including resources up to 64 MiB. Notification permission, active timers, theme and connection key stay device-local. Local backups remain usable without a server.

## Local test

After npm run build, set STUDYHALL_TOKEN and run npm run sync. Open http://127.0.0.1:8787/ in two separate browser profiles. Use synthetic data. By default, the development server stores state under .studyhall-data in the working directory.
