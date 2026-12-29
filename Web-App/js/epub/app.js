/* =====================================================
   IMG & PDF Utilities

   EPUB to PDF Controller

   Handles:
   - EPUB selection (button / drag & drop)
   - File list with remove buttons
   - Conversion settings
   - Optional custom Unicode font
   - Progress, results and download

   ===================================================== */

let selectedEPUBs = [];

let customFont = null;          /* { name, bytes } */

let isConverting = false;


document.addEventListener(
    "DOMContentLoaded",
    () =>
    {

        const input = document.getElementById("epubInput");

        const uploadBox = document.getElementById("epubUploadBox");

        const convertButton = document.getElementById("convertEPUB");

        const fontInput = document.getElementById("fontInput");

        if(typeof PDFLib === "undefined" || typeof JSZip === "undefined")
        {

            App.toast("Required libraries failed to load", "error");

            return;

        }

        if(input)
        {

            input.addEventListener("change", async event =>
            {

                await handleEPUBs([...event.target.files]);

                input.value = "";

            });

        }

        if(uploadBox)
        {

            uploadBox.addEventListener("dragover", e =>
            {

                e.preventDefault();

                uploadBox.classList.add("dragging");

            });

            uploadBox.addEventListener("dragleave", () =>
            {
                uploadBox.classList.remove("dragging");
            });

            uploadBox.addEventListener("drop", async e =>
            {

                e.preventDefault();

                uploadBox.classList.remove("dragging");

                await handleEPUBs([...e.dataTransfer.files]);

            });

        }

        if(fontInput)
        {
            fontInput.addEventListener("change", handleFontSelect);
        }

        if(convertButton)
        {
            convertButton.addEventListener("click", convertEPUBs);
        }

    }
);


/* ---------- File selection ---------- */

async function handleEPUBs(files)
{

    if(!files.length || isConverting)
    {
        return;
    }

    let added = 0;

    for(const file of files)
    {

        if(!validateEPUB(file))
        {
            continue;
        }

        const duplicate = selectedEPUBs.some(
            item => item.file.name === file.name && item.file.size === file.size
        );

        if(duplicate)
        {
            continue;
        }

        try
        {

            const book = await readEPUB(file);

            selectedEPUBs.push({ file, book });

            added++;

        }
        catch(error)
        {

            console.error(error);

            App.toast(`${file.name}: ${error.message}`, "error");

        }

    }

    selectedEPUBs.sort((a, b) =>
        a.file.name.localeCompare(b.file.name, undefined, { numeric: true, sensitivity: "base" })
    );

    showEPUBList();

    if(added)
    {
        App.toast(added + (added === 1 ? " EPUB file loaded" : " EPUB files loaded"));
    }

}

function showEPUBList()
{

    const area = document.getElementById("epubArea");

    const list = document.getElementById("epubList");

    const count = document.getElementById("epubCount");

    if(!list)
    {
        return;
    }

    list.innerHTML = "";

    selectedEPUBs.forEach((item, index) =>
    {

        const row = document.createElement("div");

        row.className = "epub-item";

        const number = document.createElement("span");

        number.className = "item-number";

        number.textContent = index + 1;

        const info = document.createElement("div");

        info.className = "item-info";

        const name = document.createElement("div");

        name.className = "item-name";

        name.textContent = "\uD83D\uDCD6 " + item.file.name;

        const meta = document.createElement("div");

        meta.className = "item-meta";

        const parts = [];

        if(item.book.title)
        {
            parts.push(item.book.title);
        }

        if(item.book.author)
        {
            parts.push(item.book.author);
        }

        parts.push(item.book.spine.length + " sections");

        parts.push((item.file.size / 1024 / 1024).toFixed(2) + " MB");

        meta.textContent = parts.join("  \u2022  ");

        info.append(name, meta);

        const remove = document.createElement("button");

        remove.type = "button";

        remove.className = "item-remove";

        remove.title = "Remove";

        remove.textContent = "\u00D7";

        remove.addEventListener("click", () =>
        {

            if(isConverting)
            {
                return;
            }

            selectedEPUBs.splice(index, 1);

            showEPUBList();

        });

        row.append(number, info, remove);

        list.appendChild(row);

    });

    if(count)
    {
        count.textContent = selectedEPUBs.length + (selectedEPUBs.length === 1 ? " file" : " files");
    }

    if(area)
    {
        area.style.display = selectedEPUBs.length ? "block" : "none";
    }

}


/* ---------- Custom font ---------- */

async function handleFontSelect(event)
{

    const file = event.target.files[0];

    const label = document.getElementById("fontStatus");

    if(!file)
    {

        customFont = null;

        if(label)
        {
            label.textContent = "";
        }

        return;

    }

    if(!/\.(ttf|otf)$/i.test(file.name))
    {

        App.toast("Please choose a .ttf or .otf font file", "error");

        event.target.value = "";

        customFont = null;

        return;

    }

    customFont = {

        name: file.name,

        bytes: new Uint8Array(await file.arrayBuffer())

    };

    if(label)
    {
        label.textContent = "Using font: " + file.name;
    }

}

function loadScript(src)
{

    return new Promise((resolve, reject) =>
    {

        const script = document.createElement("script");

        script.src = src;

        script.onload = () => resolve();

        script.onerror = () => reject(new Error("Font library could not be loaded"));

        document.head.appendChild(script);

    });

}

/*
    fontkit is only loaded when a custom font is chosen.
    Its text shaping code needs regenerator-runtime.
*/

async function loadFontkit()
{

    if(typeof fontkit !== "undefined")
    {
        return;
    }

    if(typeof regeneratorRuntime === "undefined")
    {
        await loadScript("../libs/regenerator-runtime.js");
    }

    await loadScript("../libs/fontkit.umd.min.js");

}


/* ---------- Progress ---------- */

function setEPUBProgress(fraction, text)
{

    const box = document.getElementById("epubProgress");

    const bar = document.getElementById("epubProgressBar");

    const label = document.getElementById("epubProgressText");

    if(box)
    {
        box.style.display = "block";
    }

    if(bar)
    {
        bar.style.width = Math.round(Math.min(1, Math.max(0, fraction)) * 100) + "%";
    }

    if(label)
    {
        label.textContent = text;
    }

}

function hideEPUBProgress()
{

    const box = document.getElementById("epubProgress");

    if(box)
    {
        box.style.display = "none";
    }

}


/* ---------- Conversion ---------- */

function readEPUBOptions()
{

    const value = id => document.getElementById(id);

    return {

        pageSize: value("pageSize").value,

        fontFamily: value("fontFamily").value,

        fontSize: Number(value("fontSize").value) || 11,

        author: value("authorName").value.trim(),
        omitAuthor: value("omitAuthor").checked,

        bookmarks: value("bookmarkOption").checked,

        pageNumbers: value("pageNumberOption").checked,

        fontBytes: customFont ? customFont.bytes : null

    };

}

async function convertEPUBs()
{

    if(isConverting)
    {
        return;
    }

    const button = document.getElementById("convertEPUB");

    if(!selectedEPUBs.length)
    {

        App.toast("Select EPUB files first", "error");

        return;

    }

    isConverting = true;

    App.loading(button, true, "Converting...");

    const results = [];

    const outputs = [];

    try
    {

        const options = readEPUBOptions();

        if(options.fontBytes)
        {
            await loadFontkit();
        }

        const customName = document.getElementById("outputName").value.trim();

        const total = selectedEPUBs.length;

        for(let i = 0; i < total; i++)
        {

            const item = selectedEPUBs[i];

            const stem = item.file.name.replace(/\.epub$/i, "");

            setEPUBProgress(i / total, `Converting ${item.file.name} (${i + 1}/${total})`);

            try
            {

                const result = await convertEPUBtoPDF(
                    item.book,
                    { ...options, title: "" },
                    (done, sections) =>
                    {

                        setEPUBProgress(
                            (i + done / Math.max(1, sections)) / total,
                            `Converting ${item.file.name} (${i + 1}/${total}) \u2013 section ${Math.min(done + 1, sections)} of ${sections}`
                        );

                    }
                );

                const outName = (total === 1 && customName ? customName : stem) + ".pdf";

                outputs.push({ name: outName, bytes: result.bytes });

                results.push({ ok: true, name: item.file.name, output: outName, result });

            }
            catch(error)
            {

                console.error(error);

                results.push({ ok: false, name: item.file.name, error: error.message });

            }

        }

        setEPUBProgress(1, "Finishing...");

        if(outputs.length === 1)
        {
            downloadEPUBPDF(outputs[0].bytes, outputs[0].name);
        }
        else if(outputs.length > 1)
        {
            await downloadEPUBZip(outputs, customName && total > 1 ? customName.replace(/\.zip$/i, "") + ".zip" : "EPUB_to_PDF.zip");
        }

        showEPUBReport(results);

        const failed = results.filter(r => !r.ok).length;

        if(!outputs.length)
        {
            App.toast("Conversion failed", "error");
        }
        else if(failed)
        {
            App.toast(`${outputs.length} converted, ${failed} failed`, "error");
        }
        else
        {
            App.toast(outputs.length === 1 ? "PDF created successfully" : outputs.length + " PDFs created successfully");
        }

    }
    catch(error)
    {

        console.error(error);

        App.toast(error.message || "Conversion failed", "error");

    }

    hideEPUBProgress();

    isConverting = false;

    App.loading(button, false);

}


/* ---------- Result report ---------- */

function showEPUBReport(results)
{

    const area = document.getElementById("epubReport");

    const list = document.getElementById("reportList");

    if(!area || !list)
    {
        return;
    }

    list.innerHTML = "";

    results.forEach(entry =>
    {

        const row = document.createElement("div");

        row.className = "report-item " + (entry.ok ? "ok" : "fail");

        const title = document.createElement("div");

        title.className = "report-title";

        title.textContent = (entry.ok ? "\u2713 " : "\u2717 ") + entry.name;

        const detail = document.createElement("div");

        detail.className = "report-detail";

        row.append(title, detail);

        if(entry.ok)
        {

            detail.textContent = `${entry.output} \u2022 ${entry.result.pages} pages`;

            const stats = entry.result.stats;

            if(stats.unsupported)
            {

                const warning = document.createElement("div");

                warning.className = "report-warning";

                warning.textContent = entry.result.customFont
                    ? `${stats.unsupported} characters (${[...stats.samples].join(" ")}) are missing from the selected font ` +
                      "and were replaced with \"?\". Try a font that covers this language."
                    : `${stats.unsupported} characters (${[...stats.samples].join(" ")}) are not supported by the built-in font ` +
                      "and were replaced with \"?\". Choose a font file under Settings and convert again.";

                row.appendChild(warning);

            }

            if(stats.imagesSkipped)
            {

                const warning = document.createElement("div");

                warning.className = "report-warning";

                warning.textContent = `${stats.imagesSkipped} images could not be read and were skipped.`;

                row.appendChild(warning);

            }

        }
        else
        {
            detail.textContent = entry.error;
        }

        list.appendChild(row);

    });

    area.style.display = "block";

    area.scrollIntoView({ behavior: "smooth", block: "nearest" });

}
