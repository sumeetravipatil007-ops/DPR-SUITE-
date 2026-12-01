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

### Keep project data between restarts

Without `DATABASE_URL`, the server continues to use local JSON files. Render's free web service has an ephemeral filesystem, so use a PostgreSQL database for persistent project and account data.

1. Create a Supabase project on the Free plan. Choose a region near the Render service and save the database password securely.
2. In Supabase, open **Connect** and choose the **Session pooler** connection string. Replace its password placeholder with the password you saved.
3. In Render, open the `dpr-suite` web service, then **Environment**. Add `DATABASE_URL` with the full pooler connection string as its value, and save the changes.
4. Wait for Render to redeploy. On startup, the app creates its state table and imports `data/projects.json` and `data/users.json` only if those keys are not already in the database.
5. Open `/api/health` on the deployed site. The response should show `"storage":"postgresql"`.

Treat `DATABASE_URL` as a password: enter it only in Render's environment settings, never commit it or send it in chat. Supabase Free currently includes 500 MB per project and pauses projects after a week of inactivity; resume a paused project from Supabase. Check its current limits before using this for important site records. Back up the database regularly. The initial import uses the JSON files in the deployed GitHub revision; changes that were lost from Render's temporary filesystem cannot be recovered by this import and may need to be re-entered.

DWG conversion also requires ODA File Converter, which is not included in the hosted service.

### Project Store

The **Store** workspace tracks materials and equipment separately for each project. Add materials with a stock unit and reorder threshold, then record each delivery in **Incoming** with its quantity, date, make/manufacturer, supplier, and challan or invoice reference. The **List of materials** tab sorts the project's materials A to Z; select a material to see its delivery ledger with make/company, received date, delivery quantity, previous cumulative received quantity, and new cumulative received quantity. The current balance is calculated as received quantity minus usage derived from saved DPR records.

In **DPR usage rates**, configure a material consumption rate for a DPR activity and quantity unit, with an effective date. For example, configure the number of blocks used per m³ of Brickwork using the selected block size and mortar allowance. Matching DPR entries calculate consumption automatically; when DPR quantities are edited, the balance recalculates. Low and negative stock is flagged but does not prevent engineers from recording work. Review rates with the site team; the software does not assume a universal material recipe.

The **Machinery** tab keeps a per-project equipment register with a compressed photo, condition, issue status, assigned labour, location, and warranty end date. Photos are resized in the browser before saving. Keep the project's data backed by the configured PostgreSQL database for persistence across hosted service restarts.
