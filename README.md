<div align="center">
<img width="1200" height="475" alt="GHBanner" src="https://ai.google.dev/static/site-assets/images/share-ais-513315318.png" />
</div>

# Run and deploy your AI Studio app

This contains everything you need to run your app locally.

View your app in AI Studio: https://ai.studio/apps/8d4329bc-cebb-4fef-9732-76b2d922ca24

## Run Locally

**Prerequisites:**  Node.js


1. Install dependencies:
   `npm install`
2. Set the `GEMINI_API_KEY` in [.env.local](.env.local) to your Gemini API key
3. Run the app:
   `npm run dev`

## DWG Import

DWG upload uses the locally installed ODA File Converter. Set `ODA_FILE_CONVERTER_PATH` to the converter executable before starting the server. For example, in PowerShell:

```powershell
$env:ODA_FILE_CONVERTER_PATH = 'C:\Program Files\ODA\ODAFileConverter\ODAFileConverter.exe'
npm run dev
```

The server converts each uploaded DWG to ACAD2018 DXF in a temporary directory, returns the DXF text, and the browser passes it through the same CAD parser used for DXF uploads. ODA File Converter is a separate install and is not bundled with this project.

## Deploy to Render

The `render.yaml` Blueprint deploys the frontend and Express API together as one Node web service. In Render, create a new **Blueprint** from this GitHub repository and select the `main` branch. Render will build the Vite app, start the Express server, and provide a public `onrender.com` URL when deployment is ready.

The free service uses an ephemeral filesystem. User registrations and project changes written by the server can be lost when the service restarts or redeploys. Use a persistent disk or move application data to a managed database before relying on this deployment for durable or production data. DWG conversion also requires ODA File Converter, which is not included in the hosted service.
