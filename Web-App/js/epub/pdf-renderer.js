/* =====================================================
   IMG & PDF Utilities

   EPUB -> PDF Renderer

   Handles:
   - Page layout (A4 / Letter / A5)
   - Text wrapping, headings, lists, code, tables
   - Images (PNG, JPG, GIF, WEBP, SVG)
   - Optional custom Unicode font
   - Bookmarks from the EPUB table of contents
   - Title / author metadata
   - Page numbers

   Requires:
   - PDFLib
   - epub-reader.js
   - epub-blocks.js
   - fontkit (only when a custom font is used)

   ===================================================== */

const EPUB_PAGE_SIZES = {

    a4: [595.28, 841.89],

    letter: [612, 792],

    a5: [419.53, 595.28]

};

const EPUB_HEADING_SCALE = [1.9, 1.6, 1.35, 1.2, 1.1, 1.0];

/* Characters the built-in fonts cannot draw -> closest replacement */

const EPUB_CHAR_MAP = {

    "\u2010": "-", "\u2011": "-", "\u2012": "-", "\u2212": "-",

    "\u2015": "\u2014", "\u2032": "'", "\u2033": "\"",

    "\u2192": "->", "\u2190": "<-", "\u2194": "<->",

    "\u00AD": "", "\u200B": "", "\u200C": "", "\u200D": "", "\uFEFF": "",

    "\u2060": "", "\u200E": "", "\u200F": "",

    "\u2009": " ", "\u200A": " ", "\u202F": " ", "\u2002": " ", "\u2003": " ",

    "\uFB00": "ff", "\uFB01": "fi", "\uFB02": "fl", "\uFB03": "ffi", "\uFB04": "ffl",

    "\u2713": "v", "\u2714": "v", "\u00A0": " ", "\t": "    "

};


function epubYield()
{
    return new Promise(resolve => setTimeout(resolve, 0));
}


/* ---------- Fonts ---------- */

async function epubSetupFonts(pdfDoc, options)
{

    const { StandardFonts } = PDFLib;

    if(options.fontBytes)
    {

        if(typeof fontkit === "undefined")
        {
            throw new Error("Font support library could not be loaded");
        }

        pdfDoc.registerFontkit(fontkit);

        const custom = await pdfDoc.embedFont(options.fontBytes, { subset: true });

        return {

            regular: custom,
            bold: custom,
            italic: custom,
            boldItalic: custom,
            mono: custom,

            custom: true

        };

    }

    const sans = options.fontFamily === "sans";

    return {

        regular: await pdfDoc.embedFont(sans ? StandardFonts.Helvetica : StandardFonts.TimesRoman),

        bold: await pdfDoc.embedFont(sans ? StandardFonts.HelveticaBold : StandardFonts.TimesRomanBold),

        italic: await pdfDoc.embedFont(sans ? StandardFonts.HelveticaOblique : StandardFonts.TimesRomanItalic),

        boldItalic: await pdfDoc.embedFont(sans ? StandardFonts.HelveticaBoldOblique : StandardFonts.TimesRomanBoldItalic),

        mono: await pdfDoc.embedFont(StandardFonts.Courier),

        custom: false

    };

}

function epubPickFont(fonts, run)
{

    if(run.mono)
    {
        return fonts.mono;
    }

    if(run.bold && run.italic)
    {
        return fonts.boldItalic;
    }

    if(run.bold)
    {
        return fonts.bold;
    }

    if(run.italic)
    {
        return fonts.italic;
    }

    return fonts.regular;

}

/*
    Replace characters that the active font cannot draw.
    Unknown characters become "?" and are counted so the user
    can be told to load a Unicode font.
*/

function epubMakeSanitizer(supported, stats)
{

    return function sanitize(text)
    {

        let out = "";

        for(const ch of text)
        {

            const cp = ch.codePointAt(0);

            if(supported.has(cp))
            {
                out += ch;
                continue;
            }

            if(Object.prototype.hasOwnProperty.call(EPUB_CHAR_MAP, ch))
            {

                const mapped = EPUB_CHAR_MAP[ch];

                out += Array.from(mapped).every(c => supported.has(c.codePointAt(0))) ? mapped : "";

                continue;

            }

            /* accented letters: try without the accent (c with caron -> c) */

            const plain = ch.normalize("NFD").replace(/[\u0300-\u036f]/g, "");

            if(plain && plain !== ch && Array.from(plain).every(c => supported.has(c.codePointAt(0))))
            {
                out += plain;
                continue;
            }

            if(/[\u0300-\u036f\u200B-\u200F]/.test(ch))
            {
                continue;       /* stray combining mark */
            }

            stats.unsupported++;

            if(stats.samples.size < 12)
            {
                stats.samples.add(ch);
            }

            out += "?";

        }

        return out;

    };

}


/* ---------- Images ---------- */

async function epubRasterize(bytes, type)
{

    const blob = new Blob([bytes], { type: type || "image/png" });

    let source;

    let width;

    let height;

    let url = "";

    try
    {

        source = await createImageBitmap(blob);

        width = source.width;

        height = source.height;

    }
    catch(error)
    {

        url = URL.createObjectURL(blob);

        source = await new Promise((resolve, reject) =>
        {

            const image = new Image();

            image.onload = () => resolve(image);

            image.onerror = () => reject(new Error("Image could not be decoded"));

            image.src = url;

        });

        width = source.naturalWidth || 800;

        height = source.naturalHeight || 600;

    }

    const scale = Math.min(1, 2400 / Math.max(width, height));

    const canvas = document.createElement("canvas");

    canvas.width = Math.max(1, Math.round(width * scale));

    canvas.height = Math.max(1, Math.round(height * scale));

    canvas.getContext("2d").drawImage(source, 0, 0, canvas.width, canvas.height);

    if(url)
    {
        URL.revokeObjectURL(url);
    }

    const png = await new Promise(resolve => canvas.toBlob(resolve, "image/png"));

    if(!png)
    {
        throw new Error("Image conversion failed");
    }

    return new Uint8Array(await png.arrayBuffer());

}

async function epubEmbedImage(pdfDoc, book, path)
{

    const data = await readEPUBImage(book, path);

    if(!data || !data.bytes.length)
    {
        return null;
    }

    try
    {

        if(data.type === "image/png")
        {
            return await pdfDoc.embedPng(data.bytes);
        }

        if(data.type === "image/jpeg")
        {
            return await pdfDoc.embedJpg(data.bytes);
        }

    }
    catch(error)
    {
        /* fall through to canvas conversion */
    }

    try
    {

        const png = await epubRasterize(data.bytes, data.type);

        return await pdfDoc.embedPng(png);

    }
    catch(error)
    {

        console.warn("Image skipped:", path, error);

        return null;

    }

}


/* ---------- Bookmarks ---------- */

function epubAddOutline(pdfDoc, tree, pageHeight)
{

    const { PDFName, PDFHexString } = PDFLib;

    const context = pdfDoc.context;

    const pageRefs = pdfDoc.getPages().map(page => page.ref);

    const rootRef = context.nextRef();

    function build(items, parentRef)
    {

        const refs = items.map(() => context.nextRef());

        let total = items.length;

        items.forEach((item, index) =>
        {

            const dict = {

                Title: PDFHexString.fromText(item.title),

                Parent: parentRef,

                Dest: [

                    pageRefs[item.dest.page],

                    PDFName.of("XYZ"),

                    null,

                    Math.min(item.dest.y + 6, pageHeight),

                    null

                ]

            };

            if(index > 0)
            {
                dict.Prev = refs[index - 1];
            }

            if(index < items.length - 1)
            {
                dict.Next = refs[index + 1];
            }

            if(item.children.length)
            {

                const sub = build(item.children, refs[index]);

                dict.First = sub.first;

                dict.Last = sub.last;

                dict.Count = sub.count;

                total += sub.count;

            }

            context.assign(refs[index], context.obj(dict));

        });

        return { first: refs[0], last: refs[refs.length - 1], count: total };

    }

    const root = build(tree, rootRef);

    context.assign(rootRef, context.obj({

        Type: "Outlines",

        First: root.first,

        Last: root.last,

        Count: root.count

    }));

    pdfDoc.catalog.set(PDFName.of("Outlines"), rootRef);

    pdfDoc.catalog.set(PDFName.of("PageMode"), PDFName.of("UseOutlines"));

}


/* ---------- Main conversion ---------- */

/*
    options:
    {
        pageSize:    "a4" | "letter" | "a5"
        fontSize:    number (pt)
        fontFamily:  "serif" | "sans"
        fontBytes:   Uint8Array | null   (custom TTF/OTF)
        title:       string   (falls back to the EPUB title)
        author:      string   (falls back to the EPUB author)
        bookmarks:   boolean
        pageNumbers: boolean
    }
*/

async function convertEPUBtoPDF(book, options, onProgress)
{

    const { PDFDocument, rgb, StandardFonts } = PDFLib;

    const pdfDoc = await PDFDocument.create();

    const fonts = await epubSetupFonts(pdfDoc, options);

    const stats = {

        unsupported: 0,

        samples: new Set(),

        imagesSkipped: 0,

        chaptersMissing: 0

    };

    const sanitize = epubMakeSanitizer(
        new Set(fonts.regular.getCharacterSet()),
        stats
    );

    const [W, H] = EPUB_PAGE_SIZES[options.pageSize] || EPUB_PAGE_SIZES.a4;

    const M = 56;

    const contentW = W - 2 * M;

    const baseSize = Math.min(24, Math.max(7, Number(options.fontSize) || 11));

    const ink = rgb(0.08, 0.08, 0.08);

    let page = null;

    let pageIndex = -1;

    let y = 0;

    const pageFlags = [];

    const anchors = new Map();

    const chapterStarts = new Map();

    const imageCache = new Map();

    const widthCache = new Map();

    const fontIds = new Map();


    function newPage()
    {

        page = pdfDoc.addPage([W, H]);

        pageIndex++;

        y = H - M;

        pageFlags.push({ noNumber: false });

    }

    function atTop()
    {
        return y >= H - M - 0.01;
    }

    function remaining()
    {
        return y - M;
    }

    function measure(font, size, text)
    {

        if(!fontIds.has(font))
        {
            fontIds.set(font, fontIds.size);
        }

        const key = fontIds.get(font) + "|" + size + "|" + text;

        let width = widthCache.get(key);

        if(width === undefined)
        {

            width = font.widthOfTextAtSize(text, size);

            widthCache.set(key, width);

        }

        return width;

    }


    /* ----- text -> tokens -> lines ----- */

    function tokenize(block)
    {

        const tokens = [];

        block.runs.forEach(run =>
        {

            if(run.br)
            {
                tokens.push({ nl: true });
                return;
            }

            const font = epubPickFont(fonts, run);

            if(block.pre)
            {

                run.text.split("\n").forEach((part, index) =>
                {

                    if(index > 0)
                    {
                        tokens.push({ nl: true });
                    }

                    const text = sanitize(part);

                    if(text)
                    {
                        tokens.push({ word: true, font, text });
                    }

                });

                return;

            }

            sanitize(run.text).split(/( +)/).forEach(part =>
            {

                if(part === "")
                {
                    return;
                }

                if(part[0] === " ")
                {
                    tokens.push({ space: true, font, text: " " });
                }
                else
                {
                    tokens.push({ word: true, font, text: part });
                }

            });

        });

        return tokens;

    }

    function breakLines(tokens, size, maxWidth)
    {

        const lines = [];

        let line = { segs: [], width: 0 };

        function pushLine()
        {

            while(line.segs.length && line.segs[line.segs.length - 1].space)
            {
                line.width -= line.segs.pop().width;
            }

            lines.push(line);

            line = { segs: [], width: 0 };

        }

        tokens.forEach(token =>
        {

            if(token.nl)
            {
                pushLine();
                return;
            }

            if(token.space)
            {

                if(line.segs.length)
                {

                    const width = measure(token.font, size, " ");

                    line.segs.push({ text: " ", font: token.font, width, space: true });

                    line.width += width;

                }

                return;

            }

            const width = measure(token.font, size, token.text);

            if(line.width + width <= maxWidth)
            {

                line.segs.push({ text: token.text, font: token.font, width });

                line.width += width;

                return;

            }

            if(width <= maxWidth && line.segs.length)
            {

                pushLine();

                line.segs.push({ text: token.text, font: token.font, width });

                line.width = width;

                return;

            }

            /* word wider than a whole line (URL, code, CJK text) : split by character */

            let available = maxWidth - line.width;

            let chunk = "";

            let chunkWidth = 0;

            for(const ch of token.text)
            {

                const cw = measure(token.font, size, ch);

                if(chunkWidth + cw > available)
                {

                    if(chunk)
                    {

                        line.segs.push({ text: chunk, font: token.font, width: chunkWidth });

                        line.width += chunkWidth;

                        chunk = "";

                        chunkWidth = 0;

                        pushLine();

                        available = maxWidth;

                    }
                    else if(line.segs.length)
                    {

                        pushLine();

                        available = maxWidth;

                    }

                }

                chunk += ch;

                chunkWidth += cw;

            }

            if(chunk)
            {

                line.segs.push({ text: chunk, font: token.font, width: chunkWidth });

                line.width += chunkWidth;

            }

        });

        if(line.segs.length)
        {
            pushLine();
        }

        return lines;

    }


    /* ----- drawing ----- */

    function recordIds(block, chapterPath)
    {

        (block.ids || []).forEach(id =>
        {

            const key = chapterPath + "#" + id;

            if(!anchors.has(key))
            {
                anchors.set(key, { page: pageIndex, y });
            }

        });

    }

    function drawLine(line, x, baseline, size)
    {

        let cursor = x;

        let text = "";

        let font = null;

        function emit()
        {

            if(!text)
            {
                return;
            }

            page.drawText(text, { x: cursor, y: baseline, size, font, color: ink });

            cursor += font.widthOfTextAtSize(text, size);

            text = "";

        }

        line.segs.forEach(seg =>
        {

            if(font && seg.font !== font)
            {
                emit();
            }

            font = seg.font;

            text += seg.text;

        });

        emit();

    }

    function drawTextBlock(block, chapterPath)
    {

        const level = block.heading;

        const size = level ? baseSize * EPUB_HEADING_SCALE[level - 1] : baseSize;

        const lineHeight = size * (block.pre ? 1.3 : 1.4);

        const maxWidth = Math.max(120, contentW - block.indent);

        const lines = breakLines(tokenize(block), size, maxWidth);

        if(!lines.length)
        {

            recordIds(block, chapterPath);

            return;

        }

        const before = level ? size * (level <= 2 ? 0.9 : 0.6) : 0;

        const after = level ? size * 0.5 : block.pre ? size * 0.6 : block.marker ? size * 0.3 : size * 0.6;

        if(!atTop())
        {
            y -= before;
        }

        /* keep headings with the text that follows, avoid a lone first line */

        const needed = level
            ? lineHeight * Math.min(lines.length, 1) + lineHeight * 2
            : lineHeight * Math.min(lines.length, 2);

        if(!atTop() && remaining() < needed)
        {
            newPage();
        }

        lines.forEach((line, index) =>
        {

            if(y - lineHeight < M)
            {
                newPage();
            }

            if(index === 0)
            {
                recordIds(block, chapterPath);
                if (level) {
                    const title=block.runs.map(run=>run.text).join("").trim();
                    if(title) headingRows.push({title,level,dest:{page:pageIndex,y}});
                }
            }

            let x = M + block.indent;

            if(block.align === "center")
            {
                x += (maxWidth - line.width) / 2;
            }
            else if(block.align === "right")
            {
                x += maxWidth - line.width;
            }

            const baseline = y - size * 1.0;

            if(index === 0 && block.marker)
            {

                const markerWidth = fonts.regular.widthOfTextAtSize(sanitize(block.marker), size);

                page.drawText(sanitize(block.marker), {

                    x: M + block.indent - markerWidth - 6,

                    y: baseline,

                    size,

                    font: fonts.regular,

                    color: ink

                });

            }

            drawLine(line, x, baseline, size);

            y -= lineHeight;

        });

        y -= after;

    }

    async function drawImageBlock(block, chapterPath, solo)
    {

        if(!imageCache.has(block.path))
        {
            imageCache.set(block.path, await epubEmbedImage(pdfDoc, book, block.path));
        }

        const image = imageCache.get(block.path);

        if(!image)
        {

            stats.imagesSkipped++;

            return;

        }

        const maxW = contentW - block.indent;

        const maxH = H - 2 * M;

        let w = image.width * 0.75;

        let h = image.height * 0.75;

        const scale = solo
            ? Math.min(maxW / w, maxH / h)
            : Math.min(1, maxW / w, maxH / h);

        w *= scale;

        h *= scale;

        if(h > remaining() && !atTop())
        {
            newPage();
        }

        recordIds(block, chapterPath);

        page.drawImage(image, {

            x: M + block.indent + (maxW - w) / 2,

            y: y - h,

            width: w,

            height: h

        });

        y -= h + baseSize * 0.6;

        if(solo)
        {
            pageFlags[pageIndex].noNumber = true;
        }

    }

    function drawRule(block)
    {

        if(remaining() < 20)
        {
            newPage();
        }

        page.drawLine({

            start: { x: M + block.indent, y: y - 8 },

            end: { x: W - M, y: y - 8 },

            thickness: 0.6,

            color: rgb(0.6, 0.6, 0.6)

        });

        y -= 18;

    }


    /* ----- chapters ----- */

    const total = book.spine.length;

    const emptyPaths = [];

    const derivedToc = [];
    const headingRows = [];

    for(let index = 0; index < total; index++)
    {

        const path = book.spine[index];

        if(onProgress)
        {
            onProgress(index, total);
        }

        await epubYield();

        const doc = await readEPUBChapter(book, path);

        if(!doc)
        {

            stats.chaptersMissing++;

            continue;

        }

        const blocks = epubExtractBlocks(doc, path);

        if(!blocks.length)
        {

            emptyPaths.push(path);

            continue;

        }

        if(!page || !atTop())
        {
            newPage();
        }

        const start = { page: pageIndex, y };

        chapterStarts.set(path, start);

        emptyPaths.splice(0).forEach(p => chapterStarts.set(p, start));

        const heading = blocks.find(b => b.type === "text" && b.heading && b.heading <= 3);

        derivedToc.push({

            title: heading
                ? heading.runs.map(r => r.text).join("").replace(/\s+/g, " ").trim()
                : "Section " + (derivedToc.length + 1),

            path,

            fragment: "",

            children: []

        });

        const solo = blocks.length === 1 && blocks[0].type === "image";

        for(const block of blocks)
        {

            if(block.type === "text")
            {
                drawTextBlock(block, path);
            }
            else if(block.type === "image")
            {
                await drawImageBlock(block, path, solo);
            }
            else if(block.type === "rule")
            {
                drawRule(block);
            }

        }

    }

    if(pageIndex < 0)
    {
        throw new Error("No readable content found (empty or invalid EPUB)");
    }


    /* ----- finishing: page numbers, bookmarks, metadata ----- */

    if(options.pageNumbers)
    {

        const numberFont = await pdfDoc.embedFont(StandardFonts.Helvetica);

        pdfDoc.getPages().forEach((p, i) =>
        {

            if(pageFlags[i].noNumber)
            {
                return;
            }

            const label = String(i + 1);

            const width = numberFont.widthOfTextAtSize(label, 9);

            p.drawText(label, {

                x: (W - width) / 2,

                y: M / 2 - 3,

                size: 9,

                font: numberFont,

                color: rgb(0.45, 0.45, 0.45)

            });

        });

    }

    if(options.bookmarks)
    {

        const source = book.toc.length
            ? book.toc
            : (derivedToc.length > 1 ? derivedToc : []);

        const resolve = entry =>
        {

            const key = entry.path + "#" + entry.fragment;

            if(entry.fragment && anchors.has(key))
            {
                return anchors.get(key);
            }

            return chapterStarts.get(entry.path) || null;

        };

        const toTree = entries =>
        {

            const out = [];

            entries.forEach(entry =>
            {

                const dest = resolve(entry);

                const children = toTree(entry.children || []);

                if(dest)
                {
                    out.push({ title: entry.title, dest, children });
                }
                else
                {
                    out.push(...children);
                }

            });

            return out;

        };

        let tree = toTree(source);
        if (!book.toc.length && headingRows.length) {
            const {hierarchy}=await import("../navigation.js");
            tree=hierarchy(headingRows);
        }

        if(tree.length)
        {
            epubAddOutline(pdfDoc, tree, H);
        }

    }

    const title = (options.title || book.title || "").trim();

    const author = options.omitAuthor ? "" : (options.author || book.author || "").trim();

    if(title)
    {
        pdfDoc.setTitle(title);
    }

    if(author)
    {
        pdfDoc.setAuthor(author);
    }

    if(book.language)
    {

        try
        {
            pdfDoc.setLanguage(book.language);
        }
        catch(error)
        {
            /* ignore invalid language tags */
        }

    }

    pdfDoc.setCreator("IMG-PDF");

    pdfDoc.setProducer("IMG-PDF Web EPUB to PDF");

    pdfDoc.setCreationDate(new Date());

    if(onProgress)
    {
        onProgress(total, total);
    }

    const bytes = await pdfDoc.save({ useObjectStreams: true });

    return {

        bytes,

        pages: pageIndex + 1,

        stats,

        customFont: fonts.custom

    };

}
