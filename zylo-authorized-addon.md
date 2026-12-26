# ZYLO authorized addon

Host `zylo-authorized-addon.example.json` at `/manifest.json`, then add that HTTPS URL from ZYLO's Extensions/Add-ons screen. Your server must implement `/stream/movie/tt1234567.json` and `/stream/series/tt1234567:1:1.json` and return a Stremio response such as:

```json
{"streams":[{"name":"My licensed 1080p stream","url":"https://YOUR_DOMAIN.example/media/movie-1080p.m3u8","description":"English 5.1"}]}
```

Use only media you own or have permission to distribute. A manifest cannot create a source by itself; the backend must return a playable HTTPS HLS/MP4 URL for the exact IMDb ID.
