# media.ccc.de Grayjay Plugin

A Grayjay plugin for [media.ccc.de](https://media.ccc.de), the video portal of the Chaos Computer Club.

## Installation

Scan this QR code in Grayjay (Sources > Add Source > QR):

![Install QR Code](install-qr.png)

Or add a new source manually with this URL:

```
https://raw.githubusercontent.com/PixelMelt/grayjay-source-ccc/master/MediaCCCConfig.json
```

## Features

- Home feed with pagination into the full 15,000+ event archive
- Live streams on the home page while a conference is streaming
- Full-text search across all events
- Conferences as channels, with conference search and per-conference filtering
- Video recommendations from the same conference, related talks first
- Multi-quality video (H.264, VP9, AV1)
- SRT and VTT subtitles with language labels
- Multi-language recordings, with a language filter for the home feed
- Preview thumbnails while seeking
- Rich descriptions with speakers, tags, and event page links
- Bitrate estimation from file size metadata

## Settings

- Preferred Language (home feed): All Languages (default), English, Deutsch, or Français
- Home Page Videos: Most Recent (default) or Random
- Audio Only: off (default) or on, to play MP3/Opus recordings instead of video

## Development

Start any HTTP server in this directory:

```shell
python -m http.server
```

Then open Grayjay, install a new source, and paste:

```
http://localhost:8000/MediaCCCConfig.dev.json
```

Use the DevServer (Settings > Developer Settings > Start Server) at
`http://<phone-ip>:11337/dev` for interactive testing of individual methods.

## API Reference

This plugin uses the [media.ccc.de public API](https://api.media.ccc.de):

- `GET /events/recent?page=N` -- Home feed (most recent)
- `GET /events?page=N` -- Home feed (random)
- `GET /events/search?q=...` -- Search
- `GET /events/{guid-or-slug}` -- Video detail
- `GET https://streaming.media.ccc.de/streams/v2.json` -- Live streams
- `GET /conferences` -- Conference listing
- `GET /conferences/{acronym}` -- Conference detail, events list and recommendations

## Attributions

Forked from the original [media.ccc.de Grayjay plugin][original-repo] by
OnlinePersona, hosted on Radicle. Thank you for the foundation!

That project was itself based on the official Grayjay plugin for [TED Talks].

[original-repo]: https://app.radicle.xyz/nodes/seed.radicle.garden/rad:zWzu5sgdan7wuErGDRz1u4JTFEF7
[TED Talks]: https://gitlab.futo.org/videostreaming/plugins/tedtalks
