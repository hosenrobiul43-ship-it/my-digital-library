# Study Assistant Worker

Separate Cloudflare Worker (do NOT touch mdl-download). Name: `study-assistant`
Expected URL: https://study-assistant.hosenrobiul43.workers.dev

## Deploy (Cloudflare dashboard, Continue with Google)
1. dash.cloudflare.com → Workers & Pages → Create → Create Worker
2. Name: `study-assistant` → Deploy (hello world first is fine)
3. Edit code → delete all → paste `worker.js` → Deploy
4. Worker → Settings → Variables and Secrets → Add → type **Secret**
   - Name: `GEMINI_API_KEY`
   - Value: free key from Google AI Studio (aistudio.google.com/apikey)
   - Save/Deploy. Never paste the key in chat or site code.
5. Test: open https://study-assistant.hosenrobiul43.workers.dev/
   → should show `{"ok":true,"service":"Study Assistant","configured":true}`
6. Then ask a question on the site Study Assistant page.

Free tier only: Workers free plan + Gemini free-tier key, no billing.
Deploy: Cloudflare Workers Builds from this folder (Workers AI binding, free tier).
Builds connected to main.
