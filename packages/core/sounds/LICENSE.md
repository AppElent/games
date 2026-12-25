# Sound effects licence

The MP3 files in this folder are original work: `scripts/generate-sounds.mjs`
synthesizes every one of them from sine waves and seeded noise, with no
recorded or third-party material. They are dedicated to the public domain under
[CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/).

To change a sound, edit its synthesis in that script and run
`node scripts/generate-sounds.mjs` (needs ffmpeg with libmp3lame). It rewrites
the files and [LOUDNESS.md](LOUDNESS.md).
