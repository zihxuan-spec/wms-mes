Vercel redeploy fix v2

Changes:
- react/react-dom pinned to 18.2.0
- vite moved to dependencies so Vercel can always find it
- package-lock.json removed; Vercel will regenerate it
- node engine pinned to 20.x

Vercel settings:
- Framework Preset: Vite
- Root Directory: frontend
- Install Command: npm install
- Build Command: npm run build
- Output Directory: dist
