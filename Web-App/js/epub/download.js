/* =====================================================
   IMG & PDF Utilities

   EPUB Download Handler

   Handles:
   - Download single PDF
   - Download several PDFs as one ZIP
   - Safe filenames
   - Browser memory cleanup

   ===================================================== */

function sanitizeEPUBFilename(filename)
{

    return filename
        .replace(/[<>:"\/\\|?*\u0000-\u001F]/g, "_")
        .replace(/\s+/g, " ")
        .trim();

}

function downloadEPUBBlob(blob, filename)
{

    if(!blob)
    {

        App.toast("Nothing to download", "error");

        return;

    }

    const url = URL.createObjectURL(blob);

    const link = document.createElement("a");

    link.href = url;

    link.download = sanitizeEPUBFilename(filename);

    document.body.appendChild(link);

    link.click();

    link.remove();

    setTimeout(() => URL.revokeObjectURL(url), 1000);

}

function downloadEPUBPDF(bytes, filename)
{

    let name = sanitizeEPUBFilename(filename) || "Converted";

    if(!name.toLowerCase().endsWith(".pdf"))
    {
        name += ".pdf";
    }

    downloadEPUBBlob(new Blob([bytes], { type: "application/pdf" }), name);

}

/*
    outputs = [ { name: "Book.pdf", bytes: Uint8Array } ]
*/

async function downloadEPUBZip(outputs, zipName = "EPUB_to_PDF.zip")
{

    const zip = new JSZip();

    const used = new Set();

    outputs.forEach(output =>
    {

        let name = sanitizeEPUBFilename(output.name) || "Converted.pdf";

        let candidate = name;

        let counter = 1;

        while(used.has(candidate.toLowerCase()))
        {

            candidate = name.replace(/\.pdf$/i, "") + "_" + counter + ".pdf";

            counter++;

        }

        used.add(candidate.toLowerCase());

        zip.file(candidate, output.bytes);

    });

    const blob = await zip.generateAsync({

        type: "blob",

        compression: "STORE"      /* PDFs are already compressed */

    });

    downloadEPUBBlob(blob, zipName);

}
