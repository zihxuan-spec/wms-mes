Vercel redeploy fix

This package is cleaned for redeploy.

What was fixed:
1. Removed frontend/node_modules from source package
2. Removed frontend/dist from source package
3. Added .gitignore files so these folders are not committed again
4. Added Node engine hint (20.x) in frontend/package.json

Recommended Vercel settings:
- Framework Preset: Vite
- Root Directory: frontend
- Build Command: npm run build
- Output Directory: dist

Environment Variables:
- VITE_SUPABASE_URL
- VITE_SUPABASE_ANON_KEY

Suggested restart process:
1. Create a brand new GitHub repo
2. Upload contents of this cleaned package
3. Import repo into Vercel
4. Set Root Directory to frontend
5. Add environment variables
6. Deploy without cache if redeploying an existing Vercel project
