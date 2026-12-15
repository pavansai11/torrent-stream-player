# Torrent stream player

A static web page that streams a torrent in the browser while it downloads. Paste a magnet link, an info hash or a `.torrent` URL, or open a `.torrent` file, and the biggest video in it starts playing. Only the file you watch is downloaded.

For a series, the episodes are listed in order, Next and Previous move between them, and the next one starts when an episode ends (sample clips are skipped). Subtitle files (`.srt`, `.vtt`) in the torrent show in a Subtitles menu, and the language you pick carries over to the next episode; you can also load a subtitle file from your device. Separate audio files that belong to an episode, and extra audio tracks the browser can see, show in an Audio menu. Subtitles and extra audio built into an MKV file don't show in browsers; with the helper, use Copy link for VLC.

Built on [WebTorrent](https://github.com/webtorrent/webtorrent) 1.9.7 (MIT, see `LICENSE-webtorrent`), vendored here with its service worker so seeking works natively.

## Limits without the helper

Browsers can only connect to WebRTC peers (other WebTorrent users, or torrents with a web seed). Many ordinary torrents have no such peers and won't load. MP4 and WebM play everywhere; MKV depends on the browser's codecs.

## The helper

`helper.mjs` is one file that runs with Node.js 22 or newer. It joins torrents like a desktop client (TCP peers, DHT, UDP and HTTP trackers), downloads the pieces you're about to watch first, and streams the video to the page over `http://localhost:8888` with seeking. The page finds it on its own; the dot at the top turns green.

```
# Mac or Linux
curl -fsSLO https://pavansai11.github.io/torrent-stream-player/helper.mjs && node helper.mjs

# Windows PowerShell
iwr https://pavansai11.github.io/torrent-stream-player/helper.mjs -OutFile helper.mjs -UseBasicParsing; node helper.mjs
```

On an Android phone without a computer, install the Termux app, run `pkg update -y && pkg install -y nodejs-lts curl ffmpeg`, then the Mac/Linux command above, and open `http://localhost:8888` in Chrome on the phone. iPhones can't run the helper.

If a video plays with no sound, its sound is probably AC3, E-AC3 or DTS, which browsers can't play. Install ffmpeg (`brew install ffmpeg`, `winget install --id Gyan.FFmpeg -e` or `sudo apt install -y ffmpeg`) and restart the helper. It then converts the sound to AAC on the fly (the video is copied, not re-encoded), lists the audio tracks inside the file, and the page shows its own seek bar for these files. Use `--ffmpeg <path>` if ffmpeg isn't on your PATH.

Options: `--lan` (also serve the player to phones and TVs on the same Wi-Fi), `--port 8888`, `--dir <folder>` for downloads (default: a temp folder), `--keep` to keep the data after you stop, `--allow-origin <url>` to let another copy of the page use it.

Downloaded pieces are deleted when you press Stop or close the helper. The helper only accepts requests from this site and from its own address.

The source is in `helper/server.mjs`. To rebuild the one-file version: `npm install`, then `npm run build`.

Only stream content you have the right to watch.

## Hosting

It's plain static files. On GitHub Pages: Settings → Pages → Deploy from a branch → `main` / root.

A magnet link after `#` in the address opens straight away, so you can share links like `https://<site>/#magnet:?xt=...`.
