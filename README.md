# Torrent stream player

A static web page that streams a torrent in the browser while it downloads. Paste a magnet link, an info hash or a `.torrent` URL, or open a `.torrent` file, and the biggest video in it starts playing. Only the file you watch is downloaded.

Built on [WebTorrent](https://github.com/webtorrent/webtorrent) 1.9.7 (MIT, see `LICENSE-webtorrent`), vendored here with its service worker so seeking works natively.

## Limits

Browsers can only connect to WebRTC peers (other WebTorrent users, or torrents with a web seed). Many ordinary torrents have no such peers and won't load. MP4 and WebM play everywhere; MKV depends on the browser's codecs.

Only stream content you have the right to watch.

## Hosting

It's plain static files. On GitHub Pages: Settings → Pages → Deploy from a branch → `main` / root.

A magnet link after `#` in the address opens straight away, so you can share links like `https://<site>/#magnet:?xt=...`.
