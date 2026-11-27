# Polaris Mobile 📱

> React Native (Expo) companion app for the Polaris Life OS — same UI style, focus mode, and activity tracking as the web app.

## Stack

| Tech | Purpose |
|------|---------|
| **Expo SDK 51** | Build & deployment |
| **Expo Router v3** | File-based navigation |
| **React Native** | Cross-platform UI |
| **TypeScript** | Type safety |
| **Expo SecureStore** | JWT storage |
| **Expo Haptics** | Tactile feedback |
| **Axios** | HTTP client |
| **react-native-svg** | Circular timer ring |

## Project Structure

```
mobile/
├── app/                        # Expo Router pages
│   ├── _layout.tsx             # Root layout (fonts, auth provider)
│   ├── index.tsx               # Auth redirect
│   ├── auth/
│   │   └── login.tsx           # Login / Register
│   └── (tabs)/
│       ├── _layout.tsx         # Tab bar (Focus / Activity / Analytics / Profile)
│       ├── index.tsx           → Focus screen
│       ├── activity.tsx        → Activity tracking screen
│       ├── analytics.tsx       → Analytics + heatmap screen
│       └── profile.tsx         → Profile + logout
│
└── src/
    ├── theme/index.ts          # Design tokens (colors, type, spacing, radii)
    ├── api/index.ts            # Axios client + all API calls
    ├── types/index.ts          # TypeScript interfaces
    ├── context/AuthContext.tsx # JWT auth state
    ├── components/
    │   ├── PolarisText.tsx     # Typography component (Outfit font)
    │   ├── PolarisCard.tsx     # Dark glass card
    │   └── StatCard.tsx        # Metric tile
    └── screens/
        ├── focus/FocusScreen.tsx       ⏱  Pomodoro timer + blocking
        ├── activity/ActivityScreen.tsx 📊  Productivity tracking
        ├── analytics/AnalyticsScreen.tsx 🔥 XP, heatmap, streak
        └── auth/LoginScreen.tsx         🔐  Sign in / register
```

## Features

### ⏱ Focus Screen
- Animated SVG circular progress ring
- 4 presets: **25m** Sprint · **50m** Deep Work · **90m** Ultra Focus · **5m** Break  
- Calls `POST /api/productivity/focus-session/start` on start → activates blocking
- Calls `POST /api/productivity/focus-session/stop` on pause/complete
- Haptic feedback on start, complete
- Session counter, blocking status badge

### 📊 Activity Screen
- 7 / 14 / 30 / 60 day selector
- 4 stat cards: Aggregate Velocity · Peak Performance · Neural Momentum · Resonance
- Bar chart visualization of productivity scores
- Web domain activity breakdown with mini bars
- Desktop app activity breakdown
- Detailed log table (last 10 days)
- Pull-to-refresh

### 🔥 Analytics Screen
- XP total, level, rank (with rank color)
- XP progress bar
- **Focus Heatmap** — 26-week grid (green scale)
- Streak data: current · longest · total active days
- Weekly report with week-over-week % change
- Top topics this week
- XP earn/avoid guide

### 👤 Profile Screen
- Username + email display
- Role badge
- Member since date
- Backend connection config hint
- Sign out

## Setup

### 1. Prerequisites
```bash
node >= 18
npm install -g expo-cli eas-cli
```

### 2. Install dependencies
```bash
cd mobile
npm install
```

### 3. Configure backend URL

Edit `src/api/index.ts`:

```ts
// Android emulator → your machine's localhost
export const API_BASE = 'http://10.0.2.2:8000/api';

// Real Android/iOS device → your LAN IP
// export const API_BASE = 'http://192.168.1.xxx:8000/api';

// iOS simulator → localhost
// export const API_BASE = 'http://localhost:8000/api';
```

Make sure the Polaris backend is running:
```bash
cd ../backend
uvicorn app.main:app --host 0.0.0.0 --port 8000 --reload
```

### 4. Run

```bash
# Start Expo dev server
npx expo start

# Press 'a' for Android emulator
# Press 'i' for iOS simulator
# Scan QR with Expo Go app on physical device
```

## Design Tokens

The app replicates the web app's design system exactly:

| Token | Value |
|-------|-------|
| Background | `#000000` |
| Card | `#111111` |
| Text | `#ffffff` |
| Text muted | `#a1a1aa` |
| Border | `rgba(255,255,255,0.08)` |
| Font | **Outfit** (300 → 800) |
| Radius (card) | 24px |

## Building for Production

```bash
# Configure EAS
eas build:configure

# Build Android APK
eas build --platform android --profile preview

# Build iOS IPA (requires Apple account)
eas build --platform ios --profile preview
```
