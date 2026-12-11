# Chryspar Mobile (Flutter Cashier Client)

Offline-first Flutter cashier app backed by Drift (SQLite). `.dockerignore` excludes this directory from web container builds (ADR-013).

## Toolchain on this machine

- Flutter SDK: `/mnt/data_ntfs/flutter` (Flutter 3.47.9 / Dart 3.13.7)
- Add to `PATH`: `export PATH="/mnt/data_ntfs/flutter/bin:$PATH"`
- Linux desktop toolchain (`clang`, `cmake`, `ninja`, GTK) and display `:0` are ready.

> The `jni` plugin links `libjvm.so`, so point `JAVA_HOME` to a real JDK.
> Run `flutter clean` once if a build cached a stale JDK path.

## Run on Linux desktop

```bash
export JAVA_HOME=/usr/lib/jvm/java-27-openjdk
export PATH="$JAVA_HOME/bin:/mnt/data_ntfs/flutter/bin:$PATH"
cd mobile
flutter pub get
flutter run -d linux
```

Release build:

```bash
flutter build linux --release
# binary: build/linux/x64/release/bundle/chryspar_mobile
```

If the window stays hidden or logs `Failed to create OpenGL context: No available configurations for the given pixel format`, force X11 and software rendering:

```bash
GDK_BACKEND=x11 LIBGL_ALWAYS_SOFTWARE=1 flutter run -d linux
```

Non-graphical agent sessions lack a hardware EGL config. A normal GNOME Terminal runs with hardware rendering.

## Other targets

- **Web**: `lib/data/local/database.dart` uses `drift/native` (`NativeDatabase`), so web builds require a web Drift backend.
- **Android**: Needs JDK 17+ plus `lib/firebase_options.dart` and `android/app/google-services.json`. Without those files, `main()` catches the Firebase init failure and runs offline/PIN-only.

## Dependency note

`pubspec.yaml` pins `flutter_secure_storage` to `^10.3.4` so it works alongside `share_plus 10.x` (newer versions pull incompatible `win32` constraints). Upgrading `share_plus` to 13.x requires updating `Share.shareXFiles(...)` in `lib/services/receipt_service.dart` to `SharePlus.instance.share(ShareParams(...))`.
