/* =====================================================
   IMG & PDF Utilities

   PDF Generator

   Creates PDF from images using pdf-lib

   Features:
   - Multiple images
   - Auto page sizing
   - JPEG / PNG support
   - Author metadata
   - Title metadata

   Requires:
   PDFLib

   ===================================================== */







async function generatePDF(
    images,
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
        !images ||
        !images.length
    )
    {


        throw new Error(
            "No images provided"
        );


    }








    const {

        name="Images",

        author=""

    } = options;








    const pdfDoc =
        await PDFLib.PDFDocument.create();







    /*
        Metadata
    */


    pdfDoc.setTitle(
        name
    );



    if(
        author
    )
    {


        pdfDoc.setAuthor(
            author
        );


    }






    pdfDoc.setCreator(
        "IMG & PDF Utilities"
    );



    pdfDoc.setProducer(
        "IMG & PDF Utilities"
    );









    for(
        const imageFile of images
    )
    {


        await addImagePage(
            pdfDoc,
            imageFile
        );


    }







    epubAddOutline(pdfDoc,images.map((image,page)=>({
        title:image.name||"Image "+(page+1),children:[],dest:{page,y:pdfDoc.getPage(page).getHeight()}
    })),Infinity);
    const pdfBytes =
        await pdfDoc.save();







    return new Blob(
        [
            pdfBytes
        ],
        {
            type:
            "application/pdf"
        }
    );



}














async function addImagePage(
    pdfDoc,
    imageFile
)
{


    const bytes =
        await imageFile.arrayBuffer();






    let image;






    const type =
        imageFile.type
        ||
        getMimeType(
            imageFile.name
        );









    if(
        type === "image/png"
    )
    {


        image =
            await pdfDoc.embedPng(
                bytes
            );


    }

    else

    {


        image =
            await pdfDoc.embedJpg(
                bytes
            );


    }









    if(document.getElementById("a4")?.checked){
        const w=595.28, h=841.89;
        const size=resizeImageToPage(image.width,image.height,w,h);
        pdfDoc.addPage([w,h]).drawImage(image,{...size,x:(w-size.width)/2,y:(h-size.height)/2});
        return;
    }
    const width =
        image.width;





    const height =
        image.height;








    /*
        Keep original aspect ratio

    */


    const page =
        pdfDoc.addPage(
            [
                width,
                height
            ]
        );









    page.drawImage(
        image,
        {

            x:0,

            y:0,

            width,

            height

        }
    );




}














function resizeImageToPage(
    imageWidth,
    imageHeight,
    pageWidth,
    pageHeight
)
{


    const ratio =
        Math.min(

            pageWidth /
            imageWidth,

            pageHeight /
            imageHeight

        );







    return {


        width:
        imageWidth *
        ratio,



        height:
        imageHeight *
        ratio


    };


}









async function generatePDFPreview(
    images
)
{


    const blob =
        await generatePDF(
            images
        );




    return URL.createObjectURL(
        blob
    );


}









function getPDFPageCount(
    images
)
{


    return images.length;


}