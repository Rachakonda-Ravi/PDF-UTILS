/* =====================================================
   IMG & PDF Utilities

   PDF Merger Engine

   Handles:
   - Combining multiple PDFs
   - Page copying
   - Metadata
   - Merge options

   Requires:
   PDFLib

   ===================================================== */







async function mergePDFDocuments(
    pdfFiles,
    options = {}
)
{


    if(
        typeof PDFLib === "undefined"
    )
    {


        throw new Error(
            "PDF library not loaded"
        );


    }








    if(
        !pdfFiles ||
        !pdfFiles.length
    )
    {


        throw new Error(
            "No PDF files selected"
        );


    }








    const {


        name="Merged_Document",


        author=""


    } = options;








    const mergedPDF =
        await PDFLib.PDFDocument.create();








    /*
        Metadata
    */


    mergedPDF.setTitle(
        name
    );






    if(
        author
    )
    {


        mergedPDF.setAuthor(
            author
        );


    }






    mergedPDF.setCreator(
        "IMG & PDF Utilities"
    );





    mergedPDF.setProducer(
        "IMG & PDF Utilities"
    );









    const {outlineFromFile,hierarchy}=await import("../navigation.js");
    const tree = [];
    const toc = document.getElementById("tocOption")?.checked;
    const offset = toc ? Math.ceil(pdfFiles.length / 36) : 0;
    for (const file of pdfFiles) {
        const page = mergedPDF.getPageCount();
        await appendPDF(mergedPDF, file);
        const y = mergedPDF.getPage(page).getHeight();
        const rows = document.getElementById("bookmarkOption")?.checked ? await outlineFromFile(file) : [];
        for(const row of rows) row.dest.page+=page+offset;
        tree.push({title:file.name, children:hierarchy(rows), dest:{page:page+offset,y}});
    }
    if (toc) {
        const font = await mergedPDF.embedFont(PDFLib.StandardFonts.Helvetica);
        for (let i=0; i<offset; i++) {
            const page = mergedPDF.insertPage(i,[595,842]);
            page.drawText("Contents",{x:48,y:780,size:22,font});
            tree.slice(i*36,i*36+36).forEach((item,row)=>{
                const y=744-row*19;
                const title=item.title.replace(/[^ -~]/g,"?").slice(0,44);
                page.drawText(title,{x:48,y,size:10,font});
                page.drawText(String(item.dest.page+1),{x:510,y,size:10,font});
                const target=mergedPDF.getPage(item.dest.page-offset+i+1);
                const link=mergedPDF.context.obj({
                    Type:"Annot", Subtype:"Link", Rect:[45,y-3,550,y+13],
                    Border:[0,0,0], Dest:[target.ref,PDFLib.PDFName.of("Fit")]
                });
                page.node.addAnnot(mergedPDF.context.register(link));
            });
        }
    }
    if (document.getElementById("bookmarkOption")?.checked) {
        epubAddOutline(mergedPDF, tree, Infinity);
    }

    const bytes =
        await mergedPDF.save();







    return new Blob(
        [
            bytes
        ],
        {

            type:
            "application/pdf"

        }
    );



}













async function appendPDF(
    targetPDF,
    sourceFile
)
{


    const sourceBytes =
        await sourceFile.arrayBuffer();








    const sourcePDF =
        await PDFLib.PDFDocument.load(
            sourceBytes
        );








    const pages =
        await targetPDF.copyPages(
            sourcePDF,
            sourcePDF.getPageIndices()
        );








    pages.forEach(
        page =>
        {


            targetPDF.addPage(
                page
            );


        }

    );


}













async function getPDFPageCount(
    file
)
{


    const bytes =
        await file.arrayBuffer();






    const pdf =
        await PDFLib.PDFDocument.load(
            bytes
        );






    return pdf.getPageCount();


}













async function getTotalPages(
    pdfFiles
)
{


    let total = 0;







    for(
        const file of pdfFiles
    )
    {


        total +=
            await getPDFPageCount(
                file
            );


    }







    return total;


}













/*
    Preview merge information

*/


async function getMergeInfo(
    pdfFiles
)
{


    return {


        files:
        pdfFiles.length,


        pages:
        await getTotalPages(
            pdfFiles
        ),


        size:
        pdfFiles.reduce(
            (
                total,
                file
            )=>
            total + file.size,

            0

        )


    };


}