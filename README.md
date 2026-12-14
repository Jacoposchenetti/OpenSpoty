# OpenSpoty

**Free music streaming, built for musicians.** OpenSpoty lets you stream music for free and turn tracks into a practice space: load chords, follow synchronized lyrics, and control vocals and individual instruments independently. Available for Android, Windows and Linux.

> **Streaming, clearly explained:** OpenSpoty has no subscription fee. Music audio playback is provided through YouTube; Spotify is used for catalog metadata and artwork, not as the audio source. Availability and advertising depend on the source services. Use the integrations in line with their terms.

> **Languages:** The app interface is available in Italian and English. On first launch it follows the device language (Italian for Italian devices, English otherwise); you can change it from the in-app selector. Song titles, artist names, lyrics, transcripts, and user-created names remain in their source language. Other device languages currently use English.

[Leggi in italiano](README.it.md)

## Music streaming for free

Search for music, play it through YouTube, and organize your library with playlists and favorites. You can also import public Spotify playlists and albums; Spotify provides metadata and artwork while playback audio comes from YouTube.

<p align="center"><a href="screenshots/library-en.png"><img src="screenshots/library-en.png" width="120" alt="OpenSpoty music library"></a> <a href="screenshots/search-en.jpg"><img src="screenshots/search-en.jpg" width="120" alt="OpenSpoty search and recommendations"></a></p>
<p align="center"><sub>Library</sub> <sub>Search</sub></p>

## Practice with the parts you need

OpenSpoty is designed for musicians as well as listeners. In Play Along, adjust the volume of vocals, drums, bass, guitar, piano, and other stems independently; mute or solo parts to focus on what you are practicing. Load chords and synchronized lyrics, edit chord positions, and change pitch or playback speed. BPM detection, count-in, and A–B looping help with focused practice.

<p align="center"><a href="screenshots/playalong-full-en.jpg"><img src="screenshots/playalong-full-en.jpg" width="120" alt="Play Along controls and synchronized lyrics"></a> <a href="screenshots/player-en.jpg"><img src="screenshots/player-en.jpg" width="120" alt="Player controls and queue"></a></p>
<p align="center"><sub>Play Along</sub> <sub>Player</sub></p>

*Play Along with English controls and synchronized lyrics.*

## More music tools

- **Tuner:** guitar, bass, and ukulele tuning, with automatic listening or manual string selection.
- **Music alarms and sleep timer:** wake up to a track or set playback to stop after a chosen time.
- **Song identification:** identify a song from nearby audio and revisit recent results.
- **Library extras:** notes, podcasts, offline downloads, and phone–PC synchronization on the same local network.

<p align="center"><a href="screenshots/tuner-en.jpg"><img src="screenshots/tuner-en.jpg" width="120" alt="Guitar tuner with standard tuning and live pitch feedback"></a> <a href="screenshots/alarms-en.jpg"><img src="screenshots/alarms-en.jpg" width="120" alt="Sleep timer and music alarms"></a> <a href="screenshots/identify-en.jpg"><img src="screenshots/identify-en.jpg" width="120" alt="Song identification and recent results"></a></p>
<p align="center"><sub>Tuner</sub> <sub>Alarms and timer</sub> <sub>Song identification</sub></p>

*Alarm titles and selected tracks are user-provided content and can remain in their original language.*

## Download and install

Download the Android APK, the Windows package or the Linux package from [GitHub Releases](https://github.com/Jacoposchenetti/OpenSpoty/releases).

- **Android:** download the APK and open it on your phone. If prompted, allow installation from that source. The current v1.12.0 APK is a debug-signed tester build; updates must use the same signing key. OpenSpoty is distributed outside Google Play.
- **Windows:** download and extract `OpenSpoty-Windows.zip`, then run `OpenSpoty.exe`. Windows may ask you to confirm the first launch because the app is not signed with a commercial certificate.
- **Linux (x86_64):** download `OpenSpoty-Linux.tar.gz`, extract it (`tar xzf OpenSpoty-Linux.tar.gz -C ~`) and run `~/OpenSpoty/openspoty`. It opens in a window of its own with Chrome, Chromium, Brave or Edge (otherwise in your default browser) and adds itself to the applications menu.

To sync phone and PC, open the sync screen in the PC app to view its HTTPS address, 12-digit PIN, and SHA-256 certificate fingerprint. Enter these on the phone while both devices are on the same local network. Compare the fingerprint shown on the PC before pairing; OpenSpoty pins that certificate for encrypted transfers.

## How it works

OpenSpoty is built with React and Capacitor. Audio separation uses [StemKit](https://github.com/danielravina/stemkit) and Meta's six-stem HT-Demucs model. Separated stems are stored as lossless FLAC; the original track is not recompressed. Chords are inferred on-device, and pitch and speed changes use Signalsmith Stretch. Lyrics are provided by LRCLIB. Guitar chord shapes come from [chords-db](https://github.com/tombatossals/chords-db) (MIT, © 2016 David Rubert), completed by shapes worked out in the app.

## Feedback

Trying the app? Please share what worked and what did not. For a bug report, include your device/OS, selected app language, steps to reproduce, and expected result in an [issue](https://github.com/Jacoposchenetti/OpenSpoty/issues). Feedback on translations and musician workflows is especially welcome. Avoid posting private or copyrighted media.

## Build from source

Ready-made packages for Android, Windows and Linux are attached to every [release](https://github.com/Jacoposchenetti/OpenSpoty/releases/latest): building is only needed to change the code.

**Linux:** you need Node.js 20+ with npm, a JDK from 21 to 27 (any of them: Gradle downloads Java 21 for the engine by itself), `curl`, `tar` and `xz`. Then:

```bash
bash tools/linux/build.sh
```

It runs the three steps in order: the web app (`cd app && npm ci && npx vite build`), the engine (`cd pc-engine && ./gradlew installDist`), and the package (`tools/linux/package.sh`), and leaves `dist-linux/OpenSpoty-Linux.tar.gz`. The same scripts build and test the release package on GitHub Actions (`.github/workflows/linux.yml`).

**Windows:** run `bash tools/pc/package.sh` from Git Bash after building the app and the engine the same way. For Android development, open `app/` in Android Studio and use the Capacitor/Android toolchain. See the scripts under `tools/` for deployment details.

## License

OpenSpoty source code is licensed under [GPL-3.0](LICENSE), so it can be copied and modified under that license. The OpenSpoty name, logo, and app icon are project branding and are not granted for reuse by the code license; see the [branding policy](BRANDING.md). Third-party components and media remain under their respective licenses and rights.
