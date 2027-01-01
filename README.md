# GlassEncode

A local video compressor for Windows 10/11, built with Tauri 2, Rust, React and FFmpeg.
Early version: expect bugs.

## Features
- H.264 and H.265 encoding with CRF, speed preset and resolution control
- Encoding queue, history and presets
- CRF search with ab-av1, VMAF score and before/after frame comparison
- Experimental scene-based mode with Av1an
- Several themes, English and Persian (RTL)

## Requirements
- FFmpeg and FFprobe in PATH: `winget install --id Gyan.FFmpeg -e`
- Optional: ab-av1 (CRF search); Av1an, VapourSynth and x264 (scene mode)

## Build
Needs Node.js, Rust and the Visual Studio C++ Build Tools.

    npm install
    npm run tauri dev
    npm run tauri build
