/* =====================================================
   IMG & PDF Utilities

   EPUB Content Extractor

   Converts one XHTML chapter into a flat list of blocks:

   - text   (paragraph / heading / list item / code)
   - image
   - rule   (horizontal line)

   Each text block holds styled runs
   (bold / italic / monospace) ready for page layout.

   ===================================================== */

const EPUB_SKIP_TAGS = new Set([

    "script", "style", "head", "title", "meta", "link", "noscript",
    "audio", "video", "canvas", "object", "iframe", "form", "button",
    "select", "textarea", "input", "template"

]);

const EPUB_BLOCK_TAGS = new Set([

    "p", "div", "section", "article", "header", "footer", "aside",
    "main", "figure", "figcaption", "blockquote", "ul", "ol", "li",
    "dl", "dt", "dd", "nav", "address", "details", "summary", "center",
    "h1", "h2", "h3", "h4", "h5", "h6", "pre", "hr", "table", "body"

]);

const EPUB_XLINK = "http://www.w3.org/1999/xlink";


function epubExtractBlocks(root, chapterPath)
{

    const blocks = [];

    let runs = [];

    let pendingIds = [];

    let pendingMarker = "";

    const ctx = {

        indent: 0,

        align: "left",

        inTable: false,

        listStack: []

    };


    function addText(text, style)
    {

        if(!style.pre)
        {
            text = text.replace(/[\t\r\n\f \u00A0]+/g, " ");
        }
        else
        {
            text = text.replace(/\r/g, "");
        }

        if(text)
        {

            runs.push({

                text,

                bold: style.bold,

                italic: style.italic,

                mono: style.mono

            });

        }

    }

    function addBreak()
    {
        runs.push({ text: "\n", br: true });
    }

    /*
        Close the current paragraph and store it as a block
    */

    function flush(extra = {})
    {

        const pre = !!extra.pre;

        if(!pre)
        {

            /* trim whitespace at both ends */

            while(runs.length && !runs[0].br)
            {

                runs[0].text = runs[0].text.replace(/^ +/, "");

                if(runs[0].text) break;

                runs.shift();

            }

            while(runs.length)
            {

                const last = runs[runs.length - 1];

                if(last.br)
                {
                    runs.pop();
                    continue;
                }

                last.text = last.text.replace(/ +$/, "");

                if(last.text) break;

                runs.pop();

            }

        }

        const visible = runs.some(run => run.br || /\S/.test(run.text));

        if(visible)
        {

            blocks.push({

                type: "text",

                runs,

                indent: ctx.indent,

                align: extra.align || ctx.align,

                heading: extra.heading || 0,

                pre,

                marker: pendingMarker,

                ids: pendingIds

            });

            pendingIds = [];

            pendingMarker = "";

        }

        runs = [];

    }

    function pushImage(src)
    {

        flush();

        if(!src)
        {
            return;
        }

        const path = epubResolve(chapterPath, src);

        if(!path)
        {
            return;
        }

        blocks.push({

            type: "image",

            path,

            indent: ctx.indent,

            ids: pendingIds

        });

        pendingIds = [];

    }

    function readAlign(el)
    {

        const style = el.getAttribute("style") || "";

        const match = style.match(/text-align\s*:\s*(left|right|center|justify)/i);

        if(match)
        {
            return match[1].toLowerCase();
        }

        const align = (el.getAttribute("align") || "").toLowerCase();

        if(["left", "right", "center", "justify"].includes(align))
        {
            return align;
        }

        return null;

    }

    function isHidden(el)
    {

        if(el.hasAttribute("hidden"))
        {
            return true;
        }

        return /display\s*:\s*none/i.test(el.getAttribute("style") || "");

    }


    function walk(node, style)
    {

        if(node.nodeType === 3)           /* text */
        {

            addText(node.nodeValue, style);

            return;

        }

        if(node.nodeType !== 1)           /* only elements from here */
        {
            return;
        }

        const name = node.localName.toLowerCase();

        if(EPUB_SKIP_TAGS.has(name) || isHidden(node))
        {
            return;
        }

        const id = node.getAttribute("id");

        if(id)
        {
            pendingIds.push(id);
        }

        /* ----- images ----- */

        if(name === "img")
        {

            pushImage(node.getAttribute("src"));

            return;

        }

        if(name === "svg")
        {

            Array.from(node.getElementsByTagName("*"))
                .filter(el => el.localName.toLowerCase() === "image")
                .forEach(image =>
                {

                    pushImage(

                        image.getAttributeNS(EPUB_XLINK, "href")
                        || image.getAttribute("xlink:href")
                        || image.getAttribute("href")

                    );

                });

            return;

        }

        if(name === "br")
        {

            addBreak();

            return;

        }

        if(name === "hr")
        {

            flush();

            blocks.push({ type: "rule", indent: ctx.indent, ids: [] });

            return;

        }

        /* ----- table : each row becomes one line ----- */

        if(name === "table")
        {

            flush();

            const savedTable = ctx.inTable;

            ctx.inTable = true;

            node.querySelectorAll("tr").forEach(row =>
            {

                const cells = Array.from(row.children)
                    .filter(c => ["td", "th"].includes(c.localName.toLowerCase()));

                cells.forEach((cell, index) =>
                {

                    walk(cell, {

                        ...style,

                        bold: style.bold || cell.localName.toLowerCase() === "th"

                    });

                    if(index < cells.length - 1)
                    {
                        addText("  |  ", style);
                    }

                });

                flush();

            });

            ctx.inTable = savedTable;

            return;

        }

        /* ----- headings ----- */

        const headingMatch = name.match(/^h([1-6])$/);

        if(headingMatch)
        {

            flush();

            const savedAlign = ctx.align;

            ctx.align = readAlign(node) || ctx.align;

            Array.from(node.childNodes).forEach(child =>
                walk(child, { ...style, bold: true })
            );

            flush({ heading: Number(headingMatch[1]) });

            ctx.align = savedAlign;

            return;

        }

        /* ----- preformatted ----- */

        if(name === "pre")
        {

            flush();

            Array.from(node.childNodes).forEach(child =>
                walk(child, { ...style, pre: true, mono: true })
            );

            flush({ pre: true });

            return;

        }

        /* ----- lists ----- */

        if(name === "ul" || name === "ol")
        {

            flush();

            pendingMarker = "";

            ctx.listStack.push({ ordered: name === "ol", count: 0 });

            ctx.indent += 22;

            Array.from(node.childNodes).forEach(child => walk(child, style));

            flush();

            ctx.indent -= 22;

            ctx.listStack.pop();

            return;

        }

        if(name === "li")
        {

            flush();

            const list = ctx.listStack[ctx.listStack.length - 1];

            if(list)
            {

                list.count++;

                pendingMarker = list.ordered ? list.count + "." : "\u2022";

            }

            Array.from(node.childNodes).forEach(child => walk(child, style));

            flush();

            return;

        }

        /* ----- generic containers ----- */

        if(EPUB_BLOCK_TAGS.has(name) && !ctx.inTable)
        {

            flush();

            const savedIndent = ctx.indent;

            const savedAlign = ctx.align;

            if(name === "blockquote")
            {
                ctx.indent += 24;
            }

            if(name === "dd")
            {
                ctx.indent += 24;
            }

            ctx.align = readAlign(node) || (name === "center" ? "center" : ctx.align);

            const childStyle = { ...style };

            if(name === "dt")
            {
                childStyle.bold = true;
            }

            if(name === "figcaption")
            {
                childStyle.italic = true;
            }

            Array.from(node.childNodes).forEach(child => walk(child, childStyle));

            flush();

            ctx.indent = savedIndent;

            ctx.align = savedAlign;

            return;

        }

        /* ----- inline elements ----- */

        const childStyle = { ...style };

        if(["b", "strong"].includes(name))
        {
            childStyle.bold = true;
        }

        if(["i", "em", "cite", "var", "dfn"].includes(name))
        {
            childStyle.italic = true;
        }

        if(["code", "kbd", "samp", "tt"].includes(name))
        {
            childStyle.mono = true;
        }

        Array.from(node.childNodes).forEach(child => walk(child, childStyle));

        if(ctx.inTable && EPUB_BLOCK_TAGS.has(name))
        {
            addText(" ", style);
        }

    }


    const body = Array.from(root.getElementsByTagName("*"))
        .find(el => el.localName.toLowerCase() === "body") || root.documentElement;

    if(body)
    {

        walk(body, { bold: false, italic: false, mono: false, pre: false });

        flush();

    }

    /* ids that were never attached to a block go to the last block */

    if(pendingIds.length && blocks.length)
    {
        blocks[blocks.length - 1].ids.push(...pendingIds);
    }

    return blocks;

}
