# Optional Apps

**Settings → Apps** is where you add optional tools to your AI Appliance. They are not needed for the AI Assistant, the Knowledge Base or the Tutorial Center: install them if they are useful to you, remove them if not. Each app runs in its own container on the appliance, works offline, and gets an **Open** button once it is installed.

This page covers what you need to know about each app on the appliance: whether you log in, the starting password, and where your files end up. For how to use the apps themselves, follow the links to each project's own documentation.

---

## Managing your apps

Every installed app has a **Manage** menu on its card:

- **Docs**: jump to that app's section on this page.
- **Edit**: change ports, folders, environment variables and memory or processor limits. Your changes are kept when the app is updated.
- **Logs** and **Stats**: see what an app is doing and how much memory and processor it uses.
- **Update** and **Remove**: install a newer version or uninstall the app. If an updated app fails to start, the appliance switches back to the version that worked.

Each card shows the installed version next to the app's name, and an **Update available** label when there is a newer one.

**Custom "Open" links:** if you reach apps through your own network address (for example `https://pdf.mycompany.lan`), set it under **Manage › Edit**. The original link is kept so you can switch back.

---

## Bringing your own app

The Apps page can also run **your own Docker container** alongside the built-in apps. Click **Add a custom app** and enter the image, ports, folders, environment variables and limits it needs. A live check warns about port conflicts and risky settings, and blocks unsafe ones.

> A custom app is yours to look after: the appliance runs it, but its setup and use are covered by that project's own documentation.

---

## Stirling PDF {% #stirling-pdf %}

A full toolbox for working with PDFs, all on your own hardware. Merge and split files, convert to and from PDF, compress, rotate, add or remove passwords, OCR scanned documents so they're searchable, sign, stamp, and redact. There are over 50 tools in here, and because it runs locally, none of your documents ever leave the appliance.

**Official site:** [stirlingpdf.com](https://stirlingpdf.com) · **Source:** [github.com/Stirling-Tools/Stirling-PDF](https://github.com/Stirling-Tools/Stirling-PDF)

**First time you open it:** It opens straight to the tools, no login required. We set Stirling up to skip its login screen, since it only handles files you upload to it and runs on your own network. You'll see "Guest" in the bottom-left corner, which is normal.

**Heads up, it's a slow starter:** Stirling PDF is a big Java application. After you install it, give it 30 to 60 seconds to finish starting up before it loads cleanly. It also wants a good chunk of memory (around a gigabyte), so it's happier on an appliance with memory to spare.

**Want a password on it?** If you'd rather Stirling require a login (for example because several people share the appliance), you can turn its login back on from the Apps page:

1. On the Apps page, find Stirling PDF and click **Manage > Edit**.
2. Under **Environment Variables**, change `SECURITY_ENABLELOGIN=false` to `SECURITY_ENABLELOGIN=true`.
3. Save. The appliance rebuilds the app, and the login screen comes back.

The first time you sign in after that, use username `admin` and password `stirling`. Stirling will make you set your own password right away. Note that this is the only way to flip the login back on: Stirling's own settings menu is locked behind being logged in, so once login is off you turn it on from the Edit screen in Settings → Apps, not from inside Stirling.

**Your data:** Its settings live in the `storage/stirling-pdf` folder on the appliance. The PDFs you work on are uploaded for the operation and downloaded back to your own device. Stirling isn't a long-term library, so it's not holding onto your documents.

**Where your PDFs come from (and why you don't see the appliance's files):** Stirling works on files from whatever device you're using, your laptop, phone, or tablet. You click "Open from computer," pick a PDF, work on it, then download the result back to that device. Stirling can't reach into files stored elsewhere on the appliance, so it won't show you your Knowledge Base documents or tutorials. If the PDF you want is already on the appliance, download it from wherever it lives first (File Browser, for example), then open that copy in Stirling. It's one extra step, but it's also why your files stay exactly where you put them instead of getting pulled into another app.

**Works offline:** All of the PDF tools run locally on the appliance, so the toolbox itself works fully offline. A few side features reach out to the internet and won't do anything when you're disconnected: the "Google Drive" import option, and the links in its footer. None of those matter for actually working on PDFs. The one core feature with an online piece is OCR, which reads text out of scanned pages: it ships with English already installed, and adding other languages is the only part that would need a connection.

## File Browser {% #file-browser %}

A web-based file manager for the appliance. Browse folders, upload and download files, create folders, rename, move, and delete, all from your browser with nothing to install on your computer. It's a handy way to move files on and off the device or tidy things up without dropping into a command line.

**Official site:** [filebrowser.org](https://filebrowser.org) · **Source:** [github.com/filebrowser/filebrowser](https://github.com/filebrowser/filebrowser)

**First time you open it:** You'll get a login screen. Sign in with username `admin` and password `nomad`. **Change that password right away.** It's the same default on every installation, so until you change it, anyone on your network who knows it could get in. Click the settings gear, open your profile settings, and set a new password.

Unlike most of the apps here, File Browser keeps its login on purpose. It can rename and delete real files on the appliance, so a password is the right call even on your own network.

**What you can see:** File Browser shows the appliance's content folders in one place:

- **tutorials** - the Tutorial Center; each folder here is a category (see [Adding tutorials](/docs/tutorial-center))
- **kb_uploads** - documents you've added to the Knowledge Base
- **zim** - Offline Library content such as Wikipedia

If you installed File Browser before the Tutorial Center existed, use **Manage › Force Reinstall** once to make the **tutorials** folder appear. Your files and File Browser login are kept.

You can upload, download, rename, move, and delete inside these, and anything you drop in the top level is saved too. The behind-the-scenes folders that the apps actually run on (things like the AI models, the search index, and app settings) are deliberately kept out of File Browser, so you can't browse or delete them by accident.

> **A word on deleting:** what you delete here is really gone, there's no recycle bin. The content is mostly replaceable (you can re-download a Wikipedia library), but if you delete a document or tutorial you added yourself, that copy is gone. Delete with the same care you would on your own computer.

**Works offline:** Fully offline. File Browser runs entirely on the appliance and doesn't reach out to the internet for anything, so it works exactly the same connected or not.
