# MotoGP Cafe

**MotoGP Cafe** is a browser-based 3D MotoGP motorcycle racing simulator running a **500 Hz single-track motorcycle physics solver** with Three.js WebGL2 rendering, real-time rider weight transfer, lean-coupled tyre temperatures, suspension dive/squat, and crash dynamics.

---

## Featured Motorcycles

| Bike | Power / Redline | Mass | Character |
| :--- | :--- | :--- | :--- |
| **BMW S1000RR MotoGP** | 201 kW (270 hp) · 16,500 rpm | 232 kg | Full-fairing MotoGP prototype, up to 58° lean, ~323 km/h top pace |
| **Kawasaki Ninja ZX-10R** | 168 kW (226 hp) · 15,600 rpm | 236 kg | Superbike spec with planted chassis balance, up to 56° lean |
| **Yamaha MT-09 SP** | 92 kW (124 hp) · 11,800 rpm | 215 kg | Nimble naked CP3 triple with wider bar leverage, up to 52° lean |

---

## Key Motorcycle Physics Systems

- **500 Hz Single-Track Solver (`MotoGpDynamics`):** Speed-split upright fork steering (`< ~20 km/h`) blending into countersteer-initiated lean control, 2nd-order roll inertia with gyroscopic stability, rake/trail self-centering corner-exit recovery, and wheelie/stoppie pitch physics.
- **Toroidal Tyre & Suspension Model (`VehiclePhysics`):** Non-BBW hydraulic braking (`80/20` front bias), asymmetric rebound > compression damping, toroidal camber thrust, lean-angle grip rolloff, Kamm-circle traction limits, and independent Front/Rear I/M/O tyre temperatures coupled to grip.
- **Collision & Crash Handling:** Motorcycle-sized collision box (`1.06 m × 0.36 m`), proportional wall damage, wet/over-lean `lowside`, `highside`, and `wall` crashes with tarmac slide drag and timed track recovery.
- **3D Bike Rig & Rider Animation (`motogp-bike-model.ts`):** Hang-off hip shift, inside knee extension, aero tuck, braking sit-up, fork compression pitch, and live countersteering handlebars.

---

## Gameplay & Features

- **500 Hz fixed-step physics** with four 2 kHz sub-steps and delta-time independence.
- **Single-track motorcycle handling**: countersteering, speed-dependent stability, speed/radius-driven lean angle, weight transfer under acceleration/braking, and rider lean posture.
- **3D Bike & Rider Showcase**: interactive 360-degree garage preview with bike selection, colour liveries, and rider model integration (`public/bikes/`).
- **Multi-circuit racing**: bundled local tracks in `public/tracks/`, AI opponents, lap timing/sectors, weather & time-of-day lighting, cockpit/chase/TV cameras, replay, and local multiplayer/time trials.
- **Hardware support**: keyboard, gamepad (with rumble / DualSense support), touch controls, and optional WebHID wheel/telemetry output.

---

## Controls

| Input | Action |
| :-- | :-- |
| `W` / `↑` · `S` / `↓` | Throttle · brake (ramped like a pedal) |
| `F` · `G` | Half throttle · half brake |
| `A` / `D` or `←` / `→` | Steer (speed-sensitive on keyboard) |
| `E` / `Q` · `N` | Upshift / downshift · neutral |
| `Space` / `Shift` / `B` | Boost (hold / latch); overrides ERS cuts any time |
| `Z` | 2026 Overtake Mode toggle (in races, once earned within `1 s`) |
| `X` | Active aero (Z-mode / X-mode) or DRS |
| `\` | Pit speed limiter |
| `U` · `Y` | Headlights toggle · flash |
| `C` | Cycle driving cameras |
| `F7` | Free camera (`WASD` fly · `Q`/`E` height · drag look · scroll speed · `R` reset) |
| `F8` | Trackside TV cameras |
| `T` | Instant replay |
| `O` · `I` / `Insert` | Multi-function display (MFD) toggle · next MFD tab |
| `H` · `J` | Toggle HUD · toggle lap board |
| `R` | Racing and braking line |
| `P` | Racing-line autopilot |
| `V` | 1:1 mouse steering |
| `M` · `K` | Mute · skip music track |
| `Backspace` | Restart: from a flying lap outside a race, or the AI race from the start |
| `L` | Restart the lap from a flying start (outside a race) |
| `Esc` | Pause menu |
| **Gamepad** (GT style) | Left stick steer · `RT` / `R2` throttle · `LT` / `L2` brake · `A` / `✕` gear up · `X` / `□` gear down · `R3` boost · `L3` headlights (tap flash / hold toggle) · D-pad MFD |

Every binding can be changed under **Controls**.

---

## Development

```bash
npm install
npm run dev              # dev server at http://localhost:3000
npm run build            # static export into ./out
node server.mjs          # serve built ./out locally
```

| Script | What it does |
| :-- | :-- |
| `npm run typecheck` | `tsc --noEmit` over the whole project |
| `npm run verify` | Run verification suites (`scripts/verify/verify-*.ts`) |
| `npm run race:headless` | Run headless simulation without rendering |

Tech stack: **Next.js 16** (static export), **React 19**, **Three.js** (WebGL2, AgX tone mapping, PBR), **Web Audio API**, **WebRTC**, **WebHID**, and **Tailwind CSS 4**.

## License & Attribution

- Source code is licensed under [GNU Affero General Public License v3.0](LICENSE) (AGPL-3.0-or-later).
- Built upon open-source simulation foundations and assets credited in [CREDITS.md](CREDITS.md) and [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
- Custom 3D motorcycle and rider assets live in `public/bikes/`.
