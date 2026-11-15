# YTDEV

Pull any link from the open web — from your terminal.

`ytdev` is a command line front end that puts sane, Apple-safe defaults on top of
[yt-dlp](https://github.com/yt-dlp/yt-dlp): H.264 + AAC in mp4, correct filenames,
one command per job.

**Developed by Samir Puri · [samirpuri.com.np](https://samirpuri.com.np)**

## Install

```bash
pipx install ./cli        # isolated, puts `ytdev` on your PATH
# or
pip install --user ./cli
```

ffmpeg is needed to merge separate video and audio tracks:

```bash
brew install ffmpeg            # macOS
sudo apt install -y ffmpeg     # Debian / Ubuntu
winget install Gyan.FFmpeg     # Windows
```

Check it:

```bash
ytdev              # opens the app
ytdev --version    # version + credit line
ytdev --about      # credits, engine version, ffmpeg path
```

## Open the app

```bash
ytdev
```

No arguments, no flags — it opens an interactive session:

```
  paste a link (or several, separated by spaces)
  › https://…  https://…

  ✓ Me at the zoo                          0:19 · jawed

  choose a quality
   1  best available · 240p
   2  240p   ~423 KB video
   3  144p   ~191 KB video
   4  audio only · mp3   ~302 KB
   0  back
  › 2

  ✓ saved  Me at the zoo [jNQXAC9IVRw].mp4  ·  727 KB

  what next?
   1  another link
   2  same link, different quality
   3  open the folder
   4  quit
```

Paste several links at once and the same quality is applied to all of them.
Bad links are reported and skipped instead of ending the session.

## Use it one-shot

```bash
ytdev "https://www.youtube.com/watch?v=…"      # best mp4 that plays everywhere
ytdev -q 720 "URL"                             # cap the resolution
ytdev -a "URL"                                 # audio only → mp3
ytdev --list "URL"                             # what the source actually serves
ytdev -p "PLAYLIST_URL"                        # the whole playlist
ytdev -s "URL"                                 # plus subtitles
ytdev -c chrome "URL"                          # when a site demands a login
ytdev -P ~/Downloads "URL"                     # choose the output folder
```

| flag | meaning |
|---|---|
| `-q 2160/1440/1080/720/480/360` | resolution cap |
| `-a` | audio only, mp3 at best bitrate |
| `--format` | raw yt-dlp selector, overrides `-q` |
| `-o`, `-P` | filename template, output directory |
| `-p`, `-s` | playlist, subtitles |
| `-c BROWSER` | cookies from chrome / safari / firefox |
| `--list` | list formats and exit |
| `--app` | open the interactive app |
| `--about` | credits |

Default filename: `%(title)s [%(id)s].%(ext)s`.

## Why not just call yt-dlp

You can — `ytdev` prints the command it runs if you ask for `-v`. The point is that
the defaults are already right: VP9/AV1 inside mp4 opens but plays audio-only on
macOS and iOS, playlists do not surprise you, and the error messages tell you what
to do instead of dumping a stack trace.

## Licence

MIT. yt-dlp is a separate project by its own authors and is used here as the
extraction engine, with thanks.
