from datetime import date
from pathlib import Path
from zipfile import ZipFile, ZIP_DEFLATED
from xml.sax.saxutils import escape

OUTPUT = Path(__name__).resolve().parents[1] / "DPR-CAD-Suite-Documentation.docx" if False else Path(r"F:\GOOGLE AI STUDIOS APP\DPR-CAD-Suite-Documentation.docx")

NS_W = "http://schemas.openxmlformats.org/wordprocessingml/2006/main"


def run(text, bold=False, italic=False, color=None, size=None):
    props = []
    if bold:
        props.append("<w:b/>")
    if italic:
        props.append("<w:i/>")
    if color:
        props.append(f'<w:color w:val="{color}"/>')
    if size:
        props.append(f'<w:sz w:val="{size}"/><w:szCs w:val="{size}"/>')
    rpr = f"<w:rPr>{''.join(props)}</w:rPr>" if props else ""
    return f"<w:r>{rpr}<w:t xml:space=\"preserve\">{escape(text)}</w:t></w:r>"


def paragraph(text="", style=None, bold=False, italic=False, color=None, size=None, align=None, keep=False):
    ppr = []
    if style:
        ppr.append(f'<w:pStyle w:val="{style}"/>')
    if align:
        ppr.append(f'<w:jc w:val="{align}"/>')
    if keep:
        ppr.append("<w:keepNext/>")
    ppr_xml = f"<w:pPr>{''.join(ppr)}</w:pPr>" if ppr else ""
    return f"<w:p>{ppr_xml}{run(text, bold, italic, color, size)}</w:p>"


def bullet(text, level=0):
    ilvl = 0 if level == 0 else level
    num = 1 if ilvl == 0 else 2
    return f'<w:p><w:pPr><w:pStyle w:val="ListBullet"/><w:numPr><w:ilvl w:val="{ilvl}"/><w:numId w:val="{num}"/></w:numPr></w:pPr>{run(text)}</w:p>'


def numbered(text, level=0):
    num = 5
    return f'<w:p><w:pPr><w:pStyle w:val="ListNumber"/><w:numPr><w:ilvl w:val="{level}"/><w:numId w:val="{num}"/></w:numPr></w:pPr>{run(text)}</w:p>'


def table(headers, rows, widths=None):
    tbl = ['<w:tbl><w:tblPr><w:tblW w:w="0" w:type="auto"/><w:tblBorders>',
           '<w:top w:val="single" w:sz="4" w:color="B8B8B8"/><w:left w:val="single" w:sz="4" w:color="B8B8B8"/>',
           '<w:bottom w:val="single" w:sz="4" w:color="B8B8B8"/><w:right w:val="single" w:sz="4" w:color="B8B8B8"/>',
           '<w:insideH w:val="single" w:sz="4" w:color="D9D9D9"/><w:insideV w:val="single" w:sz="4" w:color="D9D9D9"/>',
           '</w:tblBorders></w:tblPr>']
    grid = ''.join(f'<w:gridCol w:w="{width}"/>' for width in (widths or [3000] * len(headers)))
    tbl.append(f'<w:tblGrid>{grid}</w:tblGrid>')
    tbl.append('<w:tr><w:trPr><w:tblHeader/></w:trPr>' + ''.join(
        f'<w:tc><w:tcPr><w:shd w:fill="1F4E78"/></w:tcPr>{paragraph(str(h), bold=True, color="FFFFFF")}</w:tc>' for h in headers
    ) + '</w:tr>')
    for row in rows:
        tbl.append('<w:tr>' + ''.join(f'<w:tc>{paragraph(str(v))}</w:tc>' for v in row) + '</w:tr>')
    tbl.append('</w:tbl>')
    return ''.join(tbl)


def heading(text, level=1):
    return paragraph(text, style=f"Heading{level}", bold=True, keep=True)


body = []
body += [
    paragraph("DPR CAD SUITE", align="center", bold=True, color="1F4E78", size="36"),
    paragraph("Project Overview, User Manual & Technical Documentation", align="center", bold=True, color="5B9BD5", size="24"),
    paragraph("", size="24"),
    paragraph("Prepared for construction project teams", align="center", italic=True, color="666666", size="20"),
    paragraph(f"Document date: {date(2026, 11, 23):%d %B %Y}", align="center", color="666666", size="18"),
    paragraph("", size="32"),
    paragraph("Patil Construction and Project Management", align="center", bold=True, size="20"),
]
body.append('<w:p><w:r><w:br w:type="page"/></w:r></w:p>')

body += [
    heading("Document Control", 1),
    table(["Field", "Details"], [
        ["Application", "DPR CAD Suite"],
        ["Document purpose", "Combined project overview, operating guide, and technical reference"],
        ["Primary users", "Project managers, engineers, coordinators, site staff, and construction administrators"],
        ["Application type", "Full-stack React and Express construction management application"],
        ["Default runtime", "http://localhost:3000"],
        ["Document date", "23 November 2026"],
    ], [2400, 7000]),
    heading("Contents", 1),
]
for item in [
    "1. Project Overview", "2. System Capabilities", "3. User Manual",
    "4. Core Workflows", "5. Technical Architecture", "6. Setup and Installation",
    "7. Configuration", "8. API and Data Reference", "9. Troubleshooting",
]:
    body.append(paragraph(item, size="20"))
body.append('<w:p><w:r><w:br w:type="page"/></w:r></w:p>')

body += [heading("1. Project Overview", 1)]
body += [
    paragraph("DPR CAD Suite is a construction project coordination application that combines drawing takeoff, quantity calculation, daily progress reporting, project and floor management, BOQ control, rectification tracking, and report generation."),
    heading("Business purpose", 2),
    bullet("Maintain a project-wise view of scopes, floors, drawings, progress, quantities, and site activity."),
    bullet("Convert CAD/DXF drawing information into measurable completed-work quantities."),
    bullet("Record and review daily progress reports against work scopes."),
    bullet("Coordinate team access and synchronize project changes across connected devices."),
    bullet("Track open quality tickets, rectification work, store records, materials, and drawing registers."),
    heading("Target users", 2),
    table(["Role", "Typical responsibilities"], [
        ["Project Manager", "Portfolio oversight, project setup, approvals, and reporting"],
        ["Project Coordinator", "Coordination between site and head office"],
        ["Senior Engineer", "Quality, structural, finishing, and technical verification"],
        ["Site Engineer", "Field measurement, takeoff, DPR entry, and snagging"],
        ["Junior Site Engineer", "Daily logs, verification, and supporting documentation"],
    ], [2500, 6900]),
]

body += [heading("2. System Capabilities", 1)]
body += [
    table(["Area", "Capabilities"], [
        ["Dashboard", "Project-level summary, KPI-style status, and navigation to work areas"],
        ["RCC", "RCC completed-work takeoff, quantity calculations, DPRs, projects/floors, reports, and calendar"],
        ["Finishing", "Finishing completed-work takeoff and associated project reporting"],
        ["Electrical", "Electrical takeoff, quantities, progress reporting, project records, reports, and calendar"],
        ["HVAC", "HVAC takeoff, quantities, progress reporting, project records, reports, and calendar"],
        ["Rectification", "Raise tickets, classify work, estimate takeoff, assign status, and monitor open items"],
        ["BOQ", "Bill-of-quantities scope and totals"],
        ["Extractor", "Import summaries and map extracted quantities into project scope"],
        ["Store", "Track construction-store records"],
        ["Materials Received", "Record and review materials received on site"],
        ["Drawing Register", "Manage drawing information and controlled record status"],
        ["Authentication", "Login, registration, session verification, and team visibility"],
        ["Synchronization", "Server-Sent Events provide live project and engineer updates"],
    ], [2600, 6800]),
]

body += [heading("3. User Manual", 1), heading("3.1 Sign in and session", 2)]
body += [
    numbered("Open the application at the configured local or deployed URL."),
    numbered("Enter the account username and password, or register an engineer account if registration is enabled."),
    numbered("Confirm the active project in the left-side project card."),
]
body += [heading("3.2 Navigation", 2)]
body += [
    bullet("Dashboard provides the entry point and project overview."),
    bullet("RCC, Finishing, Electrical, and HVAC contain work-area tools."),
    bullet("Completed Work Takeoff opens the CAD viewport and quantity extraction tools."),
    bullet("Quantity Calculator calculates quantities from entered work dimensions."),
    bullet("DPR Worksheet records and reviews daily progress."),
    bullet("Projects & Floors manages project and floor structure."),
    bullet("Reports & Exports provides report and export operations."),
    bullet("Calendar presents date-based activity."),
    bullet("Others provides BOQ, Extractor, Store, Materials Received, and Drawing Register."),
    bullet("Rectification displays open tickets and quality-snagging workflows."),
]

body += [heading("3.3 CAD drawings and takeoff", 2)]
body += [
    numbered("Choose the relevant work area and open Completed Work Takeoff."),
    numbered("Import or select a DXF/DWG drawing using the available CAD controls."),
    numbered("Review entities in the viewport and use layers or properties to isolate relevant elements."),
    numbered("Use the takeoff mode to classify walls, areas, or other supported elements."),
    numbered("Review extracted dimensions and calculated quantities."),
    numbered("Save or apply the takeoff to the active project, work area, or DPR context."),
]
body += [
    paragraph("Supported import formats:", bold=True),
    bullet("DXF: parsed through the application or server-side DXF parser."),
    bullet("DWG: converted by a separately installed ODA File Converter and then processed as DXF."),
]

body += [heading("3.4 Quantity calculation", 2)]
body += [
    numbered("Open Quantity Calculator in the selected work area."),
    numbered("Select the intended construction activity or element type."),
    numbered("Enter the required dimensions or quantities."),
    numbered("Review calculated output and units."),
    numbered("Export or apply the result according to the available workflow."),
]

body += [heading("3.5 DPR worksheet", 2)]
body += [
    numbered("Open DPR Worksheet for the active work area."),
    numbered("Select the required date and floor or work location."),
    numbered("Add completed quantities or progress entries for the applicable scope."),
    numbered("Review totals and scope status."),
    numbered("Save the DPR record; a live synchronization event may update connected users."),
]

body += [heading("3.6 Projects and BOQ", 2)]
body += [
    bullet("Use Projects & Floors to add or review projects and define the project hierarchy."),
    bullet("Use BOQ to review scoped work and related totals."),
    bullet("Use Extractor to import project summaries and map supported quantities into scope totals."),
]

body += [heading("3.7 Rectification", 2)]
body += [
    numbered("Open Rectification and review existing open tickets."),
    numbered("Raise a ticket with the relevant location, activity, description, and owner when available."),
    numbered("Use CAD takeoff or entered quantities to document the required rectification scope."),
    numbered("Update ticket status as work progresses."),
]

body += [heading("3.8 Reports and exports", 2)]
body += [
    bullet("Open Reports & Exports for the active work area."),
    bullet("Review analytical totals and project metrics."),
    bullet("Generate CSV or PDF exports where supported by the active report."),
]

body += [heading("4. Core Workflows", 1)]
body += [
    heading("4.1 New project workflow", 2),
    numbered("Sign in and verify the team account."),
    numbered("Create or select the project."),
    numbered("Confirm project name, code, floors, and work scope."),
    numbered("Import supporting drawings."),
    numbered("Configure BOQ and scope totals."),
    heading("4.2 Daily progress workflow", 2),
    numbered("Select the work area and floor."),
    numbered("Open the relevant drawing and completed-work takeoff."),
    numbered("Record measurements or completed quantities."),
    numbered("Enter the DPR for the reporting date."),
    numbered("Review reports and export required records."),
    heading("4.3 Quality rectification workflow", 2),
    numbered("Identify the defect or incomplete work."),
    numbered("Raise a rectification ticket."),
    numbered("Record location and quantity in the relevant work area."),
    numbered("Assign or monitor the ticket."),
    numbered("Close the ticket after verified completion."),
]

body += [heading("5. Technical Architecture", 1)]
body += [
    table(["Layer", "Implementation"], [
        ["Browser UI", "React 19, TypeScript, Vite"],
        ["Styling", "Tailwind CSS and application component styles"],
        ["Icons", "Lucide React"],
        ["CAD parsing", "dxf-parser in server/browser flows and custom CAD geometry utilities"],
        ["Backend", "Express 4 running through tsx"],
        ["Live updates", "Server-Sent Events at /api/sync/events"],
        ["Persistence", "JSON files in the data directory"],
        ["Authentication", "Password PBKDF2 hashing and HMAC-signed bearer tokens"],
        ["Exports", "jsPDF, jsPDF-AutoTable, XLSX, and CSV utilities"],
        ["AI integration", "@google/genai dependency for supported application features"],
    ], [2500, 6900]),
    heading("Main source areas", 2),
]
for item in [
    "src/App.tsx - application state and primary feature orchestration",
    "src/components - React views and feature components",
    "src/utils - parsing, metrics, storage, imports, and export helpers",
    "src/types - shared project, CAD, authentication, and markup types",
    "server.ts - Express server, REST APIs, synchronization, and data files",
    "data/projects.json - project records",
    "data/users.json - engineer and authentication records",
]:
    body.append(bullet(item))

body += [heading("Request flow", 2)]
body += [
    paragraph("Browser React application -> Express REST/SSE endpoint -> server-side utilities or JSON data file -> response and live synchronization event -> React state update."),
]

body += [heading("6. Setup and Installation", 1), heading("Prerequisites", 2)]
body += [
    bullet("Windows, macOS, or Linux with Node.js installed"),
    bullet("npm or a compatible Node package runner"),
    bullet("Optional: ODA File Converter for DWG conversion"),
]
body += [heading("Local installation", 2)]
body += [numbered("Install dependencies: npm install")]
body += [numbered("Create .env.local and set GEMINI_API_KEY where AI features are used.")]
body += [numbered("Start the application: npm run dev")]
body += [numbered("Open http://localhost:3000 in a browser.")]
body += [heading("Build for deployment", 2)]
body += [numbered("Run npm run build to create the Vite production bundle."),
          numbered("Run npm start or deploy the built application through the configured server environment.")]

body += [heading("7. Configuration", 1)]
body += [
    table(["Setting", "Purpose", "Example"], [
        ["GEMINI_API_KEY", "Google AI feature configuration", "Set in .env.local"],
        ["ODA_FILE_CONVERTER_PATH", "Executable used to convert DWG files", r"C:\Program Files\ODA\ODAFileConverter\ODAFileConverter.exe"],
        ["AUTH_SECRET", "Signing secret for authentication tokens", "Use a secure environment-specific secret"],
        ["PORT", "Server listener port when supported by the server configuration", "3000"],
    ], [2600, 3600, 3200]),
    heading("DWG converter setup", 2),
]
body += [
    paragraph("Set the converter executable before starting the server in PowerShell:", bold=True),
    paragraph(r'$env:ODA_FILE_CONVERTER_PATH = "C:\Program Files\ODA\ODAFileConverter\ODAFileConverter.exe"'),
    paragraph("npm run dev"),
    paragraph("ODA File Converter is not bundled with the project and must be installed separately."),
]

body += [heading("8. API and Data Reference", 1)]
body += [
    table(["Method", "Endpoint", "Purpose"], [
        ["GET", "/api/health", "Server health check"],
        ["POST", "/api/auth/login", "Authenticate a user"],
        ["POST", "/api/auth/register", "Register an engineer account"],
        ["GET", "/api/auth/me", "Verify the current session token"],
        ["GET", "/api/auth/users", "List sanitized team engineer records"],
        ["GET", "/api/sync/events", "Receive live server events"],
        ["GET", "/api/projects", "List projects"],
        ["POST", "/api/projects", "Synchronize project records"],
        ["GET", "/api/projects/:id", "Get one project"],
        ["POST", "/api/projects/:id/dpr", "Append a DPR record"],
        ["POST", "/api/cad/parse-dxf", "Parse DXF and perform geometric analysis"],
        ["POST", "/api/cad/convert-dwg", "Convert DWG to DXF using ODA"],
        ["GET", "/api/reports/analytics/:projectId", "Get project analytical rollups"],
    ], [1200, 4200, 4000]),
    heading("Data files", 2),
]
body += [
    table(["File", "Role"], [
        ["data/projects.json", "Stores project, floor, scope, drawing, DPR, and ticket information"],
        ["data/users.json", "Stores users and authentication password data"],
    ], [2600, 6800]),
]

body += [heading("9. Troubleshooting", 1)]
body += [
    table(["Issue", "Check or resolution"], [
        ["Application does not start", "Run npm install, verify Node.js, and run npm run dev. On Windows, npm.cmd run dev may bypass an npm.ps1 execution-policy block."],
        ["Port 3000 is already in use", "Stop the existing process or configure a different available port."],
        ["Cannot open login data", "Verify data/users.json exists and is valid JSON."],
        ["Cannot see project updates", "Confirm /api/sync/events is reachable and the browser has network access to the server."],
        ["DWG import fails", "Install ODA File Converter and set ODA_FILE_CONVERTER_PATH to the ODAFileConverter.exe path."],
        ["DXF entities are missing", "Confirm the file is valid, saved in a supported DXF format, and use CAD layers or viewport controls to check visibility."],
        ["Build or type errors", "Run npm run build and npm run lint, then correct the reported TypeScript or Vite errors."],
        ["Authentication failures", "Check that AUTH_SECRET is consistent across server restarts and clear an expired browser session if needed."],
    ], [2800, 6600]),
]

body += [heading("Operational recommendations", 1)]
body += [
    bullet("Use a consistent project code and naming convention."),
    bullet("Back up data/projects.json and data/users.json before structural migrations."),
    bullet("Set a non-default AUTH_SECRET in production."),
    bullet("Protect the API and JSON data directory with deployment-level access controls."),
    bullet("Test DWG conversion and large drawing imports on representative project files."),
    bullet("Review report outputs before circulating formal DPR or BOQ records."),
]

styles = '''<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
<w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Aptos" w:hAnsi="Aptos"/><w:sz w:val="22"/></w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:after="160" w:line="276" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults>
<w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:qFormat/></w:style>
<w:style w:type="paragraph" w:styleId="Title"><w:name w:val="Title"/><w:qFormat/><w:rPr><w:b/><w:color w:val="1F4E78"/><w:sz w:val="36"/></w:rPr></w:style>
<w:style w:type="paragraph" w:styleId="Heading1"><w:name w:val="heading 1"/><w:basedOn w:val="Normal"/><w:qFormat/><w:pPr><w:keepNext/><w:spacing w:before="280" w:after="120"/></w:pPr><w:rPr><w:b/><w:color w:val="1F4E78"/><w:sz w:val="32"/></w:rPr></w:style>
<w:style w:type="paragraph" w:styleId="Heading2"><w:name w:val="heading 2"/><w:basedOn w:val="Normal"/><w:qFormat/><w:pPr><w:keepNext/><w:spacing w:before="220" w:after="100"/></w:pPr><w:rPr><w:b/><w:color w:val="2F75B5"/><w:sz w:val="26"/></w:rPr></w:style>
<w:style w:type="paragraph" w:styleId="ListBullet"><w:name w:val="List Bullet"/><w:basedOn w:val="Normal"/><w:pPr><w:ind w:left="720" w:hanging="360"/></w:pPr></w:style>
<w:style w:type="paragraph" w:styleId="ListNumber"><w:name w:val="List Number"/><w:basedOn w:val="Normal"/><w:pPr><w:ind w:left="720" w:hanging="360"/></w:pPr></w:style>
</w:styles>'''

numbering = '''<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:numbering xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
<w:abstractNum w:abstractNumId="0"><w:multiLevelType w:val="hybridMultilevel"/><w:lvl w:ilvl="0"><w:start w:val="1"/><w:numFmt w:val="bullet"/><w:lvlText w:val="-"/><w:lvlJc w:val="left"/><w:pPr><w:tabs><w:tab w:val="num" w:pos="720"/></w:tabs><w:ind w:left="720" w:hanging="360"/></w:pPr></w:lvl></w:abstractNum>
<w:abstractNum w:abstractNumId="1"><w:multiLevelType w:val="hybridMultilevel"/><w:lvl w:ilvl="0"><w:start w:val="1"/><w:numFmt w:val="decimal"/><w:lvlText w:val="%1."/><w:lvlJc w:val="left"/><w:pPr><w:tabs><w:tab w:val="num" w:pos="720"/></w:tabs><w:ind w:left="720" w:hanging="360"/></w:pPr></w:lvl></w:abstractNum>
<w:num w:numId="1"><w:abstractNumId w:val="0"/></w:num><w:num w:numId="2"><w:abstractNumId w:val="0"/></w:num><w:num w:numId="5"><w:abstractNumId w:val="1"/></w:num>
</w:numbering>'''

sect = '<w:sectPr><w:pgSz w:w="12240" w:h="15840"/><w:pgMar w:top="1440" w:right="1440" w:bottom="1440" w:left="1440" w:header="720" w:footer="720" w:gutter="0"/><w:cols w:space="708"/></w:sectPr>'
document = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' + \
    f'<w:document xmlns:w="{NS_W}"><w:body>{"".join(body)}{sect}</w:body></w:document>'

content_types = '''<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>
<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/><Override PartName="/word/numbering.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.numbering+xml"/><Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/><Override PartName="/docProps/app.xml" ContentType="application/vnd.openxmlformats-officedocument.extended-properties+xml"/></Types>'''

rels = '''<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/><Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/extended-properties" Target="docProps/app.xml"/></Relationships>'''

doc_rels = '''<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/numbering" Target="numbering.xml"/></Relationships>'''

core = '''<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:dcmitype="http://purl.org/dc/dcmitype/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"><dc:title>DPR CAD Suite Documentation</dc:title><dc:subject>Project overview, user manual, and technical documentation</dc:subject><dc:creator>GitHub Copilot</dc:creator><cp:lastModifiedBy>GitHub Copilot</cp:lastModifiedBy><dcterms:created xsi:type="dcterms:W3CDTF">2026-11-23T12:00:00Z</dcterms:created></cp:coreProperties>'''
app = '''<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Properties xmlns="http://schemas.openxmlformats.org/officeDocument/2006/extended-properties" xmlns:vt="http://schemas.openxmlformats.org/officeDocument/2006/docPropsVTypes"><Application>Microsoft Office Word</Application><Company>Patil Construction</Company></Properties>'''

with ZipFile(OUTPUT, "w", ZIP_DEFLATED) as z:
    z.writestr("[Content_Types].xml", content_types)
    z.writestr("_rels/.rels", rels)
    z.writestr("word/document.xml", document)
    z.writestr("word/_rels/document.xml.rels", doc_rels)
    z.writestr("word/styles.xml", styles)
    z.writestr("word/numbering.xml", numbering)
    z.writestr("docProps/core.xml", core)
    z.writestr("docProps/app.xml", app)

print(OUTPUT)
